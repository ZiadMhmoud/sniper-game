# Rooftop sniper duel

Three.js game (Vite). `npm install && npm run dev`. Online 1v1: `pnpm server` (accounts, Node) and `pnpm match` (match server, Rust).

## Files not in this repo
The character and animation files come from [Mixamo](https://www.mixamo.com), whose terms forbid redistributing them, so they are left out: `public/Swat.fbx`, `public/anim/**` and `public/npc/*.fbx`. Download your own from Mixamo into those paths (names are listed in `src/actors/character.js` and `src/actors/people.js`) or the characters will not load.

Other assets and their licences: see `CREDITS.md`.

## Layout (monorepo, pnpm)

| Path | What |
|---|---|
| `index.html`, `menu.html` | the two pages of the game client (Vite + Three.js) |
| [`src/`](src/README.md) | the client's code: match, world, actors, effects, menu (start here) |
| `public/` | models, sounds and textures, served as they are |
| `assets/`, `vendor/` | original model downloads and licences; third-party code |
| [`server/`](server/README.md) | the Node accounts API the game uses today (`pnpm server`) |
| [`tests/`](tests/README.md) | the checks |
| [`docs/`](docs/README.md) | spec, ideas |
| [`apps/api`](apps/api/README.md) | accounts, matchmaking, leaderboard, shop: Node + TypeScript (Fastify) |
| [`apps/game-server`](apps/game-server/README.md) | the authoritative match server: Rust (tokio + axum, WebSocket) |
| [`packages/protocol`](packages/protocol/README.md) | the wire format (`.proto`), the single source for both sides |
| [`server-rs/`](server-rs/README.md) | an earlier Rust server experiment |

Commands: `pnpm install`, `pnpm gen` (protocol -> TypeScript), `pnpm dev:api`, `pnpm test:api`, `pnpm typecheck`, `pnpm test:game-server`, `docker compose up -d` (Postgres + Redis).
Copy `.env.example` to `.env` first.

`pnpm server` (accounts and online play) needs PostgreSQL with a database called `sniper`, and `DATABASE_URL` and `JWT_SECRET` in `.env`; see [server/README.md](server/README.md).

## عقل البوت (Claude)

البوت صعب من غير أي إعداد، وبيتعلم أماكنك المفضلة. عشان Claude يغيّر خطته كل جولة، شغّل `pnpm server` بمفتاح API (بيتحسب على حسابك، طلب واحد في الجولة) وإنت مسجّل دخول في اللعبة:

```powershell
$env:ANTHROPIC_API_KEY="ضع مفتاحك هنا"; pnpm server
```

الموديل `claude-opus-5-5`، وتقدر تغيّره بـ `BOT_MODEL` (مثلاً `claude-haiku-5-5` أرخص بكتير). الحد: طلب كل 5 ثواني و300 في اليوم.
