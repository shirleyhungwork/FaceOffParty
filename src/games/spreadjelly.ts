
import type { Room } from '../gameTypes';

type JellyPlayer = {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tiltX: number;
  tiltY: number;
  spread: number;
  evenness: number;
  inputAt: number;
  score: number;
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

const ROUND_MS = 30_000;
const TICK_MS = 100;
const MAX_TILT = 1;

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
      })),
    };
  }

  function calculateScore(p: JellyPlayer) {
    // Spread is earned by moving the jelly over new pan areas.
    // Evenness rewards movement in both directions.
    const coverage = Math.min(100, p.spread * 100);
    const evenness = Math.min(100, p.evenness * 100);

    return Math.round(coverage * 0.75 + evenness * 0.25);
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
          detail: `${Math.round(p.spread * 100)}% jelly coverage`,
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
      const elapsed = Math.min(1, (now - p.inputAt) / 1000);

      // Prevent stale input from continuing to tilt the pan.
      if (now - p.inputAt > 700) {
        p.tiltX *= 0.7;
        p.tiltY *= 0.7;
      }

      const oldX = p.x;
      const oldY = p.y;

      p.vx = (p.vx + p.tiltX * 0.018) * 0.94;
      p.vy = (p.vy + p.tiltY * 0.018) * 0.94;

      p.x = Math.max(-0.88, Math.min(0.88, p.x + p.vx));
      p.y = Math.max(-0.88, Math.min(0.88, p.y + p.vy));

      const movement = Math.hypot(p.x - oldX, p.y - oldY);

      // Spread grows with movement, with diminishing returns.
      p.spread = Math.min(1, p.spread + movement * 0.12);

      // Reward movement across both axes instead of circling one spot.
      p.evenness = Math.min(
        1,
        p.evenness + (Math.abs(p.x) + Math.abs(p.y)) * 0.0008
      );

      p.score = calculateScore(p);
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

      for (const p of room.players.values()) {
        if (!p.online || p.reconnecting) continue;

        players.set(p.id, {
          id: p.id,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          tiltX: 0,
          tiltY: 0,
          spread: 0.08,
          evenness: 0,
          inputAt: now,
          score: 0,
        });
      }

      const state: JellyState = {
        players,
        startedAt: now,
        endsAt: now + ROUND_MS,
        finished: false,
        resolve,
      };

      states.set(room, state);

      emit(room, 'spreadjelly:start', {
        durationMs: ROUND_MS,
        players: [...players.values()].map(p => ({
          id: p.id,
          name: room.players.get(p.id)?.name || 'Player',
        })),
      });

      state.timer = setInterval(
        () => tick(room, state),
        TICK_MS
      );
    });
  }

  function handleInput(room: Room, uid: string, input: any) {
    const state = states.get(room);
    if (!state || state.finished) return;

    const player = state.players.get(uid);
    if (!player) return;

    if (input?.type !== 'spreadjelly:tilt') return;

    const x = Number(input.x);
    const y = Number(input.y);

    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    player.tiltX = Math.max(-MAX_TILT, Math.min(MAX_TILT, x));
    player.tiltY = Math.max(-MAX_TILT, Math.min(MAX_TILT, y));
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

  return { play, handleInput, handleDisconnect };
}
