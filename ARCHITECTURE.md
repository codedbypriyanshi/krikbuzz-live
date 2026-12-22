# Krikbuzz Live — Architecture

## 1. System Diagram

```mermaid
flowchart LR
    Sim["Ball Simulator (every 2.5s)"] -->|Atomic tx: seq = MAX+1| DB[("SQLite (WAL mode)")]
    Sim -->|Big moments: 4/6/W| LLM["Gemini 3.5 Flash-Lite"]
    Sim -->|broadcastBall| Hub["Native WS Hub (/ws)"]
    API["Express REST API (/api/*)"] <--> DB
    API -->|Moderate chat & Q&A| LLM
    API -->|Broadcast chat / leaderboard| Hub
    Hub <-->|Replay since=seq + Live stream| Client["React (Vite + Tailwind)"]
    Client <-->|Auth, Predict, Chat, Ask| API
```

## 2. Data Model (SQLite, WAL mode)

- **`users`**: `id`, `email` (unique), `password_hash` (bcrypt), `name`, `role` (`'user'` | `'admin'`), `created_at`
- **`matches`**: `id` (`'demo'`), `team_a`, `team_b`, `batting_team`, `bowling_team`, `innings`, `runs`, `wickets`, `over_num`, `ball_in_over`, `target`, `last_seq`, `updated_at`
- **`balls`**: `id`, `match_id`, `seq` (`UNIQUE(match_id, seq)` — strictly increasing integer), `innings`, `over_num`, `ball_in_over`, `runs`, `extras`, `extra_type`, `is_wicket`, `wicket_type`, `batter`, `bowler`, `score_text`, `commentary`, `created_at`
- **`predictions`**: `id`, `match_id`, `user_id`, `innings`, `over_num`, `bucket` (`'0-5'` | `'6-10'` | `'11+'`), `status` (`'pending'` | `'won'` | `'lost'`), `points_awarded` — `UNIQUE(match_id, user_id, innings, over_num)`
- **`chat_messages`**: `id`, `match_id`, `user_id`, `user_name`, `text`, `created_at`

## 3. Lossless Reconnect & Catch-Up Design

1. Client tracks the highest `seq` seen (`lastSeqRef`).
2. On disconnect (or the built-in **Drop Net / Go Online** toggle), client reconnects with exponential backoff (1s → 2s → 4s → 5s cap) to `/ws?matchId=demo&since=<lastSeq>`.
3. Server (`wsHub.ts`) registers the socket in `clientsByMatch` **before** querying `getBallsSince(matchId, since)` from SQLite.
4. Both server (`socket.lastSentSeq`) and client (`seenSeqsRef`) deduplicate by `seq`, guaranteeing zero missed balls and zero duplicates even if a delivery occurs mid-replay.
5. When the `demo` match finishes innings 2 and loops back to ball `0.1`, **`seq` never resets** (`MAX(seq) + 1`), keeping reconnecting clients synchronized forever.

## 4. Key Engineering Trade-Offs

- **Native `ws` vs. Socket.IO**: Chosen for zero protocol overhead and compatibility with standard WebSocket clients used by automated contract tests.
- **SQLite (WAL) vs. PostgreSQL**: Zero-dependency single-container deployment for the demo; `db.ts` isolates queries so swapping to PostgreSQL is localized to one module.
- **Gemini quota conservation**: Commentary calls Gemini only on big moments (`4`, `6`, `W`) with a `1500ms` timeout, reserving free-tier RPM for **Ask AI** (`8000ms` timeout) and chat moderation (`2500ms` timeout), with deterministic live-state fallbacks so the match never stalls.
- **Single-origin container**: Express serves the compiled React SPA, `/api/*`, and `/ws` from port `4000`, avoiding CORS issues and giving automatic `wss://` behind Render TLS.

## 5. Scaling to 1M+ Concurrent Fans (Next Steps)

1. Replace SQLite with **PostgreSQL** (read replicas for `/balls` catch-up queries).
2. Add **Redis Pub/Sub** between the simulator and multiple stateless WebSocket nodes behind a load balancer.
3. Cache recent `/balls` replay windows in Redis sorted sets to offload database reads during reconnect storms.
