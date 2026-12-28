
/**
 * Central list of games included in a FaceOffParty session.
 */

export const GAME_ORDER = [
  'quickdraw',
  'tapfrenzy',
  'perfectfive',
  'tab7',
  'fakeartist',
  'balloonblast',
  'redlightrun',
  'mastermind',
  'colorpanic',
  'pianorush',
] as const;

export type GameId = (typeof GAME_ORDER)[number];

export const GAME_INFO: Record<GameId, { name: string; icon: string }> = {
  quickdraw: { name: 'Quick Draw', icon: '⚡' },
  tapfrenzy: { name: 'Tap Frenzy', icon: '👆' },
  perfectfive: { name: 'Perfect Five', icon: '🎯' },
  tab7: { name: 'Tab 7', icon: '👏' },
  fakeartist: { name: 'Fake Artist', icon: '🎨' },
  balloonblast: { name: 'Balloon Blast', icon: '🎈' },
  redlightrun: { name: 'Red Light Run', icon: '🚦' },
  mastermind: { name: 'Master Mind', icon: '🧠' },
  colorpanic: { name: 'Color Panic', icon: '🌈' },
  pianorush: { name: 'Piano Rush', icon: '🎹' },
};

export const GAME_MIN_PLAYERS: Record<GameId, number> = {
  quickdraw: 2,
  tapfrenzy: 2,
  perfectfive: 2,
  tab7: 2,
  fakeartist: 3,
  balloonblast: 2,
  redlightrun: 2,
  mastermind: 2,
  colorpanic: 2,
  pianorush: 2,
};
