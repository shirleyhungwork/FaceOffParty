
import type { Room } from '../gameTypes';

type Foot = 'left' | 'right';

type Runner = {
  progress: number;
  lastFoot: Foot | null;
  caught: number;
  finishedAt: number | null;
  finishOrder: number | null;
  lastStepAt: number;
  missed: boolean;
};

type RLRState = {
  phase: 'green' | 'yellow' | 'red';
  startedAt: number;
  endsAt: number;
  runners: Map<string, Runner>;
  nextFinishOrder: number;
  resolve: (rows: any[]) => void;
  finished: boolean;
  phaseTimer?: ReturnType<typeof setTimeout>;
  tickTimer?: ReturnType<typeof setInterval>;
};

type IO = {
  to(room: string): {
    emit(event: string, data?: any): unknown;
  };
};

export function createRedLightRunGame({
  io,
  sleep,
  randomInt,
  points,
}: {
  io: IO;
  sleep: (ms: number) => Promise<unknown>;
  randomInt: (max: number) => number;
  points: number[];
}) {
  const states = new WeakMap<Room, RLRState>();

  function emit(room: Room, event: string, data?: any) {
    io.to(room.code).emit(event, data);
  }

  function clearTimers(s: RLRState) {
    if (s.phaseTimer) clearTimeout(s.phaseTimer);
    if (s.tickTimer) clearInterval(s.tickTimer);
    s.phaseTimer = undefined;
    s.tickTimer = undefined;
  }

  function snapshot(room: Room, s: RLRState) {
    return {
      phase: s.phase,
      startedAt: s.startedAt,
      endsAt: s.endsAt,
      serverNow: Date.now(),
      players: [...s.runners.entries()].map(([id, runner]) => {
        const p = room.players.get(id);

        return {
          id,
          name: p?.name || 'Player',
          avatar: p?.avatar || '👤',
          online: !!p?.online,
          progress: runner.progress,
          lastFoot: runner.lastFoot,
          caught: runner.caught,
          finished: runner.finishedAt !== null,
          finishOrder: runner.finishOrder,
          missed: runner.missed,
        };
      }),
    };
  }

  function push(room: Room, s: RLRState) {
    if (!s.finished) {
      emit(room, 'redlightrun:update', snapshot(room, s));
    }
  }

  function allRemainingFinished(s: RLRState) {
    const remaining = [...s.runners.values()].filter(r => !r.missed);
    return remaining.every(r => r.finishedAt !== null);
  }

  function finish(room: Room, s: RLRState) {
    if (s.finished) return;

    s.finished = true;
    clearTimers(s);

    const ordered = [...s.runners.entries()].sort((a, b) => {
      const ra = a[1];
      const rb = b[1];

      if (ra.missed !== rb.missed) {
        return ra.missed ? 1 : -1;
      }

      if (ra.finishedAt !== null && rb.finishedAt !== null) {
        return ra.finishedAt - rb.finishedAt;
      }

      if (ra.finishedAt !== null) return -1;
      if (rb.finishedAt !== null) return 1;

      if (ra.progress !== rb.progress) {
        return rb.progress - ra.progress;
      }

      return ra.lastStepAt - rb.lastStepAt;
    });

    const rows = ordered.map(([id, runner], index) => {
      const p = room.players.get(id);
      const rank = index + 1;

      let detail = '';

      if (runner.missed) {
        detail = 'Disconnected · minimum points';
      } else if (runner.finishedAt !== null) {
        detail = runner.finishOrder === 1
          ? 'Touched the catcher first!'
          : `Reached the catcher · ${runner.finishOrder}${runner.finishOrder === 2 ? 'nd' : runner.finishOrder === 3 ? 'rd' : 'th'} finisher`;
      } else {
        detail = `Reached ${Math.round(runner.progress)}% · caught ${runner.caught} times`;
      }

      return {
        id,
        name: p?.name || 'Player',
        avatar: p?.avatar || '👤',
        score: runner.finishedAt !== null
          ? 1000 - index
          : runner.progress,
        rank,
        points: runner.missed
          ? 1
          : points[Math.min(index, points.length - 1)] || 1,
        detail,
      };
    });

    s.resolve(rows);
    states.delete(room);
  }

  function schedulePhase(room: Room, s: RLRState) {
    if (s.finished) return;
  
    let delay: number;
  
    if (s.phase === 'green') {
      const elapsed = Date.now() - s.startedAt;
  
      if (elapsed < 30_000) {
        delay = 3000 + randomInt(2000);
      } else {
        const shortInterval = randomInt(10) < 8;
        delay = shortInterval
          ? 1000 + randomInt(2000)
          : 3000 + randomInt(2000);
      }
    } else if (s.phase === 'yellow') {
      // Brief warning before the catcher turns around.
      delay = 1000 + randomInt(1000);
    } else {
      // Red light duration.
      delay = 1200 + randomInt(1200);
    }
  
    s.phaseTimer = setTimeout(() => {
      if (states.get(room) !== s || s.finished) return;
  
      if (s.phase === 'green') {
        s.phase = 'yellow';
      } else if (s.phase === 'yellow') {
        s.phase = 'red';
      } else {
        s.phase = 'green';
      }
  
      push(room, s);
      schedulePhase(room, s);
    }, delay);
  }

  function getResumeSnapshot(room: Room) {
    const s = states.get(room);
    if (!s || s.finished) return null;
    return snapshot(room, s);
  }

  function handleInput(room: Room, uid: string, input: any) {
    const s = states.get(room);

    if (
      !s ||
      s.finished ||
      input?.type !== 'redlightrun:step'
    ) {
      return;
    }

    const runner = s.runners.get(uid);
    const p = room.players.get(uid);

    if (!runner || !p?.online || runner.missed) return;
    if (runner.finishedAt !== null) return;

    const reject = (message: string) => {
      if (p.sock) {
        io.to(p.sock).emit('redlightrun:error', { message });
      }
    };

    const foot = input.foot as Foot;

    if (foot !== 'left' && foot !== 'right') {
      reject('Invalid foot movement.');
      return;
    }

    // The server decides the light state. A late client input
    // is still caught if the catcher has already turned around.
    if (s.phase === 'red') {
      runner.progress = 0;
      runner.lastFoot = null;
      runner.caught++;
      runner.lastStepAt = Date.now();

      emit(room, 'redlightrun:caught', {
        playerId: uid,
        name: p.name,
      });

      push(room, s);
      return;
    }

    // Alternate feet to move forward.
    if (runner.lastFoot === foot) {
      reject('Alternate your left and right feet!');
      return;
    }

    runner.lastFoot = foot;
    runner.lastStepAt = Date.now();
    // 8.5% per alternating footstep: approximately 12 steps to finish.
    runner.progress = Math.min(100, runner.progress + 1);

    if (runner.progress >= 100) {
      runner.finishedAt = Date.now();
      runner.finishOrder = s.runners.size
        ? [...s.runners.values()].filter(
            r => r.finishedAt !== null
          ).length
        : 1;
    }

    push(room, s);

    if (allRemainingFinished(s)) {
      finish(room, s);
    }
  }

  function handleDisconnect(room: Room, uid: string) {
    const s = states.get(room);
    if (!s || s.finished) return;

    const runner = s.runners.get(uid);
    if (!runner) return;

    // This is called only after the existing 90-second
    // reconnection grace period has expired.
    runner.missed = true;

    push(room, s);

    if (allRemainingFinished(s)) {
      finish(room, s);
    }
  }

  async function play(room: Room): Promise<any[]> {
    for (let n = 3; n > 0; n--) {
      emit(room, 'game:countdown', {
        game: 'redlightrun',
        n,
      });
      await sleep(1000);
    }

    const now = Date.now();

    const runners = new Map<string, Runner>();

    for (const p of room.players.values()) {
      runners.set(p.id, {
        progress: 0,
        lastFoot: null,
        caught: 0,
        finishedAt: null,
        finishOrder: null,
        lastStepAt: now,
        missed: !p.online,
      });
    }

    const s: RLRState = {
      phase: 'green',
      startedAt: now,
      endsAt: now + 120_000,
      runners,
      nextFinishOrder: 1,
      resolve: () => {},
      finished: false,
    };

    states.set(room, s);

    return new Promise(resolve => {
      s.resolve = resolve;

      emit(room, 'redlightrun:start', snapshot(room, s));

      // Randomly alternate green and red light periods.
      schedulePhase(room, s);

      // The two-minute limit is controlled by the server.
      s.tickTimer = setInterval(() => {
        if (states.get(room) !== s || s.finished) return;

        if (Date.now() >= s.endsAt) {
          finish(room, s);
        }
      }, 250);
    });
  }

  return {
    play,
    handleInput,
    handleDisconnect,
    getResumeSnapshot,
  };
}
