
import type { Room } from '../gameTypes';

const COLORS = [
  { name: 'Red', hex: '#ef4444' },
  { name: 'Blue', hex: '#3b82f6' },
  { name: 'Green', hex: '#22a447' },
  { name: 'Yellow', hex: '#eab308' },
  { name: 'Orange', hex: '#f97316' },
  { name: 'Purple', hex: '#9333ea' },
  { name: 'Pink', hex: '#ec4899' },
  { name: 'Black', hex: '#171717' },
  { name: 'White', hex: '#ffffff' },
  { name: 'Brown', hex: '#92400e' },
  { name: 'Gray', hex: '#6b7280' },
  { name: 'Cyan', hex: '#06b6d4' },
] as const;

const DURATION_MS = 60_000;

type Question = {
  word: string;
  answer: string;
  choices: string[];
};

type ColorPanicState = {
  startedAt: number;
  endsAt: number;
  scores: Map<string, number>;
  questions: Map<string, Question>;
  answered: Map<string, number>;
  finished: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

function randomIndex(max: number) {
  return Math.floor(Math.random() * max);
}


function makeQuestion(): Question {
    const answerIndex = randomIndex(COLORS.length);
  
    let wordIndex = randomIndex(COLORS.length - 1);
    if (wordIndex >= answerIndex) wordIndex++;
  
    const answer = COLORS[answerIndex].name;
    const word = COLORS[wordIndex].name;
  
    const choices = [word, answer];
  
    if (randomIndex(2) === 1) {
      choices.reverse();
    }
  
    return { word, answer, choices };
  }
  

export function createColorPanicGame({io,sleep,points}: {io: any;sleep: (ms: number) => Promise<unknown>;points: number[];}) {
  function sendQuestion(
    room: Room,
    state: ColorPanicState,
    uid: string
  ) {
    if (state.finished || Date.now() >= state.endsAt) return;

    const question = makeQuestion();
    state.questions.set(uid, question);
    state.answered.set(uid, 0);

    const player = room.players.get(uid);
    if (!player?.sock) return;

    io.to(player.sock).emit('colorpanic:question', {
      word: question.word,
      color: COLORS.find(c => c.name === question.answer)?.hex,
      choices: question.choices,
      score: state.scores.get(uid) || 0,
      remainingMs: Math.max(0, state.endsAt - Date.now())
    });
  }

  async function play(room: Room) {
    const participants = [...room.players.values()]
      .filter(p => p.online && !p.reconnecting && !!p.sock);

    const state: ColorPanicState = {
      startedAt: 0,
      endsAt: 0,
      scores: new Map(),
      questions: new Map(),
      answered: new Map(),
      finished: false
    };

    (room as any).colorPanic = state;

    participants.forEach(p => {
      state.scores.set(p.id, 0);
    });

    // Show a real 3-2-1 countdown, one second per number.
    for (let seconds = 3; seconds >= 1; seconds--) {
        io.to(room.code).emit('colorpanic:countdown', { seconds });
        await sleep(1000);
    }

    state.startedAt = Date.now();
    state.endsAt = state.startedAt + DURATION_MS;

    // Send the official timer before the first question so the
    // client never briefly initializes with an empty end time.
    io.to(room.code).emit('colorpanic:start', {
      durationMs: DURATION_MS,
      endsAt: state.endsAt
    });

    for (const p of participants) {
      sendQuestion(room, state, p.id);
    }

    state.timer = setTimeout(() => {
      state.finished = true;
    }, DURATION_MS);

    await sleep(DURATION_MS);

    state.finished = true;

    if (state.timer) clearTimeout(state.timer);

    const sorted = participants
    .map(p => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: state.scores.get(p.id) || 0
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
        detail: `${player.score} correct answers`
    };
    });

    delete (room as any).colorPanic;

    return rows;
  }

  function handleInput(room: Room, uid: string, event: any) {
    const state = (room as any).colorPanic as
      | ColorPanicState
      | undefined;

    if (
      !state ||
      state.finished ||
      Date.now() >= state.endsAt ||
      event?.type !== 'colorpanic:answer'
    ) return;

    const question = state.questions.get(uid);
    if (!question) return;

    // Prevent duplicate submissions for the same question.
    if (state.answered.get(uid)) return;

    const answer = String(event.answer || '');
    if (!question.choices.includes(answer)) return;

    state.answered.set(uid, 1);

    const correct = answer === question.answer;

    if (correct) {
      state.scores.set(uid, (state.scores.get(uid) || 0) + 1);
    }

    const player = room.players.get(uid);

    if (player?.sock) {
      io.to(player.sock).emit('colorpanic:answer-result', {
        correct,
        score: state.scores.get(uid) || 0
      });
    }

    sendQuestion(room, state, uid);
  }

  function getResumeSnapshot(room: Room, uid: string) {
    const state = (room as any).colorPanic as
      | ColorPanicState
      | undefined;

    if (!state || state.finished) return null;

    const question = state.questions.get(uid);
    if (!question) return null;

    return {
      remainingMs: Math.max(0, state.endsAt - Date.now()),
      word: question.word,
      color: COLORS.find(c => c.name === question.answer)?.hex,
      choices: question.choices,
      score: state.scores.get(uid) || 0
    };
  }

  return { play, handleInput, getResumeSnapshot };
}
