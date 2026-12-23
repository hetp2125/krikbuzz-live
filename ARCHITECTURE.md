# Architecture
```mermaid
flowchart LR
  UI[React client] -->|REST| API[Express API]
  UI <-->|/ws balls, /social, /room| HUB[WebSocket hub]
  SIM[Ball simulator] --> DB[(SQLite)]
  SIM --> HUB
  API --> DB
  API -.-> LLM[LLM provider]
  SIM -.async.-> LLM
```
All server parts run in one Node process.

## Data model
- `users(id, email, name, hash, role)`
- `balls(seq, game, innings, data JSON)`; the score is calculated from these rows
- `preds(uid, game, innings, over, bucket, points)`, unique per fan per over
- `chat(id, uid, name, text, at, blocked)`, `rchat(id, code, name, text, at)`
- `rooms(code, uid)`, `calls(uid, after, call)`

## Replay
A ball is saved, then broadcast. On connect, the server sends balls after `since` and subscribes the socket in one synchronous block, so nothing is missed or duplicated.

## Grounding
Answers are computed from stored balls. An LLM may only reword them, and the rewording is rejected if the numbers differ. This does not check names or wording. Commentary is restricted by prompt only.

## Trade-offs
- SQLite: no database server, but one instance and a persistent disk are needed.
- Synchronous queries: simple ordering, but they block the event loop.
- The score is recalculated on request: always consistent, costly under load.

## At 100,000 fans
Likely first limits: score requests after every ball, then WebSocket fan-out on one process. Fixes: push the score with each ball or cache it, move to Postgres, run the simulator once, fan out through Redis Pub/Sub behind a load balancer. Not load tested at that scale.
