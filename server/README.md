# Legends of Eternity — online server

One Node.js process provides everything online play needs:

| Feature | How |
|---|---|
| **Accounts** | `POST /api/register`, `/api/login`, `/api/guest`, `/api/logout`, `GET /api/me`. Passwords are stored as salted **scrypt** hashes; sessions are random 256-bit bearer tokens (stored hashed, 30-day expiry). Login/register are rate-limited per IP. |
| **Profiles & history** | `GET /api/profile/<name>` (rank, W/L, most-played legends, last 20 matches with K/D/A and MMR change). |
| **Ranked** | Hidden MMR (team Elo, K = 48 → 32 → 24 as you play more), shown as tiers **Iron, Bronze, Silver, Gold, Platinum, Diamond** (divisions IV–I, 0–99 pts) and **Eternal**. `GET /api/leaderboard` = top 100. Ranked needs a registered account. |
| **Matchmaking** | `ranked` and `casual` queues over WebSocket (`/ws`). Up to 10 humans per match, balanced across teams by MMR; ranked widens its MMR window the longer you wait. If a lobby is not full after `LOE_FILL_*` seconds, AI legends fill the empty slots (they count as fixed-rating opponents for MMR). |
| **Draft** | Each legend once per match, battle-spell choice, lock-in, timer; unpicked players get a random legend, AI fills roles. |
| **Matches** | Deterministic lockstep at 30 Hz with an authoritative server simulation (see below). Quick chat (team only), surrender vote (whole team, after `LOE_SURRENDER_AFTER` s), disconnect → AI takes over your legend, reconnect → you rejoin the running match. |
| **Web client** | Serves `web/dist` so one URL is the whole game. |

## Run locally
```bash
cd web && npm install && npm run build && cd ..
cd server && npm install && npm start        # http://localhost:8080
```
Open `http://localhost:8080`, press **🌐 Online**, create an account or play as guest. Open a second browser (or a private window / another device on the LAN using `http://<your-ip>:8080`) to play against or with a friend. With nobody else in the queue, AI legends fill the match after 15 s (casual) / 45 s (ranked).

## Deploy (public URL)
Any host that runs a Docker container or Node 18+ with WebSockets works (Render, Fly.io, Railway, a VPS…):
```bash
docker build -t legends-of-eternity .
docker run -d -p 8080:8080 -v loe-data:/data legends-of-eternity
```
Put it behind HTTPS (most hosts do this automatically). The browser game and the Android app connect with `wss://` when the server URL is `https://`. **Pages served over https can only use an https server**, so a public deployment must have TLS.

### Environment variables
| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 8080 | HTTP/WebSocket port |
| `LOE_DB` | `server/data/db.json` | Where accounts, rankings and match history are stored (one JSON file, atomic writes) |
| `LOE_STATIC` | `web/dist` | Built web client to serve |
| `LOE_FILL_CASUAL` / `LOE_FILL_RANKED` | 15 / 45 | Seconds before AI fills an incomplete lobby |
| `LOE_DRAFT_SECS` | 30 | Draft timer |
| `LOE_LOAD_SECS` | 25 | Max wait for slow loaders before the match starts |
| `LOE_SURRENDER_AFTER` | 300 | Game seconds before a surrender vote is allowed |

## Connecting the clients
* **Browser build served by this server:** the server address is pre-filled.
* **Browser build hosted elsewhere / Android APK:** enter the server address (e.g. `https://loe.example.com`) on the Online sign-in screen. It is remembered. The APK may also use `http://192.168.x.x:8080` on a home network.

## How the netcode works
Every client runs the same deterministic core simulation (`web/src/core`, seeded RNG, fixed 1/30 s step, per-match unit ids). Players send **commands** (move direction, move-to, attack target, cast, buy, level up…), never state. The server validates and rate-limits them, stamps them with the tick they apply to, applies them to its **own** simulation and broadcasts `{tick, commands}` to everyone. Clients only advance to ticks the server has confirmed, so all simulations stay identical.

* Every second each client reports a hash of its state; on a mismatch the server sends the full command log and the client re-simulates the match from the start (this is also how reconnecting works).
* The result, rating changes and history come from the server's simulation, so editing a local client cannot fake a win.
* Known limitation: lockstep sends the whole match state to each client, so a modified client could reveal enemies hidden by fog of war ("map hack"). Fixing that needs a server-side state-streaming model.
* Determinism relies on identical IEEE-754 math in JavaScript engines. It was verified on V8 (Node, Chrome / Android System WebView); Safari/Firefox are expected to match but were not tested.

## Tests
```bash
cd server && npm test          # API test + a full accelerated online match: matchmaking, draft,
                               # lockstep, forced desync + recovery, disconnect/reconnect, ranked MMR
cd ../web && node tests/determinism.mjs   # two simulations with the same inputs stay bit-identical
npm run build && node tests/online.cjs     # two real browsers play online through the real server
```

## Scaling notes
A single process simulates many matches (a full 15-minute match simulates in ~10 s of CPU). The JSON store suits one server instance; for many concurrent players move `db.js` to PostgreSQL/SQLite and run one match process per core.
