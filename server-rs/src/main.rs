// Authoritative 1v1 duel server. Clients send where they are and when they fire; the server decides what is legal and what hit.
// Each player sends and receives positions in their own frame (their roof is "roof 1"); player 1's frame is mirrored onto the far roof.
mod geom;
use geom::*;
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{collections::HashMap, sync::{Arc, Mutex}, time::{Duration, Instant}};
use tokio::{net::TcpListener, sync::mpsc};
use tokio_tungstenite::{accept_async, tungstenite::Message};

const R: f64 = 0.42;
const STAND: f64 = 1.7;
const CROUCH: f64 = 0.8;
const MAG: u32 = 5;
const COOLDOWN: f64 = 2.3; // the client waits 2.5 s; a little slack for network jitter
const RESPAWN: f64 = 4.0;
const SPEED: f64 = 6.5; // run speed is 6, plus slack

#[derive(Deserialize)]
struct MapFile { gap: f64, boxes: Vec<Aabb>, bullet: Vec<Aabb>, decks: Vec<[f64; 4]> }

struct Player {
    tx: mpsc::UnboundedSender<String>,
    pos: V3, yaw: f64, crouch: bool,
    hp: i32, ammo: u32, score: u32,
    last_shot: Option<Instant>, last_move: Instant, died: Option<Instant>,
}
impl Player {
    fn send(&self, v: Value) { let _ = self.tx.send(v.to_string()); }
    fn height(&self) -> f64 { if self.crouch { CROUCH } else { STAND } }
    fn reset(&mut self) { self.hp = 100; self.ammo = MAG; self.died = None; self.last_shot = None; }
}
#[derive(Default)]
struct Room { players: [Option<Player>; 2] }
struct World { map: MapFile, rooms: HashMap<u64, Room>, next: u64 }
type Shared = Arc<Mutex<World>>;

// player `i`'s frame -> world frame (player 1 stands on the far roof, looking back, so x and z flip)
fn to_world(i: usize, gap: f64, p: V3) -> V3 { if i == 0 { p } else { [-p[0], p[1], gap - p[2]] } }
fn to_local(i: usize, gap: f64, p: V3) -> V3 { to_world(i, gap, p) }                       // the flip is its own inverse
fn dir_world(i: usize, d: V3) -> V3 { if i == 0 { d } else { [-d[0], d[1], -d[2]] } }

fn blocked(map: &MapFile, p: V3, h: f64) -> bool {
    map.boxes.iter().filter(|b| b[0][2] < 20.0).any(|b|
        p[0] + R > b[0][0] && p[0] - R < b[1][0] && p[1] + h > b[0][1] && p[1] < b[1][1] && p[2] + R > b[0][2] && p[2] - R < b[1][2])
}
fn on_deck(map: &MapFile, p: V3) -> bool {
    map.decks.iter().any(|d| p[0] >= d[0] - 0.15 && p[0] <= d[1] + 0.15 && p[2] >= d[2] - 0.15 && p[2] <= d[3] + 0.15)
}
fn finite(v: &Value) -> Option<f64> { v.as_f64().filter(|n| n.is_finite() && n.abs() < 500.0) }
fn vec3(v: &Value) -> Option<V3> { let a = v.as_array()?; if a.len() != 3 { return None; } Some([finite(&a[0])?, finite(&a[1])?, finite(&a[2])?]) }

fn handle_move(w: &mut World, room: u64, me: usize, m: &Value) {
    let (x, y, z, yaw) = match (finite(&m["x"]), finite(&m["y"]), finite(&m["z"]), finite(&m["yaw"])) { (Some(a), Some(b), Some(c), Some(d)) => (a, b, c, d), _ => return };
    let map = &w.map as *const MapFile;
    let Some(r) = w.rooms.get_mut(&room) else { return };
    let Some(p) = r.players[me].as_mut() else { return };
    let map = unsafe { &*map };        // map is never mutated after start
    let now = Instant::now();
    let dt = now.duration_since(p.last_move).as_secs_f64().min(1.0);
    p.last_move = now;
    let crouch = m["crouch"].as_bool().unwrap_or(false);
    let mut next = [x, y.clamp(-0.5, 4.5), z];
    let mut corrected = y < -0.5 || y > 4.5;   // 4.5: a jump off the top of the tower
    // speed: horizontal distance this frame must fit the time that passed
    let (dx, dz) = (next[0] - p.pos[0], next[2] - p.pos[2]);
    let dist = dx.hypot(dz), allowed = SPEED * dt + 0.8;
    if dist > allowed { next[0] = p.pos[0] + dx / dist * allowed; next[2] = p.pos[2] + dz / dist * allowed; corrected = true; }
    let h = if crouch { CROUCH } else { STAND };
    if !on_deck(map, next) || blocked(map, next, h) { next = p.pos; corrected = true; }
    p.pos = next; p.yaw = yaw; p.crouch = crouch;
    if corrected { p.send(json!({ "t": "correct", "x": next[0], "y": next[1], "z": next[2] })); }
    if let Some(other) = r.players[1 - me].as_ref() { other.send(json!({ "t": "move", "x": next[0], "y": next[1], "z": next[2], "yaw": yaw, "crouch": crouch })); }
}

fn handle_shot(w: &mut World, room: u64, me: usize, m: &Value) {
    let (Some(from), Some(dir)) = (vec3(&m["from"]), vec3(&m["dir"])) else { return };
    let gap = w.map.gap;
    let bullets = w.map.bullet.clone();
    let Some(r) = w.rooms.get_mut(&room) else { return };
    let (a, b) = r.players.split_at_mut(1);
    let (shooter, victim) = if me == 0 { (a[0].as_mut(), b[0].as_mut()) } else { (b[0].as_mut(), a[0].as_mut()) };
    let Some(shooter) = shooter else { return };
    let now = Instant::now();
    if shooter.died.is_some() || shooter.ammo == 0 || shooter.last_shot.is_some_and(|t| now.duration_since(t).as_secs_f64() < COOLDOWN) { shooter.send(json!({ "t": "denied" })); return; }
    shooter.ammo -= 1; shooter.last_shot = Some(now);
    // the bullet leaves from the shooter's eye, wherever the camera was
    let eye = [shooter.pos[0], shooter.pos[1] + shooter.height() - 0.15, shooter.pos[2]];
    let origin_local = if dist(from, eye) > 3.5 { eye } else { from };
    let o = to_world(me, gap, origin_local);
    let d = norm(dir_world(me, dir));
    let wall = bullets.iter().filter_map(|b| ray_box(o, d, b)).fold(f64::INFINITY, f64::min);
    let (mut best, mut part) = (wall.min(300.0), None::<&str>);
    if let Some(v) = victim {
        if v.died.is_none() {
            let vi = 1 - me;
            let c = to_world(vi, gap, v.pos);
            let k = v.height() / STAND;
            let head = ray_sphere(o, d, [c[0], c[1] + 1.56 * k, c[2]], 0.2);
            let body = ray_capsule(o, d, [c[0], c[1] + 0.3 * k, c[2]], [c[0], c[1] + 1.1 * k, c[2]], R);
            let hit = match (head, body) { (Some(h), Some(b)) => Some(if h <= b + 0.05 { (h, "head") } else { (b, "body") }), (Some(h), None) => Some((h, "head")), (None, Some(b)) => Some((b, "body")), _ => None };
            if let Some((t, p)) = hit { if t < best { best = t; part = Some(p); } }
            if let Some(p) = part {
                v.hp -= if p == "head" { 100 } else { 50 };
                if v.hp <= 0 { v.hp = 0; v.died = Some(now); shooter.score += 1; }
            }
            let to = to_local(me, gap, add(o, scale(d, best)));
            let msg = json!({ "from": origin_local, "to": to, "part": part, "hp": v.hp });
            v.send(merge("shot", &msg)); shooter.send(merge("result", &msg));
            return;
        }
    }
    let to = to_local(me, gap, add(o, scale(d, best)));
    shooter.send(json!({ "t": "result", "from": origin_local, "to": to, "part": null, "hp": victim_hp(victim) }));
}
fn victim_hp(v: Option<&mut Player>) -> i32 { v.map(|p| p.hp).unwrap_or(0) }
fn merge(t: &str, v: &Value) -> Value { let mut v = v.clone(); v["t"] = json!(t); v }

fn tick(w: &mut World) {
    let now = Instant::now();
    for r in w.rooms.values_mut() {
        for p in r.players.iter_mut().flatten() {
            if p.died.is_some_and(|t| now.duration_since(t).as_secs_f64() >= RESPAWN) { p.reset(); }
        }
    }
}

fn join(w: &mut World, tx: mpsc::UnboundedSender<String>) -> (u64, usize) {
    let open = w.rooms.iter().find(|(_, r)| r.players.iter().filter(|p| p.is_some()).count() == 1).map(|(id, _)| *id);
    let id = open.unwrap_or_else(|| { w.next += 1; w.rooms.insert(w.next, Room::default()); w.next });
    let r = w.rooms.get_mut(&id).unwrap();
    let slot = if r.players[0].is_none() { 0 } else { 1 };
    let p = Player { tx, pos: [0.0, 0.0, -3.0], yaw: 0.0, crouch: false, hp: 100, ammo: MAG, score: 0, last_shot: None, last_move: Instant::now(), died: None };
    p.send(json!({ "t": "welcome", "you": slot }));
    r.players[slot] = Some(p);
    if r.players.iter().all(|p| p.is_some()) {
        for p in r.players.iter_mut().flatten() { p.reset(); p.score = 0; p.pos = [0.0, 0.0, -3.0]; p.send(json!({ "t": "ready" })); }
    }
    (id, slot)
}
fn leave(w: &mut World, room: u64, me: usize) {
    let Some(r) = w.rooms.get_mut(&room) else { return };
    r.players[me] = None;
    if let Some(o) = r.players[1 - me].as_ref() { o.send(json!({ "t": "left" })); } else { w.rooms.remove(&room); }
}

fn on_message(w: &mut World, room: u64, me: usize, text: &str) {
    let Ok(m) = serde_json::from_str::<Value>(text) else { return };
    match m["t"].as_str() {
        Some("move") => handle_move(w, room, me, &m),
        Some("shot") => handle_shot(w, room, me, &m),
        Some(t @ ("reload" | "taunt" | "new")) => {
            let Some(r) = w.rooms.get_mut(&room) else { return };
            if t == "reload" { if let Some(p) = r.players[me].as_mut() { p.ammo = MAG; p.last_shot = Some(Instant::now()); } }
            if t == "new" { for p in r.players.iter_mut().flatten() { p.reset(); p.score = 0; } }
            let i = m["i"].as_i64().unwrap_or(0) & 3;
            if let Some(o) = r.players[1 - me].as_ref() { o.send(json!({ "t": t, "i": i })); }
        }
        _ => {}
    }
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(2567);
    let map: MapFile = serde_json::from_str(include_str!("../map.json")).expect("map.json");
    let world: Shared = Arc::new(Mutex::new(World { map, rooms: HashMap::new(), next: 0 }));
    let listener = TcpListener::bind(("0.0.0.0", port)).await.expect("bind");
    println!("duel server ready on port {port}");
    { let w = world.clone(); tokio::spawn(async move { loop { tokio::time::sleep(Duration::from_millis(200)).await; tick(&mut w.lock().unwrap()); } }); }
    loop {
        let Ok((stream, _)) = listener.accept().await else { continue };
        let world = world.clone();
        tokio::spawn(async move {
            let Ok(ws) = accept_async(stream).await else { return };
            let (mut sink, mut source) = ws.split();
            let (tx, mut rx) = mpsc::unbounded_channel::<String>();
            tokio::spawn(async move { while let Some(s) = rx.recv().await { if sink.send(Message::text(s)).await.is_err() { break; } } });
            let (room, me) = join(&mut world.lock().unwrap(), tx);
            let mut count = 0u32; let mut window = Instant::now();
            while let Some(Ok(msg)) = source.next().await {
                if let Message::Text(text) = msg {
                    if window.elapsed() > Duration::from_secs(1) { window = Instant::now(); count = 0; }
                    count += 1; if count > 90 { continue; }        // flood guard: about 60 messages a second is plenty
                    on_message(&mut world.lock().unwrap(), room, me, text.as_str());
                }
            }
            leave(&mut world.lock().unwrap(), room, me);
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn frames_round_trip() { let p = [1.5, 0.3, 4.0]; assert_eq!(to_local(1, 34.0, to_world(1, 34.0, p)), p); }
    #[test]
    fn ray_hits_body_not_behind_wall() {
        let b: Aabb = [[-1.0, 0.0, 5.0], [1.0, 2.0, 5.5]];
        assert!(ray_box([0.0, 1.0, 0.0], [0.0, 0.0, 1.0], &b).unwrap() - 5.0 < 1e-9);
        assert!(ray_capsule([0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [0.0, 0.3, 10.0], [0.0, 1.1, 10.0], R).unwrap() - 9.58 < 1e-6);
        assert!(ray_capsule([0.0, 5.0, 0.0], [0.0, 0.0, 1.0], [0.0, 0.3, 10.0], [0.0, 1.1, 10.0], R).is_none());
    }
}
