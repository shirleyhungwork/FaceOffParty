import type { Room, StandardRound } from '../gameTypes';
import { createRound, type StandardGameDependencies } from './types';

/** Tap Frenzy: collect taps for ten seconds, with a 40ms anti-autoclick gate. */
export function createTapFrenzyGame({ io, sleep }: StandardGameDependencies) {
  async function play(room: Room): Promise<StandardRound> {
    const round = createRound('tapfrenzy');
    room.round = round;
    const emit = (event: string, data?: any) => io.to(room.code).emit(event, data);
    emit('game:intro', { game: 'tapfrenzy' });
    await sleep(2500);
    for (let n = 3; n > 0; n--) {
      emit('game:countdown', { game: 'tapfrenzy', n });
      await sleep(1000);
    }
    round.open = true;
    emit('tf:start', { ms: 10000 });
    await sleep(10000);
    round.open = false;
    room.round = undefined;
    return round;
  }

  function handleInput(round: StandardRound, uid: string, type: string) {
    if (type !== 'tap' || !round.open) return;
    const now = Date.now();
    if (now - (round.last.get(uid) || 0) < 40) return;
    round.last.set(uid, now);
    round.res.set(uid, (round.res.get(uid) || 0) + 10);
  }

  return { play, handleInput };
}
