
import type { Room } from '../gameTypes';

const DURATION_MS = 60_000;
const COUNTDOWN_SECONDS = 3;
const LANE_COUNT = 4;
const NOTE_DURATION_MS = 1800;

type PianoPlayerState = {
  score: number;
  currentLane: number;
  noteId: number;
};

type PianoRushState = {
  startedAt: number;
  endsAt: number;
  players: Map<string, PianoPlayerState>;
  finished: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

type PianoRushDependencies = {
  io: {
    to(room: string): {
      emit(event: string, data?: any): unknown;
    };
  };
  sleep: (ms: number) => Promise<unknown>;
  points: number[];
  randomInt: (max: number) => number;
};

export function createPianoRushGame({
  io,
  sleep,
  points,
  randomInt,
}: PianoRushDependencies) {
  function getPlayerState(
    state: PianoRushState,
    playerId: string
  ) {
    return state.players.get(playerId);
  }

  function sendNote(
    room: Room,
    state: PianoRushState,
    playerId: string
  ) {
    if (state.finished || Date.now() >= state.endsAt) return;

    const playerState = getPlayerState(state, playerId);
    const player = room.players.get(playerId);

    if (!playerState || !player?.sock) return;

    // The current tile remains active until the correct lane is pressed.
    io.to(player.sock).emit('pianorush:note', {
      lane: playerState.currentLane,
      noteId: playerState.noteId,
      score: playerState.score,
      remainingMs: Math.max(0, state.endsAt - Date.now()),
      noteDurationMs: NOTE_DURATION_MS,
    });
  }

  async function play(room: Room) {
    const participants = [...room.players.values()].filter(
      player => player.online && !player.reconnecting && !!player.sock
    );

    const state: PianoRushState = {
      startedAt: 0,
      endsAt: 0,
      players: new Map(),
      finished: false,
    };

    (room as any).pianoRush = state;

    for (const player of participants) {
      state.players.set(player.id, {
        score: 0,
        currentLane: randomInt(LANE_COUNT),
        noteId: 1,
      });
    }

    // Three-second countdown.
    for (let seconds = COUNTDOWN_SECONDS; seconds >= 1; seconds--) {
      if (participants.length === 0) break;

      io.to(room.code).emit('pianorush:countdown', { seconds });
      await sleep(1000);
    }

    state.startedAt = Date.now();
    state.endsAt = state.startedAt + DURATION_MS;

    // Start the timer before sending the first tile.
    io.to(room.code).emit('pianorush:start', {
      durationMs: DURATION_MS,
      endsAt: state.endsAt,
    });

    for (const player of participants) {
      sendNote(room, state, player.id);
    }

    state.timer = setTimeout(() => {
      state.finished = true;
    }, DURATION_MS);

    await sleep(DURATION_MS);

    state.finished = true;

    if (state.timer) clearTimeout(state.timer);

    const sorted = participants
      .map(player => ({
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        score: state.players.get(player.id)?.score || 0,
      }))
      .sort((a, b) => b.score - a.score);

    let previousScore: number | null = null;
    let previousRank = 0;

    const rows = sorted.map((player, index) => {
      const rank =
        previousScore !== null && player.score === previousScore
          ? previousRank
          : index + 1;

      previousScore = player.score;
      previousRank = rank;

      return {
        ...player,
        rank,
        points: points[Math.min(rank - 1, points.length - 1)] || 1,
        detail: `${player.score} notes played correctly`,
      };
    });

    delete (room as any).pianoRush;

    return rows;
  }

  function handleInput(room: Room, playerId: string, event: any) {
    const state = (room as any).pianoRush as
      | PianoRushState
      | undefined;

    if (
      !state ||
      state.finished ||
      Date.now() >= state.endsAt ||
      event?.type !== 'pianorush:tap'
    ) {
      return;
    }

    const playerState = state.players.get(playerId);
    const player = room.players.get(playerId);

    if (!playerState || !player?.sock) return;

    const lane = Number(event.lane);

    if (
      !Number.isInteger(lane) ||
      lane < 0 ||
      lane >= LANE_COUNT
    ) {
      return;
    }

    // Ignore stale or duplicate taps.
    if (
      event.noteId !== undefined &&
      Number(event.noteId) !== playerState.noteId
    ) {
      return;
    }

    if (lane !== playerState.currentLane) {
      // Wrong key: keep the same tile active.
      io.to(player.sock).emit('pianorush:miss', {
        lane,
        correctLane: playerState.currentLane,
        noteId: playerState.noteId,
        score: playerState.score,
      });

      return;
    }

    // Correct key: score a point and advance to the next tile.
    playerState.score += 1;
    playerState.noteId += 1;

    playerState.currentLane = randomInt(LANE_COUNT);

    io.to(player.sock).emit('pianorush:hit', {
      lane,
      noteId: playerState.noteId - 1,
      score: playerState.score,
    });

    sendNote(room, state, playerId);
  }

  function getResumeSnapshot(room: Room, playerId: string) {
    const state = (room as any).pianoRush as
      | PianoRushState
      | undefined;

    if (!state || state.finished) return null;

    const playerState = state.players.get(playerId);

    if (!playerState) return null;

    return {
      lane: playerState.currentLane,
      noteId: playerState.noteId,
      score: playerState.score,
      remainingMs: Math.max(0, state.endsAt - Date.now()),
      noteDurationMs: NOTE_DURATION_MS,
    };
  }

  return {
    play,
    handleInput,
    getResumeSnapshot,
  };
}
