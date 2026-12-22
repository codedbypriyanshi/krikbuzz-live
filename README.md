# Krikbuzz Live — Real-Time Cricket Match Centre

Mobile-first real-time cricket match centre built for the **India AI Open** problem statement.

## Features Included
- **Always-Live Ball Simulator**: Drives match `id="demo"` every 2.5s, looping forever with strictly monotonic `seq` numbers (never resets on loop so reconnecting clients never miss a ball).
- **Native WebSocket Hub (`/ws?matchId=<id>&since=<seq>`)**: Replays missed balls in order, deduplicates during handoff, and fans out live balls, chat messages, and leaderboard updates.
- **Mobile-First React Client**: Sticky live scoreboard, ball-by-ball feed, over-runs predictions (`0-5`, `6-10`, `11+`), live leaderboard, moderated fan chat, "Ask the match" AI Q&A, and a built-in **Simulate Offline** toggle to demo lossless catch-up.
- **LLM Integration (Gemini 2.5 Flash)**: Powers live commentary, chat moderation, and match-grounded Q&A—with low-latency timeouts and deterministic fallbacks so the match never stalls if no API key is set.
- **Persistent SQLite Storage**: Stores users, matches, balls, predictions, and chat messages with WAL mode enabled.

## Quick Start

### 1. Configure environment
```bash
cp .env.example server/.env
# Optionally add your GEMINI_API_KEY inside server/.env
```

### 2. Install dependencies
```bash
npm run install:all
```

### 3. Run backend & frontend (two terminals)
```bash
# Terminal 1 — API + WebSocket Hub + Demo Simulator (http://localhost:4000)
npm run dev:server

# Terminal 2 — Mobile-first React Client (http://localhost:5173)
npm run dev:client
```

### 4. Verify the required contract
With the server running on `http://localhost:4000`, run:
```bash
npm run test:contract
```

## Implemented API Contract

| Endpoint | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/matches` | Public | Lists matches including always-live `demo` |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ balls: [...] }` with `seq > since` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls then streams `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` where bucket is `0-5`, `6-10`, or `11+` |
| `GET /api/matches/:id/leaderboard` | Public | Ranked fan prediction leaderboard |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` — LLM-moderated, persisted, and broadcast over WS |
| `POST /api/matches/:id/ask` | Public / Bearer | `{ question }` → `{ answer }` grounded in live match state |
| `POST /api/matches/:id/simulate` | **Admin Bearer** | Forces a simulated ball (returns `401` unauth, `403` non-admin) |
