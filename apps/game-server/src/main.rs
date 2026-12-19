mod lobby;
mod proto;

use axum::{
    extract::{
        ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade},
        State,
    },
    response::Response,
    routing::get,
    Router,
};
use jsonwebtoken::{decode, Algorithm, DecodingKey, Validation};
use lobby::{Lobby, Out};
use serde::Deserialize;
use serde_json::Value;
use std::{
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};
use tokio::sync::{mpsc, oneshot};

/// Close codes the client (src/shared/net.js) acts on.
const AUTH_FAILED: u16 = 4001;
const SEAT_GONE: u16 = 4002;

const HELLO_TIMEOUT: Duration = Duration::from_secs(5);
const PING: Duration = Duration::from_secs(3);
const SILENT: Duration = Duration::from_secs(9); // no message and no pong for this long = dead
const SEND_TIMEOUT: Duration = Duration::from_secs(5);

/// The first message on a socket.
#[derive(Deserialize)]
struct Hello {
    token: String,
    #[serde(default)]
    code: String,
    #[serde(default)]
    resume: bool,
}

#[derive(Deserialize)]
struct Claims {
    name: String,
    #[serde(default)]
    jti: String,
}

/// Checks the sessions the Node API signs (server/accounts.js).
struct Auth {
    key: DecodingKey,
    /// the Node API's data file: logged-out sessions and what each player owns
    data_file: String,
}

impl Auth {
    /// Characters bought through the API (POST /char). Anything unreadable means only the free one.
    fn chars(&self, name: &str) -> Vec<u64> {
        let data: Value = std::fs::read(&self.data_file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let owned = data["users"][name.to_lowercase()]["progress"]["owned"]["char"].as_array();
        owned.into_iter().flatten().filter_map(Value::as_u64).collect()
    }

    fn name(&self, token: &str) -> Option<String> {
        let claims = decode::<Claims>(token, &self.key, &Validation::new(Algorithm::HS256)).ok()?.claims;
        match std::fs::read(&self.data_file) {
            Ok(bytes) => {
                let data: Value = serde_json::from_slice(&bytes).ok()?; // unreadable: refuse rather than guess
                if data["revoked"].get(&claims.jti).is_some() {
                    return None;
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {} // nobody has logged out yet
            Err(_) => return None,
        }
        Some(claims.name).filter(|n| !n.is_empty())
    }
}

/// What a connection tells the task that owns the rooms. Every value is moved across, nothing is shared.
enum Cmd {
    Join { conn: u64, name: String, code: String, resume: bool, out: Out, seated: oneshot::Sender<bool> },
    Msg(u64, Value),
    Gone(u64, bool),
}

async fn hub(mut rx: mpsc::Receiver<Cmd>) {
    let mut lobby = Lobby::default();
    let mut sweep = tokio::time::interval(Duration::from_millis(500));
    loop {
        tokio::select! {
            cmd = rx.recv() => match cmd {
                Some(Cmd::Join { conn, name, code, resume, out, seated }) => {
                    let _ = seated.send(lobby.join(conn, name, code, resume, out, Instant::now()));
                }
                Some(Cmd::Msg(conn, msg)) => lobby.message(conn, &msg, Instant::now()),
                Some(Cmd::Gone(conn, clean)) => lobby.gone(conn, clean, Instant::now()),
                None => break,
            },
            _ = sweep.tick() => lobby.expire(Instant::now()),
        }
    }
}

#[derive(Clone)]
struct App {
    cmds: mpsc::Sender<Cmd>,
    auth: Arc<Auth>, // read only
}

static NEXT_CONN: AtomicU64 = AtomicU64::new(1);

async fn ws_handler(ws: WebSocketUpgrade, State(app): State<App>) -> Response {
    ws.max_message_size(4096).on_upgrade(move |s| client(s, app))
}

async fn close(mut socket: WebSocket, code: u16) {
    let _ = socket.send(Message::Close(Some(CloseFrame { code, reason: "".into() }))).await;
    // wait for the client's reply: hanging up first shows it a plain network error (1006), not the code
    let _ = tokio::time::timeout(SEND_TIMEOUT, async { while let Some(Ok(_)) = socket.recv().await {} }).await;
}

/// `false` once the socket cannot take any more: broken, or stuck for too long.
async fn send(socket: &mut WebSocket, msg: Message) -> bool {
    matches!(tokio::time::timeout(SEND_TIMEOUT, socket.send(msg)).await, Ok(Ok(())))
}

async fn client(mut socket: WebSocket, app: App) {
    let Ok(Some(Ok(Message::Text(first)))) = tokio::time::timeout(HELLO_TIMEOUT, socket.recv()).await else { return };
    let Ok(hello) = serde_json::from_str::<Hello>(&first) else { return };
    let Some(name) = app.auth.name(&hello.token) else { return close(socket, AUTH_FAILED).await };

    let chars = app.auth.chars(&name); // bought in the menu, before the match page opened
    let conn = NEXT_CONN.fetch_add(1, Ordering::Relaxed);
    let (out, mut inbox) = mpsc::channel(256);
    let (seated, answer) = oneshot::channel();
    let join = Cmd::Join { conn, name, code: hello.code, resume: hello.resume, out, seated };
    if app.cmds.send(join).await.is_err() {
        return;
    }
    if !answer.await.unwrap_or(false) {
        return close(socket, SEAT_GONE).await;
    }

    let mut ping = tokio::time::interval(PING);
    let mut heard = Instant::now();
    let mut clean = false;
    loop {
        tokio::select! {
            msg = socket.recv() => {
                let Some(Ok(msg)) = msg else { break };
                heard = Instant::now();
                match msg {
                    Message::Text(text) => {
                        if let Ok(mut m) = serde_json::from_str::<Value>(&text) {
                            // nobody is shown wearing a character they have not bought
                            if m["t"] == "look" && !m["char"].as_u64().is_some_and(|c| chars.contains(&c)) {
                                m["char"] = 0.into();
                            }
                            if app.cmds.send(Cmd::Msg(conn, m)).await.is_err() { break }
                        }
                    }
                    Message::Close(frame) => {
                        // 1000 = closed by the game, 1001 = the browser left the page
                        clean = matches!(frame.map(|f| f.code), Some(1000 | 1001));
                        break;
                    }
                    _ => {}
                }
            },
            // None: a reconnect took this seat over
            out = inbox.recv() => match out {
                Some(text) => if !send(&mut socket, Message::Text(text.into())).await { break },
                None => break,
            },
            _ = ping.tick() => {
                if heard.elapsed() > SILENT || !send(&mut socket, Message::Ping(Default::default())).await { break }
            }
        }
    }
    let _ = app.cmds.send(Cmd::Gone(conn, clean)).await;
}

#[tokio::main]
async fn main() {
    // read before .env: its PORT belongs to apps/api
    let port = std::env::var("PORT").unwrap_or_else(|_| "8080".into());
    let _ = dotenvy::dotenv(); // the variables may be set already
    let secret = std::env::var("JWT_SECRET").ok().filter(|s| !s.is_empty()).expect("set JWT_SECRET in .env (see .env.example)");
    let data_file = std::env::var("DATA_FILE").unwrap_or_else(|_| "data.json".into());
    let auth = Arc::new(Auth { key: DecodingKey::from_secret(secret.as_bytes()), data_file });

    let (cmds, rx) = mpsc::channel(1024);
    tokio::spawn(hub(rx));
    // /health is for the load balancer
    let app = Router::new().route("/ws", get(ws_handler)).route("/health", get(|| async { "ok" })).with_state(App { cmds, auth });
    let listener = tokio::net::TcpListener::bind(format!("0.0.0.0:{port}")).await.expect("port is taken");
    println!("match server ready on ws://localhost:{port}/ws");
    axum::serve(listener, app).await.expect("serve");
}
