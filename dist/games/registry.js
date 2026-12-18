"use strict";
/**
 * Central list of games included in a FaceOffParty session.
 * Add new games here only after their server and client modules are ready.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.GAME_INFO = exports.GAME_ORDER = void 0;
exports.GAME_ORDER = [
    'quickdraw',
    'tapfrenzy',
    'perfectfive',
    'tab7',
    'fakeartist',
];
exports.GAME_INFO = {
    quickdraw: { name: 'Quick Draw', icon: '⚡' },
    tapfrenzy: { name: 'Tap Frenzy', icon: '👆' },
    perfectfive: { name: 'Perfect Five', icon: '🎯' },
    tab7: { name: 'Tab 7', icon: '👏' },
    fakeartist: { name: 'Fake Artist', icon: '🎨' },
};
