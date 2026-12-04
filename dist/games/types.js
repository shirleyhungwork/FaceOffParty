"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRound = createRound;
function createRound(game) {
    return {
        game,
        open: false,
        armed: false,
        t0: 0,
        res: new Map(),
        down: new Map(),
        last: new Map(),
        detail: new Map(),
    };
}
