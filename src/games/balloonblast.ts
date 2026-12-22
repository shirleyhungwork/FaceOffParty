
import type { Room } from '../gameTypes';

type IO = {
  to(room: string): {
    emit(event: string, data?: any): unknown;
  };
};

type BBState = {
  activeIds: string[];
  eliminatedIds: string[];
  missed: Set<string>;
  minRange: number;
  maxRange: number;
  secretNumber: number;
  currentIndex: number;
  lastGuess: number | null;
  lastGuessResult: 'too-low' | 'too-high' | 'eliminated' | null;
  resolve: (rows: any[]) => void;
  finished: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

export function createBalloonBlastGame({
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
  const states = new WeakMap<Room, BBState>();

  const player = (room: Room, id: string) => room.players.get(id);

  function emit(room: Room, event: string, data?: any) {
    io.to(room.code).emit(event, data);
  }

  function currentId(s: BBState) {
    return s.activeIds[s.currentIndex] || '';
  }

  function snapshot(room: Room, s: BBState) {
    return {
      minRange: s.minRange,
      maxRange: s.maxRange,
      activePlayerId: currentId(s),
      activePlayerIds: [...s.activeIds],
      eliminatedPlayers: [...s.eliminatedIds],
      lastGuess: s.lastGuess,
      lastGuessResult: s.lastGuessResult,
      players: [...room.players.values()].map(p => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        online: p.online,
      })),
    };
  }

  function getResumeSnapshot(room: Room) {
    const s = states.get(room);
  
    if (!s || s.finished) return null;
  
    return snapshot(room, s);
  }

  function push(room: Room) {
    const s = states.get(room);
    if (!s) return;
    emit(room, 'balloonblast:update', snapshot(room, s));
  }

  function clearTimer(s: BBState) {
    if (s.timer) clearTimeout(s.timer);
    s.timer = undefined;
  }

  function makeRows(
    room: Room,
    championId: string | null,
    s: BBState
  ) {
    const ranking = championId
      ? [championId, ...s.eliminatedIds.slice().reverse()]
      : s.eliminatedIds.slice().reverse();

    // Add anyone who disconnected before being eliminated.
    for (const id of room.players.keys()) {
      if (!ranking.includes(id)) ranking.push(id);
    }

    return ranking.map((id, index) => {
      const p = player(room, id)!;
      const missed = s.missed.has(id);

      return {
        id,
        name: p.name,
        avatar: p.avatar,
        score: ranking.length - index,
        rank: index + 1,
        points: missed
          ? 1
          : points[Math.min(index, points.length - 1)] || 0,
        detail: missed
          ? 'Disconnected · minimum points'
          : id === championId
            ? 'Balloon Blast champion!'
            : `Eliminated · ${index + 1}${index === 0 ? 'st' : index === 1 ? 'nd' : index === 2 ? 'rd' : 'th'} place`,
      };
    });
  }

  function finish(room: Room, championId: string | null) {
    const s = states.get(room);
    if (!s || s.finished) return;

    s.finished = true;
    clearTimer(s);

    const rows = makeRows(room, championId, s);

    emit(room, 'balloonblast:finished', {
      championId,
    });

    s.resolve(rows);
    states.delete(room);
  }

  function advance(room: Room, s: BBState) {
    if (s.finished) return;

    if (s.activeIds.length <= 1) {
      finish(room, s.activeIds[0] || null);
      return;
    }

    // Skip anyone who has disconnected.
    let checked = 0;

    while (
      checked < s.activeIds.length &&
      !player(room, currentId(s))?.online
    ) {
      s.missed.add(currentId(s));
      s.activeIds.splice(s.currentIndex, 1);
      if (s.activeIds.length) {
        s.currentIndex %= s.activeIds.length;
      }
      checked++;
    }

    if (s.activeIds.length <= 1) {
      finish(room, s.activeIds[0] || null);
      return;
    }

    s.currentIndex %= s.activeIds.length;
    push(room);
  }

  function handleInput(room: Room, uid: string, input: any) {
    const s = states.get(room);

    if (!s || s.finished || input?.type !== 'balloonblast:guess') {
      return;
    }

    const reject = (message: string) => {
      const p = player(room, uid);
      if (p?.sock) {
        io.to(p.sock).emit('balloonblast:error', { message });
      }
    };

    if (uid !== currentId(s)) {
      reject('It is not your turn yet.');
      return;
    }

    if (!player(room, uid)?.online) return;

    const guess = Number(input.guess);

    if (
      !Number.isInteger(guess) ||
      guess < s.minRange ||
      guess > s.maxRange
    ) {
      reject(`Enter a whole number from ${s.minRange} to ${s.maxRange}.`);
      return;
    }

    s.lastGuess = guess;

    if (guess === s.secretNumber) {
      s.lastGuessResult = 'eliminated';

      // Remove the player immediately, but leave time for the pop animation.
      s.eliminatedIds.push(uid);
      s.activeIds.splice(s.currentIndex, 1);

      emit(room, 'balloonblast:pop', {
        playerId: uid,
        guess,
      });

      s.timer = setTimeout(() => {
        if (states.get(room) !== s || s.finished) return;

        if (s.activeIds.length <= 1) {
          finish(room, s.activeIds[0] || null);
          return;
        }

        // New secret and a fresh range for the remaining players.
        s.secretNumber = randomInt(100) + 1;
        s.minRange = 1;
        s.maxRange = 100;
        s.lastGuess = null;
        s.lastGuessResult = null;

        advance(room, s);
      }, 900);

      return;
    }

    if (guess < s.secretNumber) {
      s.minRange = guess + 1;
      s.lastGuessResult = 'too-low';
    } else {
      s.maxRange = guess - 1;
      s.lastGuessResult = 'too-high';
    }

    emit(room, 'balloonblast:guess-result', {
      playerId: uid,
      guess,
      result: s.lastGuessResult,
      minRange: s.minRange,
      maxRange: s.maxRange,
    });

    s.currentIndex = (s.currentIndex + 1) % s.activeIds.length;
    advance(room, s);
  }

  function handleDisconnect(room: Room, uid: string) {
    const s = states.get(room);
    if (!s || s.finished) return;

    // A player already eliminated keeps their elimination placement.
    if (s.eliminatedIds.includes(uid)) return;

    const index = s.activeIds.indexOf(uid);
    if (index < 0) return;

    s.missed.add(uid);
    s.activeIds.splice(index, 1);

    if (index < s.currentIndex) {
      s.currentIndex--;
    }

    if (s.activeIds.length <= 1) {
      finish(room, s.activeIds[0] || null);
      return;
    }

    s.currentIndex %= s.activeIds.length;
    advance(room, s);
  }

  async function play(room: Room): Promise<any[]> {
    emit(room, 'game:intro', { game: 'balloonblast' });
    await sleep(2500);

    for (let n = 3; n > 0; n--) {
      emit(room, 'game:countdown', {
        game: 'balloonblast',
        n,
      });
      await sleep(1000);
    }

    const activeIds = [...room.players.values()]
      .filter(p => p.online)
      .map(p => p.id);

    const missed = new Set(
      [...room.players.values()]
        .filter(p => !p.online)
        .map(p => p.id)
    );

    const s: BBState = {
      activeIds,
      eliminatedIds: [],
      missed,
      minRange: 1,
      maxRange: 100,
      secretNumber: randomInt(100) + 1,
      currentIndex: 0,
      lastGuess: null,
      lastGuessResult: null,
      resolve: () => {},
      finished: false,
    };

    states.set(room, s);

    return new Promise(resolve => {
      s.resolve = resolve;

      emit(room, 'balloonblast:start', snapshot(room, s));

      // If only one player remains connected, they win automatically.
      if (s.activeIds.length <= 1) {
        finish(room, s.activeIds[0] || null);
      }
    });
  }

  return {
    play,
    handleInput,
    handleDisconnect,
    getResumeSnapshot,
  };
}
