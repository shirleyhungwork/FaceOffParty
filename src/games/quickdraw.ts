import type { Room, StandardRound } from '../gameTypes';
import { createRound, type StandardGameDependencies } from './types';

/** Quick Draw: first valid tap after GO wins; early taps are false starts. */
export function createQuickDrawGame({ io, sleep, randomInt }: StandardGameDependencies) {
  async function play(room: Room): Promise<StandardRound> {
    const round = createRound('quickdraw');
    room.round = round;
    round.phase = 'intro';
    round.phaseStartedAt = Date.now();
    round.phaseEndsAt = Date.now() + 2500;
    const emit = (event: string, data?: any) => io.to(room.code).emit(event, data);
    emit('game:intro', { game: 'quickdraw' });
    await sleep(2500);

    for (let n = 3; n > 0; n--) {
      round.phase = 'countdown';
      round.phaseStartedAt = Date.now();
      round.phaseEndsAt = Date.now() + 1000;
      round.countdown = n;

      emit('game:countdown', { game: 'quickdraw', n });
      await sleep(1000);
    }

    const waitMs = 2000 + randomInt(4000);

    round.phase = 'wait';
    round.phaseStartedAt = Date.now();
    round.phaseEndsAt = Date.now() + waitMs;
    delete round.countdown;

    emit('qd:wait');
    await sleep(waitMs);

    round.t0 = Date.now();
    round.open = true;
    round.phase = 'go';
    round.phaseStartedAt = Date.now();
    round.phaseEndsAt = Date.now() + 3000;

    emit('qd:go');
    await sleep(3000);

    round.phase = 'finished';
    round.phaseEndsAt = Date.now();
    round.open = false;
    room.round = undefined;
    return round;
  }

  function handleInput(round: StandardRound, uid: string, type: string) {
    if (type !== 'tap' || round.res.has(uid)) return;
    if (!round.open) {
      round.res.set(uid, 0);
      round.detail.set(uid, 'False start');
      return;
    }
    const elapsed = Date.now() - round.t0;
    round.res.set(uid, Math.max(0, 1000 - elapsed));
    round.detail.set(uid, `${(elapsed / 1000).toFixed(2)}s reaction time`);
  }

  function getResumeSnapshot(room: Room) {
    const round = room.round;
  
    if (!round || round.game !== 'quickdraw') return null;
  
    return {
      game: 'quickdraw',
      phase: round.phase || 'intro',
      countdown: round.countdown ?? null,
      remainingMs: Math.max(0, (round.phaseEndsAt || Date.now()) - Date.now()),
      open: round.open,
    };
  }
  
  return { play, handleInput, getResumeSnapshot };
}
