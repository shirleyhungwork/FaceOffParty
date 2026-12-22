import type { Room, StandardRound } from '../gameTypes';
import { createRound, type StandardGameDependencies } from './types';

/** Perfect Five: hold for five seconds; score is based on distance from target. */
export function createPerfectFiveGame({ io, sleep }: StandardGameDependencies) {
  async function play(room: Room): Promise<StandardRound> {
    const round = createRound('perfectfive');
    room.round = round;
    round.phase = 'intro';
    round.phaseStartedAt = Date.now();
    round.phaseEndsAt = Date.now() + 2500;
    const emit = (event: string, data?: any) => io.to(room.code).emit(event, data);
    emit('game:intro', { game: 'perfectfive' });
    await sleep(2500);

    for (let n = 3; n > 0; n--) {
      round.phase = 'countdown';
      round.phaseStartedAt = Date.now();
      round.phaseEndsAt = Date.now() + 1000;
      round.countdown = n;

      emit('game:countdown', { game: 'perfectfive', n });
      await sleep(1000);
    }

    round.open = true;
    round.phase = 'playing';
    round.phaseStartedAt = Date.now();
    round.durationMs = 12000;
    round.targetMs = 5000;
    round.phaseEndsAt = Date.now() + 12000;
    delete round.countdown;

    emit('pf:start', { ms: 12000, target: 5000 });
    await sleep(12000);

    round.open = false;
    round.phase = 'finished';
    round.phaseEndsAt = Date.now();
    round.open = false;
    room.round = undefined;
    return round;
  }

  function handleInput(round: StandardRound, uid: string, type: string) {
    if (!round.open || round.res.has(uid)) return;
    const now = Date.now();
    if (type === 'down' && !round.down.has(uid)) {
      round.down.set(uid, now);
      return;
    }
    if (type === 'up' && round.down.has(uid)) {
      const duration = now - round.down.get(uid)!;
      const difference = Math.abs(duration - 5000);
      round.res.set(uid, Math.max(0, Math.round(1000 - difference / 2)));
      round.detail.set(uid, difference === 0
        ? 'Perfect! Exactly 5.00s'
        : `${(difference / 1000).toFixed(2)}s ${duration < 5000 ? 'too early' : 'too late'}`);
    }
  }

  function getResumeSnapshot(room: Room) {
    const round = room.round;
  
    if (!round || round.game !== 'perfectfive') return null;
  
    return {
      game: 'perfectfive',
      phase: round.phase || 'intro',
      countdown: round.countdown ?? null,
      remainingMs: Math.max(0, (round.phaseEndsAt || Date.now()) - Date.now()),
      targetMs: round.targetMs ?? 5000,
      scores: Object.fromEntries(round.res),
    };
  }
  
  return { play, handleInput, getResumeSnapshot };
}
