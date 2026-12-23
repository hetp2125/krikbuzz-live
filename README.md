# Krikbuzz Live
Real-time simulated cricket match centre (React, Express, ws, SQLite).

**Live link:** _add after deploying_

## Setup
Node 22.13+.
```
npm install
npm run build
npm start
```
Open http://localhost:3000. Test: `npm test`. Load test with the server running: `node load.js`.
Settings are listed in `.env.example`; load them with `node --env-file=.env server.js`.

## Deploy
Create a Docker web service from this repo. Set `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. Attach a disk at `/data`. Run one instance.

## Test logins
- Fan: sign up on the site, or add your demo account here: _email / password_
- Admin: set by `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Shared with evaluators privately, never committed.

## Feature status
| Feature | Status |
|---|---|
| Required API and `/ws` | Done |
| Auth and roles, live feed, replay, predictions | Done |
| Chat rate limit | Done |
| AI moderation | LLM when `AI_API_KEY` and `AI_MODEL` are set, otherwise word filter |
| AI commentary | LLM with key (skipped when 3 requests are already in flight), otherwise templates |
| Ask the Match | Computed from stored balls; limited set of question types |
| UI loading, error, accessibility | Basic |
| Redis scaling, AI innings summary | Not done |
| Push, offline PWA, voice Ask | Not done |

## AI usage log
| Tool | Used for |
|---|---|
| Claude (Anthropic), chat | Generated the application code, tests and these docs from the project brief |
| Me | _describe what you reviewed, changed, tested and deployed_ |
| Runtime LLM (optional) | Commentary, moderation, rewording verified answers |
