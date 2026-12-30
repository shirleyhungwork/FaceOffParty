/** Shared server-side types used by the room/session core and game modules. */

export type Player = {
  id: string;
  name: string;
  avatar: string;
  sock?: string;
  online: boolean;
  reconnecting?: boolean;
  reconnectTimer?: ReturnType<typeof setTimeout>;
  ready?: boolean;
  total: number;
};

export type StandardRound = {
  game: string;
  open: boolean;
  armed: boolean;
  t0: number;
  res: Map<string, number>;
  down: Map<string, number>;
  last: Map<string, number>;
  detail: Map<string, string>;
  missed: Set<string>;
  phase?: string;
  phaseEndsAt?: number;
  phaseStartedAt?: number;
  durationMs?: number;
  targetMs?: number;
  countdown?: number;
};

export type Tab7State = {
  active: string[];
  eliminated: string[];
  eliminationInfo: Map<string, { round: number; reason: string; number: number }>;
  missed: Set<string>;
  number: number;
  round: number;
  turnId: number;
  currentPlayerId: string;
  turnEndsAt: number;
  timer?: ReturnType<typeof setTimeout>;
  paused: boolean;
  finished: boolean;
  resolve: (rows: any[]) => void;
};

export interface BalloonBlastState {
  secretNumber: number;
  minRange: number;
  maxRange: number;
  currentPlayerIndex: number;
  playerOrder: string[];
  eliminatedPlayers: string[];
  lastGuess: number | null;
  lastGuessResult:
    | "too-low"
    | "too-high"
    | "eliminated"
    | null;
  championId: string | null;
  status: "playing" | "finished";
}

export type GameReadyCheck = {
  game: string;
  ready: Set<string>;
  waiting: Set<string>;
  expired: Set<string>;
  timers: Map<string, ReturnType<typeof setTimeout>>;
  resolve: () => void;
  finished: boolean;
};


export type Room = {
  code: string;
  hostId: string;
  mode: string;
  max: number;

  gameCount: number;
  gameSelectionMode: 'random' | 'manual';

  gameSelectionPending?: {
    round: number;
    total: number;
    games: string[];
    resolve: (game: string) => void;
  };

  state: 'lobby' | 'playing';
  players: Map<string, Player>;
  round?: StandardRound;
  tab7?: Tab7State;
  balloonBlast?: BalloonBlastState;
  active: number;
  expiryTimer?: ReturnType<typeof setTimeout>;
  sessionRunning?: boolean;
  cancelled?: boolean;
  activeGame?: string;
  readyCheck?: GameReadyCheck;
  shareScreen: boolean;

  colorPanic?: {
    startedAt: number;
    endsAt: number;
    scores: Map<string, number>;
    questions: Map<string, any>;
    answered: Map<string, number>;
    finished: boolean;
    timer?: ReturnType<typeof setTimeout>;
  };
};

