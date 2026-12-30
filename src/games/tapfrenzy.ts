import type { Room, StandardRound } from '../gameTypes';
import { createRound, type StandardGameDependencies } from './types';

/** Tap Frenzy: collect taps for ten seconds, with a 40ms anti-autoclick gate. */
export function createTapFrenzyGame({ io, sleep }: StandardGameDependencies) {
  async function play(room: Room): Promise<StandardRound> {
    const round = createRound('tapfrenzy');
    room.round = round;
    round.phase = 'intro';
    round.phaseStartedAt = Date.now();
    round.phaseEndsAt = Date.now() + 2500;
    const emit = (event: string, data?: any) => io.to(room.code).emit(event, data);

    for (let n = 3; n > 0; n--) {
      round.phase = 'countdown';
      round.phaseStartedAt = Date.now();
      round.phaseEndsAt = Date.now() + 1000;
      round.countdown = n;

      emit('game:countdown', { game: 'tapfrenzy', n });
      await sleep(1000);
    }

    round.open = true;
    round.phase = 'playing';
    round.phaseStartedAt = Date.now();
    round.durationMs = 10000;
    round.phaseEndsAt = Date.now() + 10000;
    delete round.countdown;

    emit('tf:start', { ms: 10000 });
    await sleep(10000);

    round.open = false;
    round.phase = 'finished';
    round.phaseEndsAt = Date.now();
    round.open = false;
    room.round = undefined;
    return round;
  }

  function handleInput(
    round: StandardRound,
    uid: string,
    type: string,
    socketId?: string
  ) {
    if (type !== 'tap' || !round.open) return;
  
    const now = Date.now();
  
    // Preserve the existing anti-autoclick rule.
    if (now - (round.last.get(uid) || 0) < 40) return;
  
    round.last.set(uid, now);
    round.res.set(uid, (round.res.get(uid) || 0) + 10);
  
    // Send the authoritative accepted tap count to this player.
    if (socketId) {
      io.to(socketId).emit('tf:count', {
        count: Math.round((round.res.get(uid) || 0) / 10)
      });
    }
  }

  function getResumeSnapshot(room: Room) {
    const round = room.round;
  
    if (!round || round.game !== 'tapfrenzy') return null;
  
    return {
      game: 'tapfrenzy',
      phase: round.phase || 'intro',
      countdown: round.countdown ?? null,
      remainingMs: Math.max(0, (round.phaseEndsAt || Date.now()) - Date.now()),
      scores: Object.fromEntries(round.res),
    };
  }
  
  return { play, handleInput, getResumeSnapshot };
}
