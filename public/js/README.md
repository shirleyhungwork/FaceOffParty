# Frontend JavaScript layout

- `app.js` contains shared application state, room/lobby UI, Socket.IO wiring, and session/results flow.
- `games/quickdraw.js`, `games/tapfrenzy.js`, `games/perfectfive.js`, and `games/tab7.js` contain each game's browser-side UI and interactions.
- Game scripts load before `app.js` as classic scripts so their global function declarations are available to shared Socket.IO handlers.

When adding a mini-game, add its browser-side implementation under `games/` and include its script in `index.html` before `app.js`.
