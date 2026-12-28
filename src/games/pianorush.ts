
import type { Room } from '../gameTypes';

const DURATION_MS = 60_000;
const COUNTDOWN_SECONDS = 3;
const LANE_COUNT = 4;
const NOTE_DURATION_MS = 1800;

type PianoNote = {
  lane: number;
  noteId: number;
};

type PianoPlayerState = {
  score: number;
  notes: PianoNote[];
  nextNoteId: number;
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

    io.to(player.sock).emit('pianorush:note', {
      notes: playerState.notes,
      lane: playerState.notes[0]?.lane,
      noteId: playerState.notes[0]?.noteId,
      score: playerState.score,
      remainingMs: Math.max(0, state.endsAt - Date.now()),
      noteDurationMs: NOTE_DURATION_MS,
    });
  }

  function createNote(playerState: PianoPlayerState): PianoNote {
    return {
      lane: randomInt(LANE_COUNT),
      noteId: playerState.nextNoteId++,
    };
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
      const playerState: PianoPlayerState = {
        score: 0,
        notes: [],
        nextNoteId: 1,
      };

      // Put five notes on the board before gameplay starts.
      for (let i = 0; i < 5; i++) {
        playerState.notes.push(createNote(playerState));
      }

      state.players.set(player.id, playerState);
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
    const currentNote = playerState.notes[0];

    if (
      !Number.isInteger(lane) ||
      lane < 0 ||
      lane >= LANE_COUNT ||
      !currentNote
    ) {
      return;
    }

    // Ignore stale or duplicate tile presses.
    if (Number(event.noteId) !== currentNote.noteId) return;

    if (lane !== currentNote.lane) {
      // Wrong key: keep the front tile and the entire queue unchanged.
      io.to(player.sock).emit('pianorush:miss', {
        lane,
        correctLane: currentNote.lane,
        noteId: currentNote.noteId,
        score: playerState.score,
      });

      return;
    }

    // Correct key: remove only the front tile.
    playerState.score += 1;
    playerState.notes.shift();

    // Refill the back of the queue immediately.
    playerState.notes.push(createNote(playerState));

    io.to(player.sock).emit('pianorush:hit', {
      lane,
      noteId: currentNote.noteId,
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
      notes: playerState.notes,
      lane: playerState.notes[0]?.lane,
      noteId: playerState.notes[0]?.noteId,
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
