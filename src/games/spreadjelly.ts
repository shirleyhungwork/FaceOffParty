
import type { Room } from '../gameTypes';

const ROUND_MS = 30_000;
const TICK_MS = 100;
const GRID_COLS = 12;
const GRID_ROWS = 8;
const GRID_SIZE = GRID_COLS * GRID_ROWS;

type JellyPlayer = {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tiltX: number;
  tiltY: number;
  coverage: boolean[];
  spread: number;
  inputAt: number;
  score: number;
  hue: number;
};

type JellyState = {
  players: Map<string, JellyPlayer>;
  startedAt: number;
  endsAt: number;
  finished: boolean;
  timer?: ReturnType<typeof setInterval>;
  resolve: (rows: any[]) => void;
};

type IO = {
  to(room: string): {
    emit(event: string, data?: any): unknown;
  };
};

export function createSpreadJellyGame({
  io,
  points,
}: {
  io: IO;
  points: number[];
}) {
  const states = new WeakMap<Room, JellyState>();

  function emit(room: Room, event: string, data?: any) {
    io.to(room.code).emit(event, data);
  }


  function markCoverage(
    p: JellyPlayer,
    fromX = p.x,
    fromY = p.y
  ) {
    const ax = fromX;
    const ay = fromY;
    const bx = p.x;
    const by = p.y;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
  
    // A wider, smoother jelly trail.
    const radiusX = 0.28;
    const radiusY = 0.32;
  
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const index = row * GRID_COLS + col;
        if (p.coverage[index]) continue;
  
        const gx = ((col + 0.5) / GRID_COLS) * 2 - 1;
        const gy = ((row + 0.5) / GRID_ROWS) * 2 - 1;
  
        // Find the closest point on the movement path.
        const t = lengthSq > 0
          ? Math.max(0, Math.min(1,
              ((gx - ax) * dx + (gy - ay) * dy) / lengthSq
            ))
          : 1;
  
        const closestX = ax + t * dx;
        const closestY = ay + t * dy;
  
        const nx = (gx - closestX) / radiusX;
        const ny = (gy - closestY) / radiusY;
  
        if (nx * nx + ny * ny <= 1) {
          p.coverage[index] = true;
        }
      }
    }
  
    const covered = p.coverage.filter(Boolean).length;
    p.spread = covered / GRID_SIZE;
    p.score = Math.round(p.spread * 100);
  }
  

  function makeSnapshot(room: Room, state: JellyState) {
    return {
      remainingMs: Math.max(0, state.endsAt - Date.now()),
      players: [...state.players.values()].map(p => ({
        id: p.id,
        name: room.players.get(p.id)?.name || 'Player',
        x: p.x,
        y: p.y,
        spread: p.spread,
        score: p.score,
        coverage: p.coverage,
        hue: p.hue,
      })),
    };
  }

  function finish(room: Room, state: JellyState) {
    if (state.finished) return;

    state.finished = true;
    if (state.timer) clearInterval(state.timer);

    const players = [...state.players.values()]
      .map(p => {
        const player = room.players.get(p.id);

        return {
          id: p.id,
          name: player?.name || 'Player',
          avatar: player?.avatar || '',
          score: p.score,
          detail: `${p.score}% jelly coverage`,
        };
      })
      .sort((a, b) => b.score - a.score);

    const rows = players.map((p, index) => ({
      ...p,
      rank: index + 1,
      points: points[Math.min(index, points.length - 1)] || 0,
    }));

    emit(room, 'spreadjelly:finished');
    state.resolve(rows);
    states.delete(room);
  }


  function tick(room: Room, state: JellyState) {
    if (state.finished) return;
  
    const now = Date.now();
  
    for (const p of state.players.values()) {
      if (now - p.inputAt > 700) {
        p.tiltX *= 0.7;
        p.tiltY *= 0.7;
      }
  
      const oldX = p.x;
      const oldY = p.y;
  
      // More responsive movement with smoother momentum.
      p.vx = (p.vx + p.tiltX * 0.024) * 0.92;
      p.vy = (p.vy + p.tiltY * 0.024) * 0.92;
  
      p.x = Math.max(-0.82, Math.min(0.82, p.x + p.vx));
      p.y = Math.max(-0.82, Math.min(0.82, p.y + p.vy));
  
      // Count the entire path, not just the final position.
      markCoverage(p, oldX, oldY);
    }
  
    emit(room, 'spreadjelly:update', makeSnapshot(room, state));
  
    if (now >= state.endsAt) {
      finish(room, state);
    }
  }
  

  function play(room: Room): Promise<any[]> {
    return new Promise(resolve => {
      const now = Date.now();
      const players = new Map<string, JellyPlayer>();

      let rosterIndex = 0;

      for (const player of room.players.values()) {
        const hue = (18 + rosterIndex * 137.508) % 360;
        rosterIndex++;

        if (!player.online || player.reconnecting) continue;

        const jelly: JellyPlayer = {
          id: player.id,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          tiltX: 0,
          tiltY: 0,
          coverage: Array(GRID_SIZE).fill(false),
          spread: 0,
          inputAt: now,
          score: 0,
          hue,
        };

        markCoverage(jelly);
        players.set(player.id, jelly);
      }

      const state: JellyState = {
        players,
        startedAt: now,
        endsAt: now + ROUND_MS,
        finished: false,
        resolve,
      };

      states.set(room, state);

      const initialSnapshot = makeSnapshot(room, state);

      emit(room, 'spreadjelly:start', {
        ...makeSnapshot(room, state),
        durationMs: ROUND_MS,
      });

      state.timer = setInterval(
        () => tick(room, state),
        TICK_MS
      );
    });
  }

  function getResumeSnapshot(room: Room) {
    const state = states.get(room);
  
    if (!state || state.finished) return null;
  
    return makeSnapshot(room, state);
  }

  function handleInput(room: Room, uid: string, input: any) {
    const state = states.get(room);
    if (!state || state.finished) return;

    const player = state.players.get(uid);
    if (!player || input?.type !== 'spreadjelly:tilt') return;

    const x = Number(input.x);
    const y = Number(input.y);

    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    player.tiltX = Math.max(-1, Math.min(1, x));
    player.tiltY = Math.max(-1, Math.min(1, y));
    player.inputAt = Date.now();
  }

  function handleDisconnect(room: Room, uid: string) {
    const state = states.get(room);
    const player = state?.players.get(uid);

    if (!player) return;

    player.tiltX = 0;
    player.tiltY = 0;
    player.inputAt = Date.now();
  }

  return { play, handleInput, handleDisconnect, getResumeSnapshot };
}
