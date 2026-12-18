import type { Room, Tab7State } from '../gameTypes';

type Tab7Input = { type: string; turnId?: number };
type Tab7Result = {
  id: string;
  name: string;
  avatar: string;
  score: number;
  rank: number;
  points: number;
  number: number | null;
  detail: string;
};

type Tab7IO = {
  to(room: string): { emit(event: string, data?: any): unknown };
};

type Tab7Dependencies = {
  io: Tab7IO;
  sleep: (ms: number) => Promise<unknown>;
  points: number[];
  turnMs?: number;
};

/** Creates the isolated server-side controller for the Tab 7 mini-game. */
export function createTab7Game({ io, sleep, points, turnMs = 5000 }: Tab7Dependencies) {
  function snapshot(room: Room) {
    const state = room.tab7!;
    return {
      number: state.number,
      round: state.round,
      turnId: state.turnId,
      activePlayerId: state.currentPlayerId,
      turnEndsAt: state.turnEndsAt,
      serverNow: Date.now(),
      players: [...room.players.values()].map(player => ({
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        online: player.online,
        active: state.active.includes(player.id),
        eliminated: state.eliminated.includes(player.id),
      })),
    };
  }

  function push(room: Room) {
    if (room.tab7) io.to(room.code).emit('tab7:update', snapshot(room));
  }

  function finish(room: Room) {
    const state = room.tab7;
    if (!state || state.finished) return;

    state.finished = true;
    if (state.timer) clearTimeout(state.timer);

    const winnerId = state.active[0];
    const order = [
      ...(winnerId ? [winnerId] : []),
      ...state.eliminated.slice().reverse(),
    ];

    const rows: Tab7Result[] = order.flatMap((id, index) => {
      const player = room.players.get(id);
      if (!player) return [];
      const info = state.eliminationInfo.get(id);
      return [{
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        score: order.length - index,
        rank: index + 1,
        points: state.missed.has(id)
		  ? 1
		  : points[Math.min(index, points.length - 1)],
        number: info?.number ?? null,
        detail: index === 0
          ? 'Tab 7 champion'
          : `Eliminated in round ${info?.round ?? '?'} · ${info?.reason ?? 'foul'}`,
      }];
    });

    const resolve = state.resolve;
    room.tab7 = undefined;
    resolve(rows);
  }

  function eliminate(room: Room, playerId: string, reason: string) {
    const state = room.tab7;
    if (!state || state.finished || state.paused || !state.active.includes(playerId)) return;

    if (state.timer) clearTimeout(state.timer);

    const failedNumber = state.number;
    const eliminatedRound = state.round;
    const player = room.players.get(playerId);

    state.paused = true;
    state.eliminated.push(playerId);
    state.eliminationInfo.set(playerId, {
      round: eliminatedRound,
      reason,
      number: failedNumber,
    });
    state.active = state.active.filter(id => id !== playerId);

    // Every elimination begins a new counting round.
    state.number = 1;
    state.round++;
    state.turnId++;
    state.currentPlayerId = '';
    state.turnEndsAt = 0;

    io.to(room.code).emit('tab7:event', {
      type: 'foul',
      playerId,
      name: player?.name || 'Player',
      reason,
      number: failedNumber,
      round: eliminatedRound,
    });

    push(room);

    if (state.active.length <= 1) {
      setTimeout(() => finish(room), 1300);
      return;
    }

    // Give everyone a moment to see the elimination.
    setTimeout(() => {
      if (room.tab7 !== state || state.finished) return;
      state.paused = false;
      state.currentPlayerId = state.active[0];
      startTurn(room);
    }, 1300);
  }

  function startTurn(room: Room) {
    const state = room.tab7;
    if (!state || state.finished || state.paused) return;

    if (state.active.length <= 1) {
      finish(room);
      return;
    }

    if (!state.currentPlayerId || !state.active.includes(state.currentPlayerId)) {
      state.currentPlayerId = state.active[0];
    }

    if (state.timer) clearTimeout(state.timer);

    state.turnId++;
    const thisTurn = state.turnId;
    const thisPlayer = state.currentPlayerId;
    state.turnEndsAt = Date.now() + turnMs;

    state.timer = setTimeout(() => {
      if (
        room.tab7 === state &&
        !state.finished &&
        !state.paused &&
        state.turnId === thisTurn &&
        state.currentPlayerId === thisPlayer
      ) {
        eliminate(room, thisPlayer, 'time ran out');
      }
    }, turnMs);

    push(room);
  }
  
  function handleDisconnect(room: Room, playerId: string) {
	  const state = room.tab7;

	  if (!state || state.finished) return;

	  // Record the missed game even if the player was already eliminated.
	  state.missed.add(playerId);

	  // A disconnected active player is safely eliminated.
	  // This advances the game without waiting for their turn timeout.
	  if (state.active.includes(playerId)) {
		eliminate(room, playerId, 'disconnected');
		return;
	  }

	  push(room);
	}
	
  
	function handleDisconnect(room: Room, playerId: string) {
	  const state = room.tab7;

	  if (!state || state.finished) return;

	  state.missed.add(playerId);

	  const index = state.active.indexOf(playerId);

	  // Already eliminated or not participating.
	  if (index === -1) {
		push(room);
		return;
	  }

	  const wasCurrentPlayer = state.currentPlayerId === playerId;

	  if (wasCurrentPlayer && state.timer) {
		clearTimeout(state.timer);
		state.timer = undefined;
	  }

	  state.active = state.active.filter(id => id !== playerId);

	  if (!state.eliminated.includes(playerId)) {
		state.eliminated.push(playerId);
	  }

	  const player = room.players.get(playerId);

	  state.eliminationInfo.set(playerId, {
		round: state.round,
		reason: 'disconnected',
		number: state.number,
	  });

	  io.to(room.code).emit('tab7:event', {
		type: 'foul',
		playerId,
		name: player?.name || 'Player',
		reason: 'disconnected',
		number: state.number,
		round: state.round,
	  });

	  push(room);

	  if (state.active.length <= 1) {
		finish(room);
		return;
	  }

	  // Only advance the turn if the disconnected player
	  // was the one currently expected to act.
	  if (wasCurrentPlayer) {
		state.turnId++;

		// Select the next remaining player immediately.
		state.currentPlayerId =
		  state.active[Math.min(index, state.active.length - 1)];

		startTurn(room);
	  }
	}


  function handleInput(room: Room, uid: string, input: Tab7Input) {
    const state = room.tab7;
    if (!state || state.finished || state.paused) return;

    // Ignore duplicate or delayed messages from previous turns.
    if (Number(input?.turnId) !== state.turnId) return;
    if (!state.active.includes(uid)) return;

    // An active player acting out of turn is eliminated.
    if (uid !== state.currentPlayerId) {
      eliminate(room, uid, 'out of turn');
      return;
    }

    const mustClap = state.number % 7 === 0 || String(state.number).includes('7');
    const correct = mustClap
      ? input.type === 'tab7:clap'
      : input.type === 'tab7:call';

    if (!correct) {
      eliminate(room, uid, 'wrong button');
      return;
    }

    const calledNumber = state.number;
    const player = room.players.get(uid);
    io.to(room.code).emit('tab7:event', {
      type: 'correct',
      playerId: uid,
      name: player?.name || 'Player',
      number: calledNumber,
      action: mustClap ? 'clap' : 'call',
    });

    if (state.timer) clearTimeout(state.timer);
    state.number++;
    const currentIndex = state.active.indexOf(uid);
    state.currentPlayerId = state.active[(currentIndex + 1) % state.active.length];
    startTurn(room);
  }

  async function play(room: Room): Promise<Tab7Result[]> {
    io.to(room.code).emit('game:intro', { game: 'tab7' });
    await sleep(2500);

    for (let n = 3; n > 0; n--) {
      io.to(room.code).emit('game:countdown', { game: 'tab7', n });
      await sleep(1000);
    }

    const participants = [...room.players.values()].map(player => player.id);
    return new Promise<Tab7Result[]>(resolve => {
      const state: Tab7State = {
        active: participants,
        eliminated: [],
        eliminationInfo: new Map(),
		missed: new Set(),
        number: 1,
        round: 1,
        turnId: 0,
        currentPlayerId: participants[0] || '',
        turnEndsAt: 0,
        paused: false,
        finished: false,
        resolve,
		missed: new Set(),
      };
      room.tab7 = state;
      startTurn(room);
    });
  }

  return { play, handleInput, handleDisconnect };
}
