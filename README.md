# Rooftop sniper duel

Three.js game (Vite). `npm install && npm run dev`. Optional 1v1 server: `npm run server` (Node) or `server-rs/` (Rust, work in progress).

## Files not in this repo
The character and animation files come from [Mixamo](https://www.mixamo.com), whose terms forbid redistributing them, so they are left out: `public/Swat.fbx`, `public/anim/**` and `public/npc/*.fbx`. Download your own from Mixamo into those paths (names are listed in `character.js` and `people.js`) or the characters will not load.

Other assets and their licences: see `CREDITS.md`.

## Layout (monorepo, pnpm)

| Path | What |
|---|---|
| `/` (root) | the game client: Vite + Three.js, menu and match |
| `apps/api` | accounts, matchmaking, leaderboard, shop: Node + TypeScript (Fastify) |
| `apps/game-server` | the authoritative match server: Rust (tokio + axum, WebSocket) |
| `packages/protocol` | the wire format (`.proto`), the single source for both sides |
| `api.js`, `server.js` | the first prototype of the API and duel server; replaced step by step by the apps above |

Commands: `pnpm install`, `pnpm gen` (protocol -> TypeScript), `pnpm dev:api`, `pnpm test:api`, `pnpm typecheck`, `pnpm test:game-server`, `docker compose up -d` (Postgres + Redis).
Copy `.env.example` to `.env` first.
