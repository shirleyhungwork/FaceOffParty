"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPerfectFiveGame = createPerfectFiveGame;
const types_1 = require("./types");
/** Perfect Five: hold for five seconds; score is based on distance from target. */
function createPerfectFiveGame({ io, sleep }) {
    async function play(room) {
        const round = (0, types_1.createRound)('perfectfive');
        room.round = round;
        const emit = (event, data) => io.to(room.code).emit(event, data);
        emit('game:intro', { game: 'perfectfive' });
        await sleep(2500);
        for (let n = 3; n > 0; n--) {
            emit('game:countdown', { game: 'perfectfive', n });
            await sleep(1000);
        }
        round.open = true;
        emit('pf:start', { ms: 12000, target: 5000 });
        await sleep(12000);
        round.open = false;
        room.round = undefined;
        return round;
    }
    function handleInput(round, uid, type) {
        if (!round.open || round.res.has(uid))
            return;
        const now = Date.now();
        if (type === 'down' && !round.down.has(uid)) {
            round.down.set(uid, now);
            return;
        }
        if (type === 'up' && round.down.has(uid)) {
            const duration = now - round.down.get(uid);
            const difference = Math.abs(duration - 5000);
            round.res.set(uid, Math.max(0, Math.round(1000 - difference / 2)));
            round.detail.set(uid, difference === 0
                ? 'Perfect! Exactly 5.00s'
                : `${(difference / 1000).toFixed(2)}s ${duration < 5000 ? 'too early' : 'too late'}`);
        }
    }
    return { play, handleInput };
}
