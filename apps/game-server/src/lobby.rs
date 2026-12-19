//! The match rooms. One task owns the whole `Lobby` and is the only thing that can change it, so there is no lock:
//! connections move commands to it through a channel, and it answers through the sender each one handed over.

use serde_json::{json, Value};
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};
use tokio::sync::mpsc;

/// How long a dropped player's seat is held.
pub const HOLD: Duration = Duration::from_secs(10);
/// The fastest rifle in src/menu/menu-data.js, less network jitter (tests/rust-check.mjs checks they agree).
const RELOAD: Duration = Duration::from_millis(1525);
const THROW_GAP: Duration = Duration::from_millis(800);
const DAMAGE_WINDOW: Duration = Duration::from_secs(15);
const FLIGHT: Duration = Duration::from_secs(3);
const HEAL_GAP: Duration = Duration::from_secs(5); // the client's kit takes longer; a new game brings it back early
const MAX_PER_SECOND: u32 = 60;
const THROWS: [&str; 3] = ["grenade", "brick", "molotov"];

pub type Out = mpsc::Sender<String>;

struct Seat {
    name: String,
    conn: u64,
    out: Out,
    dropped: Option<Instant>,
    // the limits belong to the seat, not the socket: reconnecting does not reset them
    last_shot: Option<Instant>,
    last_throw: Option<Instant>,
    last_heal: Option<Instant>,
    unanswered: Option<Instant>, // a shot of theirs the other side has not judged yet
    window: Instant,
    count: u32,
}

impl Seat {
    fn send(&self, msg: Value) {
        if self.dropped.is_none() {
            let _ = self.out.try_send(msg.to_string()); // full = the client is stalled; never wait for it here
        }
    }
}

#[derive(Default)]
struct Room {
    code: String,
    seats: [Option<Seat>; 2],
    started: bool,
    quit: bool,
}

impl Room {
    /// Each side is told who it is facing, once per pairing.
    fn start_if_full(&mut self) {
        let [Some(a), Some(b)] = &self.seats else { return };
        if self.started || a.dropped.is_some() || b.dropped.is_some() {
            return;
        }
        a.send(json!({ "t": "ready", "name": b.name }));
        b.send(json!({ "t": "ready", "name": a.name }));
        self.started = true;
        self.quit = false;
    }
}

#[derive(Default)]
pub struct Lobby {
    rooms: HashMap<u64, Room>,
    /// connection -> (room, seat)
    at: HashMap<u64, (u64, usize)>,
    next_room: u64,
}

impl Lobby {
    /// Seats a connection. `false` only when it asked to resume a seat that is no longer there.
    pub fn join(&mut self, conn: u64, name: String, code: String, resume: bool, out: Out, now: Instant) -> bool {
        if resume {
            return self.resume(conn, &name, &code, out);
        }
        // open matchmaking skips a room whose only player is gone; a code room is where the friend must land
        let free = self.rooms.iter().find_map(|(&id, r)| {
            if r.code != code || (code.is_empty() && r.seats.iter().flatten().any(|s| s.dropped.is_some())) {
                return None;
            }
            r.seats.iter().position(Option::is_none).map(|i| (id, i))
        });
        let (id, i) = free.unwrap_or_else(|| {
            self.next_room += 1;
            self.rooms.insert(self.next_room, Room { code, ..Room::default() });
            (self.next_room, 0)
        });
        let Some(room) = self.rooms.get_mut(&id) else { return false };
        let seat = Seat { name, conn, out, dropped: None, last_shot: None, last_throw: None, last_heal: None, unanswered: None, window: now, count: 0 };
        seat.send(json!({ "t": "joined" }));
        room.seats[i] = Some(seat);
        self.at.insert(conn, (id, i));
        room.start_if_full();
        true
    }

    fn resume(&mut self, conn: u64, name: &str, code: &str, out: Out) -> bool {
        // prefer a seat known to be dropped; the server may also not have noticed the old socket die yet
        let found = self
            .rooms
            .iter()
            .filter(|(_, r)| r.code == code)
            .flat_map(|(&id, r)| r.seats.iter().enumerate().filter_map(move |(i, s)| s.as_ref().map(|s| (id, i, s))))
            .filter(|(_, _, s)| s.name == name)
            .max_by_key(|(_, _, s)| s.dropped.is_some())
            .map(|(id, i, _)| (id, i));
        let Some((id, i)) = found else { return false };
        let Some(room) = self.rooms.get_mut(&id) else { return false };
        let Some(seat) = room.seats[i].as_mut() else { return false };
        self.at.remove(&seat.conn); // the old connection no longer speaks for this seat
        seat.conn = conn;
        seat.out = out; // dropping the old sender closes the old socket
        seat.dropped = None;
        self.at.insert(conn, (id, i));
        seat.send(json!({ "t": "joined" }));
        match &room.seats[1 - i] {
            Some(other) => other.send(json!({ "t": "lag", "away": false })),
            None if room.quit => {
                if let Some(seat) = &room.seats[i] {
                    seat.send(json!({ "t": "left" })); // they quit while this one was away
                }
            }
            None => {}
        }
        room.start_if_full();
        true
    }

    /// Checks a message and passes it to the other player. Anything malformed or too fast is dropped.
    pub fn message(&mut self, conn: u64, m: &Value, now: Instant) {
        let Some(&(id, i)) = self.at.get(&conn) else { return };
        let Some(room) = self.rooms.get_mut(&id) else { return };
        let Some(seat) = room.seats[i].as_mut() else { return };
        if now.duration_since(seat.window) >= Duration::from_secs(1) {
            seat.window = now;
            seat.count = 0;
        }
        seat.count += 1;
        if seat.count > MAX_PER_SECOND {
            return;
        }
        if m["t"] == "hit" {
            // the one shot at says whether it reached them: one answer for each shot fired at them
            let Some(part) = m["part"].as_str().filter(|p| *p == "head" || *p == "body") else { return };
            let Some(other) = room.seats[1 - i].as_mut() else { return };
            if other.unanswered.take().is_some_and(|t| now.duration_since(t) <= FLIGHT) {
                other.send(json!({ "t": "hit", "part": part }));
            }
            return;
        }
        let Some(pass) = check(seat, m, now) else { return };
        if let Some(other) = &room.seats[1 - i] {
            other.send(pass);
        }
    }

    /// A socket closed. `clean` means the player left on purpose (closed the tab or the page).
    pub fn gone(&mut self, conn: u64, clean: bool, now: Instant) {
        let Some(&(id, i)) = self.at.get(&conn) else { return };
        if clean {
            return self.free(id, i);
        }
        let Some(room) = self.rooms.get_mut(&id) else { return };
        if let Some(seat) = room.seats[i].as_mut() {
            seat.dropped = Some(now);
        }
        if let Some(other) = &room.seats[1 - i] {
            other.send(json!({ "t": "lag", "away": true }));
        }
    }

    /// Gives up on players who did not come back in time.
    pub fn expire(&mut self, now: Instant) {
        let late: Vec<(u64, usize)> = self
            .rooms
            .iter()
            .flat_map(|(&id, r)| r.seats.iter().enumerate().map(move |(i, s)| (id, i, s)))
            .filter(|(_, _, s)| s.as_ref().and_then(|s| s.dropped).is_some_and(|t| now.duration_since(t) >= HOLD))
            .map(|(id, i, _)| (id, i))
            .collect();
        for (id, i) in late {
            self.free(id, i);
        }
    }

    fn free(&mut self, id: u64, i: usize) {
        let Some(room) = self.rooms.get_mut(&id) else { return };
        // `take` moves the seat out of the room; it is dropped, with its sender, at the end of this function
        let Some(seat) = room.seats[i].take() else { return };
        self.at.remove(&seat.conn);
        room.started = false;
        room.quit = true;
        match &room.seats[1 - i] {
            Some(other) => other.send(json!({ "t": "left" })),
            None => {
                self.rooms.remove(&id);
            }
        }
    }
}

fn point(v: &Value) -> bool {
    v.as_array().is_some_and(|a| a.len() == 3 && a.iter().all(number))
}

fn number(v: &Value) -> bool {
    v.as_f64().is_some_and(|n| n.abs() < 500.0)
}

/// What the other player gets: only the known fields, rebuilt from scratch.
// shortcut: players are still trusted for where they stand and what they hit; move hit tests here before playing strangers
fn check(seat: &mut Seat, m: &Value, now: Instant) -> Option<Value> {
    let waited = |last: Option<Instant>, gap| last.is_none_or(|t| now.duration_since(t) >= gap);
    Some(match m["t"].as_str()? {
        "move" if [&m["x"], &m["y"], &m["z"], &m["yaw"]].into_iter().all(number) => {
            let vault = m["vault"].as_f64().filter(|v| (0.0..=1.0).contains(v)); // how far over cover they are
            json!({ "t": "move", "x": m["x"], "y": m["y"], "z": m["z"], "yaw": m["yaw"], "crouch": m["crouch"] == true, "vault": vault })
        }
        "shot" if point(&m["from"]) && point(&m["to"]) => {
            let part = m.get("part")?;
            if !(part.is_null() || part == "head" || part == "body") || !waited(seat.last_shot, RELOAD) {
                return None;
            }
            seat.last_shot = Some(now);
            seat.unanswered = Some(now);
            json!({ "t": "shot", "from": m["from"], "to": m["to"], "part": part })
        }
        "throw" if point(&m["from"]) && point(&m["vel"]) => {
            let kind = m["kind"].as_str().filter(|k| THROWS.contains(k))?;
            if !waited(seat.last_throw, THROW_GAP) {
                return None;
            }
            seat.last_throw = Some(now);
            json!({ "t": "throw", "kind": kind, "from": m["from"], "vel": m["vel"] })
        }
        // only while something they threw can still be flying or burning
        "damage" => {
            let amount = m["amount"].as_u64().filter(|a| (1..=100).contains(a))?;
            if seat.last_throw.is_none_or(|t| now.duration_since(t) > DAMAGE_WINDOW) {
                return None;
            }
            json!({ "t": "damage", "amount": amount, "self": m["self"] == true })
        }
        "heal" if waited(seat.last_heal, HEAL_GAP) => {
            seat.last_heal = Some(now);
            json!({ "t": "heal" })
        }
        t @ ("reload" | "new") => json!({ "t": t }),
        "taunt" => json!({ "t": "taunt", "i": m["i"].as_i64().unwrap_or(0) & 3 }),
        "look" => {
            let idx = |k: &str| m[k].as_u64().filter(|n| *n <= 99).unwrap_or(0);
            json!({ "t": "look", "char": idx("char"), "outfit": idx("outfit"), "weapon": idx("weapon") })
        }
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn heard(rx: &mut mpsc::Receiver<String>) -> Vec<String> {
        std::iter::from_fn(|| rx.try_recv().ok())
            .map(|s| serde_json::from_str::<Value>(&s).unwrap()["t"].as_str().unwrap().to_string())
            .collect()
    }

    #[test]
    fn a_dropped_seat_is_held_then_given_up() {
        let (mut lobby, start) = (Lobby::default(), Instant::now());
        let (a, mut a_rx) = mpsc::channel(16);
        let (b, mut b_rx) = mpsc::channel(16);
        assert!(lobby.join(1, "a".into(), String::new(), false, a, start));
        assert!(lobby.join(2, "b".into(), String::new(), false, b, start));
        assert_eq!(heard(&mut a_rx), ["joined", "ready"]);
        assert_eq!(heard(&mut b_rx), ["joined", "ready"]);

        lobby.gone(1, false, start);
        lobby.expire(start + HOLD - Duration::from_millis(1));
        assert_eq!(heard(&mut b_rx), ["lag"]);
        lobby.expire(start + HOLD);
        assert_eq!(heard(&mut b_rx), ["left"]);
        let (late, _) = mpsc::channel(16);
        assert!(!lobby.join(3, "a".into(), String::new(), true, late, start + HOLD), "the seat is gone");
    }

    #[test]
    fn reconnecting_keeps_the_cooldown() {
        let (mut lobby, start) = (Lobby::default(), Instant::now());
        let (a, _a_rx) = mpsc::channel(16);
        let (b, mut b_rx) = mpsc::channel(16);
        lobby.join(1, "a".into(), "K7QM".into(), false, a, start);
        lobby.join(2, "b".into(), "K7QM".into(), false, b, start);
        let shot = json!({ "t": "shot", "from": [0, 1, 0], "to": [0, 1, 30], "part": "body" });
        lobby.message(1, &shot, start);
        lobby.gone(1, false, start);
        let (again, _again_rx) = mpsc::channel(16);
        assert!(lobby.join(3, "a".into(), "K7QM".into(), true, again, start));
        lobby.message(3, &shot, start + Duration::from_millis(100));
        assert_eq!(heard(&mut b_rx).iter().filter(|t| *t == "shot").count(), 1);
    }
}
