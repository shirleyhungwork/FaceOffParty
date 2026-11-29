# Party Pack Server (Quick Draw · Tap Frenzy · Perfect Five)
Node + TypeScript, Express, Socket.IO, PostgreSQL. No cloud-provider dependencies.

## Run with Docker
    cp .env.example .env   # set JWT_SECRET and PUBLIC_URL
    docker compose up -d --build
## Run without Docker (Node 20+, PostgreSQL 13+)
    cp .env.example .env && export $(grep -v '^#' .env | xargs)
    npm install && npm run build && npm start      # migrations run automatically on boot
Put a reverse proxy (nginx/Caddy) with TLS in front for VPS/AWS; Socket.IO needs WebSocket upgrade passthrough.
Static client files placed in `public/` are served at `/` (`demo/index.html` is an offline hot-seat demo).

## REST
- POST /api/auth/guest {name} -> {token,uid,name}
- POST /api/rooms (Bearer) {mode:"online"|"in-person",maxPlayers:2-12} -> {code,url,qr(dataURL)}
- GET /api/rooms/:code · GET /api/rooms/:code/history · GET /api/me/history (Bearer) · GET /health
## Socket.IO (connect with `auth:{token}`)
Client→server: `room:join(code,cb)`, `room:kick(id)`, `room:start(cb)` (host), `input {type}`
 (quickdraw: `tap`; tapfrenzy: `tap`; perfectfive: `down` / `up`)
Server→client: `room:update`, `room:kicked`, `game:intro`, `game:countdown{n}`, `qd:wait`, `qd:go`,
 `tf:start{ms}`, `pf:start{ms,target}`, `game:result{results,totals}`, `session:end{champion,totals}`
Reconnection: reconnect with the same token; the server re-attaches you to your room.
## Scoring (server-side only)
Quick Draw 1000−reaction ms (early = 0) · Tap Frenzy 10/tap (40 ms rate cap) · Perfect Five 1000−|hold−5000|/2.
Ranking points 10/7/5/3/2/1 per game; highest cumulative total is champion; results stored in PostgreSQL.
## Known gaps
Networked React/Three.js client not included; no package-lock.json (run `npm install` once to create it).
