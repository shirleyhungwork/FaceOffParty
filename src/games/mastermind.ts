
import type { Room } from '../gameTypes';

type IO = {
to(room: string): {
emit(event: string, data?: any): unknown;
};
};

type SwapRequest = {
id: string;
fromId: string;
toId: string;
};

type MasterMindState = {
    playerIds: string[];
    numbers: Map<string, number>;
    seats: Map<number, string>;
    confirmed: Set<string>;
    pending: Map<string, SwapRequest>;
    revealed: Map<string, number>;
    phase: 'seating' | 'revealing' | 'finished';
    deadline: number;
    resolve: (rows: any[]) => void;
    timer?: ReturnType<typeof setTimeout>;
    finished: boolean;
    nextRequestId: number;
    results?: any[];
};

export function createMasterMindGame({
io,
sleep,
randomInt,
}: {
io: IO;
sleep: (ms: number) => Promise<unknown>;
randomInt: (max: number) => number;
}) {
const states = new WeakMap<Room, MasterMindState>();

function emit(room: Room, event: string, data?: any) {
io.to(room.code).emit(event, data);
}

function snapshot(room: Room, s: MasterMindState) {
return {
phase: s.phase,
deadline: s.deadline,
playerCount: s.playerIds.length,
players: s.playerIds.map(id => {
const p = room.players.get(id)!;
const seat = [...s.seats.entries()]
    .find(([, playerId]) => playerId === id)?.[0] ?? null;

const revealedNumber = s.revealed.get(id);

return {
    id,
    name: p.name,
    avatar: p.avatar,
    online: p.online,
    seat,
    confirmed: s.confirmed.has(id),
    revealed: revealedNumber !== undefined,
    number: revealedNumber,
};
}),
pendingRequests: [...s.pending.values()],
revealedCount: s.revealed.size,
};
}

function push(room: Room, s: MasterMindState) {
emit(room, 'mastermind:update', snapshot(room, s));
}

function clearTimer(s: MasterMindState) {
if (s.timer) clearTimeout(s.timer);
s.timer = undefined;
}

function playerHasPendingRequest(s: MasterMindState, id: string) {
return [...s.pending.values()].some(
request => request.fromId === id || request.toId === id
);
}


function makeRows(room: Room, s: MasterMindState) {
    // Calculate each player's actual rank by sorting secret numbers.
    const rankedPlayers = [...s.numbers.entries()]
      .sort(([, numberA], [, numberB]) => numberA - numberB);
  
    const actualRanks = new Map<string, number>();
  
    rankedPlayers.forEach(([id], index) => {
      actualRanks.set(id, index + 1);
    });
  
    return [...s.seats.entries()]
      .sort(([a], [b]) => a - b)
      .map(([seat, id]) => {
        const p = room.players.get(id)!;
        const number = s.numbers.get(id)!;
        const correctRank = actualRanks.get(id)!;
        const correct = correctRank === seat;
  
        return {
          id,
          name: p.name,
          avatar: p.avatar,
          score: number,
          rank: seat,
          points: correct ? 1 : 0,
          detail: `Number ${number} · ${
            correct
              ? 'Correct seat! +1 point'
              : `Correct seat: #${correctRank}`
          }`,
        };
      });
}
  

async function reveal(room: Room, s: MasterMindState) {
if (s.finished || s.phase !== 'seating') return;

clearTimer(s);
s.phase = 'revealing';

// Keep existing seats. Randomly fill only seats that are still empty.
const unseated = s.playerIds.filter(
id => ![...s.seats.values()].includes(id)
);

const emptySeats = Array.from(
{ length: s.playerIds.length },
(_, i) => i + 1
).filter(seat => !s.seats.has(seat));

for (let i = emptySeats.length - 1; i > 0; i--) {
const j = randomInt(i + 1);
[emptySeats[i], emptySeats[j]] = [emptySeats[j], emptySeats[i]];
}

unseated.forEach((id, index) => {
s.seats.set(emptySeats[index], id);
});

s.pending.clear();
push(room, s);

// Reveal one player at a time, in ascending seat order.
const orderedSeats = [...s.seats.keys()].sort((a, b) => a - b);

for (const seat of orderedSeats) {
if (s.finished) return;

const id = s.seats.get(seat)!;
const number = s.numbers.get(id)!;

const actualRank = [...s.numbers.entries()]
  .sort(([, a], [, b]) => a - b)
  .findIndex(([playerId]) => playerId === id) + 1;

const correct = seat === actualRank;

s.revealed.set(id, number);

emit(room, 'mastermind:reveal', {
seat,
playerId: id,
number,
correct,
});

push(room, s);
await sleep(1250);
}

if (s.finished) return;

s.phase = 'finished';
s.finished = true;

const rows = makeRows(room, s);

s.results = rows;
s.resolve(rows);

// Keep the completed state temporarily so reconnecting
// players can restore the results screen.
setTimeout(() => {
  if (states.get(room) === s) {
    states.delete(room);
  }
}, 15_000);
}

function handleInput(room: Room, uid: string, input: any) {
    const s = states.get(room);
    const p = room.players.get(uid);

    if (
    !s ||
    s.finished ||
    s.phase !== 'seating' ||
    !p ||
    !p.online ||
    !p.sock
    ) {
    return;
    }

    const reject = (message: string) => {
    io.to(p.sock!).emit('mastermind:error', { message });
    };

    if (input?.type === 'mastermind:seat') {
    const seat = Number(input.seat);

    if (
    !Number.isInteger(seat) ||
    seat < 1 ||
    seat > s.playerIds.length
    ) {
    reject('That seat is not available.');
    return;
    }

    if (s.confirmed.has(uid)) {
    reject('Your confirmed seat is locked.');
    return;
    }

    if (playerHasPendingRequest(s, uid)) {
    reject('Resolve your pending seat request first.');
    return;
    }

    const occupant = s.seats.get(seat);

    if (occupant && occupant !== uid) {
    reject('That seat has already been taken. Request a swap instead.');
    return;
    }

    // A player who has not confirmed may move to another empty seat.
    for (const [oldSeat, id] of s.seats.entries()) {
    if (id === uid) s.seats.delete(oldSeat);
    }

    s.seats.set(seat, uid);
    push(room, s);
    return;
    }

    if (input?.type === 'mastermind:confirm') {

    const hasSeat = [...s.seats.values()].includes(uid);

    if (!hasSeat) {
    reject('Choose a seat before confirming.');
    return;
    }

    s.confirmed.add(uid);
    push(room, s);

    if (
    s.playerIds.every(
        id => s.confirmed.has(id) && [...s.seats.values()].includes(id)
    )
    ) {
    void reveal(room, s);
    }
    return;
    }

    if (input?.type === 'mastermind:swap-request') {
    const targetId = String(input.targetId || '');
    const target = room.players.get(targetId);

    const senderHasSeat = [...s.seats.values()].includes(uid);
    const targetHasSeat = [...s.seats.values()].includes(targetId);

    if (!senderHasSeat || !target || !targetHasSeat || targetId === uid) {
    reject('You can only request a swap with someone who has a seat.');
    return;
    }

    if (
    playerHasPendingRequest(s, uid) ||
    playerHasPendingRequest(s, targetId)
    ) {
    reject('One of these players already has a pending swap request.');
    return;
    }

    const request: SwapRequest = {
    id: String(++s.nextRequestId),
    fromId: uid,
    toId: targetId,
    };

    s.pending.set(request.id, request);
    push(room, s);
    return;
    }

    if (input?.type === 'mastermind:swap-response') {
    const request = s.pending.get(String(input.requestId || ''));

    if (!request || request.toId !== uid) {
    reject('This swap request is no longer available.');
    return;
    }

    s.pending.delete(request.id);

    if (input.accept === true) {
    const fromSeat = [...s.seats.entries()]
        .find(([, id]) => id === request.fromId)?.[0];

    const toSeat = [...s.seats.entries()]
        .find(([, id]) => id === request.toId)?.[0];

    if (fromSeat === undefined || toSeat === undefined) {
        push(room, s);
        return;
    }

    s.seats.set(fromSeat, request.toId);
    s.seats.set(toSeat, request.fromId);

    // Both players must reconfirm after changing seats.
    s.confirmed.delete(request.fromId);
    s.confirmed.delete(request.toId);
    }

    push(room, s);
    }
}

function getResumeSnapshot(room: Room, uid: string) {
    const s = states.get(room);
  
    if (!s || !s.numbers.has(uid)) {
      return null;
    }
  
    return {
      ...snapshot(room, s),
      secretNumber: s.numbers.get(uid),
      results: s.finished ? s.results : undefined,
      totals: s.finished
        ? [...room.players.values()].map(p => ({
            id: p.id,
            name: p.name,
            avatar: p.avatar,
            total: p.total,
          }))
        : undefined,
    };
}

function play(room: Room): Promise<any[]> {
    const participants = [...room.players.values()]
    .filter(p => p.online && !p.reconnecting);

    if (participants.length < 2) {
    return Promise.resolve([]);
    }

    const ids = participants.map(p => p.id);

    
    // Use 1–100 for up to 100 players.
    // Above 100 players, expand the range to 1–N.
    const numberRange = ids.length <= 100 ? 100 : ids.length;

    // Shuffle the available numbers and take one unique number per player.
    const numbers = Array.from(
    { length: numberRange },
    (_, index) => index + 1
    );

    for (let i = numbers.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
    }

    // Only assign as many numbers as there are players.
    numbers.length = ids.length;


    const numberMap = new Map<string, number>();
    ids.forEach((id, index) => numberMap.set(id, numbers[index]));

    return new Promise(resolve => {
    const s: MasterMindState = {
    playerIds: ids,
    numbers: numberMap,
    seats: new Map(),
    confirmed: new Set(),
    pending: new Map(),
    revealed: new Map(),
    phase: 'seating',
    deadline: Date.now() + 120_000,
    resolve,
    finished: false,
    nextRequestId: 0,
    };

    states.set(room, s);

    // Send each player only their own secret number.
    // Never broadcast this number to the shared room.
    for (const id of ids) {
    const player = room.players.get(id);

    if (player?.sock) {
    io.to(player.sock).emit('mastermind:secret', {
        number: numberMap.get(id),
        playerCount: ids.length,
    });
    }
    }

    emit(room, 'mastermind:start', snapshot(room, s));

    s.timer = setTimeout(() => {
    void reveal(room, s);
    }, 120_000);
    });
}

return {
play,
handleInput,
getResumeSnapshot,
};
}
