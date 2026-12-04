"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createQuickDrawGame = createQuickDrawGame;
const types_1 = require("./types");
/** Quick Draw: first valid tap after GO wins; early taps are false starts. */
function createQuickDrawGame({ io, sleep, randomInt }) {
    async function play(room) {
        const round = (0, types_1.createRound)('quickdraw');
        room.round = round;
        const emit = (event, data) => io.to(room.code).emit(event, data);
        emit('game:intro', { game: 'quickdraw' });
        await sleep(2500);
        for (let n = 3; n > 0; n--) {
            emit('game:countdown', { game: 'quickdraw', n });
            await sleep(1000);
        }
        emit('qd:wait');
        await sleep(2000 + randomInt(4000));
        round.t0 = Date.now();
        round.open = true;
        emit('qd:go');
        await sleep(3000);
        round.open = false;
        room.round = undefined;
        return round;
    }
    function handleInput(round, uid, type) {
        if (type !== 'tap' || round.res.has(uid))
            return;
        if (!round.open) {
            round.res.set(uid, 0);
            round.detail.set(uid, 'False start');
            return;
        }
        const elapsed = Date.now() - round.t0;
        round.res.set(uid, Math.max(0, 1000 - elapsed));
        round.detail.set(uid, `${(elapsed / 1000).toFixed(2)}s reaction time`);
    }
    return { play, handleInput };
}
