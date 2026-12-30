import type { Room, StandardRound } from '../gameTypes';

export type GameIO = {
  to(room: string): { emit(event: string, data?: any): unknown };
};

export type StandardGameDependencies = {
  io: GameIO;
  sleep: (ms: number) => Promise<unknown>;
  randomInt: (max: number) => number;
};

export type StandardGameController = {
  play(room: Room): Promise<StandardRound>;
  handleInput(
    round: StandardRound,
    uid: string,
    type: string,
    socketId?: string
  ): void;
};


export function createRound(game: string): StandardRound {
  return {
    game,
    open: false,
    armed: false,
    t0: 0,
    res: new Map(),
    down: new Map(),
    last: new Map(),
    detail: new Map(),
    missed: new Set(),
  };
}

