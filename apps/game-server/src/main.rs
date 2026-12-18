mod proto;

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    response::Response,
    routing::get,
    Router,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    sync::atomic::{AtomicU32, Ordering},
    time::Duration,
};
use tokio::sync::{broadcast, mpsc};

const TICK: Duration = Duration::from_millis(50); // 20 Hz
const SPEED: f32 = 5.0; // units per second, decided by the server only
const BOUND: f32 = 100.0;

/// What the client may say: an intent, never a position.
#[derive(Deserialize, Clone, Copy, Default)]
struct Input {
    dx: f32,
    dy: f32,
}

#[derive(Serialize, Clone, Copy, Default, Debug, PartialEq)]
struct Pos {
    x: f32,
    y: f32,
}

#[derive(Serialize)]
struct Player {
    id: u32,
    #[serde(flatten)]
    pos: Pos,
}

enum Cmd {
    Join(u32),
    Input(u32, Input),
    Leave(u32),
}

/// Trust boundary: drop NaN/inf, cap direction length to 1.
fn sanitize(i: Input) -> Input {
    if !i.dx.is_finite() || !i.dy.is_finite() {
        return Input::default();
    }
    let len = (i.dx * i.dx + i.dy * i.dy).sqrt();
    if len > 1.0 {
        Input { dx: i.dx / len, dy: i.dy / len }
    } else {
        i
    }
}

fn step(p: Pos, i: Input, dt: f32) -> Pos {
    Pos {
        x: (p.x + i.dx * SPEED * dt).clamp(-BOUND, BOUND),
        y: (p.y + i.dy * SPEED * dt).clamp(-BOUND, BOUND),
    }
}

async fn game_loop(mut rx: mpsc::Receiver<Cmd>, snaps: broadcast::Sender<String>) {
    let mut world: HashMap<u32, (Pos, Input)> = HashMap::new();
    let mut tick = tokio::time::interval(TICK);
    loop {
        tick.tick().await;
        while let Ok(cmd) = rx.try_recv() {
            match cmd {
                Cmd::Join(id) => {
                    world.insert(id, (Pos::default(), Input::default()));
                }
                Cmd::Input(id, i) => {
                    if let Some(e) = world.get_mut(&id) {
                        e.1 = sanitize(i); // last input per tick wins = built-in rate limit
                    }
                }
                Cmd::Leave(id) => {
                    world.remove(&id);
                }
            }
        }
        let dt = TICK.as_secs_f32();
        for (pos, input) in world.values_mut() {
            *pos = step(*pos, *input, dt);
        }
        let players: Vec<Player> = world.iter().map(|(&id, &(pos, _))| Player { id, pos }).collect();
        let _ = snaps.send(serde_json::to_string(&players).unwrap()); // Err = nobody listening
    }
}

#[derive(Clone)]
struct App {
    cmds: mpsc::Sender<Cmd>,
    snaps: broadcast::Sender<String>,
}

static NEXT_ID: AtomicU32 = AtomicU32::new(1);

async fn ws_handler(ws: WebSocketUpgrade, State(app): State<App>) -> Response {
    ws.max_message_size(256).on_upgrade(move |s| client(s, app))
}

async fn client(mut socket: WebSocket, app: App) {
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let mut snaps = app.snaps.subscribe();
    let _ = app.cmds.send(Cmd::Join(id)).await;
    loop {
        tokio::select! {
            msg = socket.recv() => match msg {
                Some(Ok(Message::Text(t))) => {
                    if let Ok(i) = serde_json::from_str::<Input>(&t) {
                        let _ = app.cmds.send(Cmd::Input(id, i)).await;
                    } // malformed input is ignored
                }
                Some(Ok(_)) => {}
                _ => break,
            },
            snap = snaps.recv() => match snap {
                Ok(s) => if socket.send(Message::Text(s.into())).await.is_err() { break },
                Err(broadcast::error::RecvError::Lagged(_)) => {} // slow client skips old snapshots
                Err(_) => break,
            },
        }
    }
    let _ = app.cmds.send(Cmd::Leave(id)).await;
}

#[tokio::main]
async fn main() {
    let (cmds, rx) = mpsc::channel(1024);
    let (snaps, _) = broadcast::channel(16);
    tokio::spawn(game_loop(rx, snaps.clone()));
    // /health is for the load balancer; the port comes from the environment so several nodes can run side by side
    let app = Router::new().route("/ws", get(ws_handler)).route("/health", get(|| async { "ok" })).with_state(App { cmds, snaps });
    let port = std::env::var("PORT").unwrap_or_else(|_| "8080".into());
    let listener = tokio::net::TcpListener::bind(format!("0.0.0.0:{port}")).await.unwrap();
    println!("listening on ws://localhost:{port}/ws");
    axum::serve(listener, app).await.unwrap();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cheating_input_is_neutralised() {
        let fast = sanitize(Input { dx: 1000.0, dy: 0.0 });
        assert_eq!(fast.dx, 1.0);
        assert_eq!(sanitize(Input { dx: f32::NAN, dy: 1.0 }).dy, 0.0);
        // one tick can never move farther than SPEED * dt
        let p = step(Pos::default(), fast, 0.05);
        assert!((p.x - 0.25).abs() < 1e-6);
    }

    #[test]
    fn stays_inside_bounds() {
        let p = step(Pos { x: BOUND, y: 0.0 }, Input { dx: 1.0, dy: 0.0 }, 1.0);
        assert_eq!(p.x, BOUND);
    }
}
