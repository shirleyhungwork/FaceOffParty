"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createTapFrenzyGame = createTapFrenzyGame;
const types_1 = require("./types");
/** Tap Frenzy: collect taps for ten seconds, with a 40ms anti-autoclick gate. */
function createTapFrenzyGame({ io, sleep }) {
    async function play(room) {
        const round = (0, types_1.createRound)('tapfrenzy');
        room.round = round;
        const emit = (event, data) => io.to(room.code).emit(event, data);
        emit('game:intro', { game: 'tapfrenzy' });
        await sleep(2500);
        for (let n = 3; n > 0; n--) {
            emit('game:countdown', { game: 'tapfrenzy', n });
            await sleep(1000);
        }
        round.open = true;
        emit('tf:start', { ms: 10000 });
        await sleep(10000);
        round.open = false;
        room.round = undefined;
        return round;
    }
    function handleInput(round, uid, type) {
        if (type !== 'tap' || !round.open)
            return;
        const now = Date.now();
        if (now - (round.last.get(uid) || 0) < 40)
            return;
        round.last.set(uid, now);
        round.res.set(uid, (round.res.get(uid) || 0) + 10);
    }
    return { play, handleInput };
}
