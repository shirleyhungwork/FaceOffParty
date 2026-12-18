"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createFakeArtistGame = createFakeArtistGame;
const WORDS = ['Pineapple', 'Airplane', 'Volcano', 'Guitar', 'Penguin', 'Castle', 'Pizza', 'Rainbow', 'Bicycle', 'Octopus', 'Spaceship', 'Waterfall', 'Cactus', 'Dragon', 'Popcorn', 'Snowman', 'Telescope', 'Dinosaur', 'Hamburger', 'Lighthouse'];
const TURN_MS = 60_000;
function createFakeArtistGame({ io, sleep, randomInt, points }) {
    const states = new WeakMap();
    const player = (room, id) => room.players.get(id);
    const publicPlayers = (room) => [...room.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.avatar }));
    function emit(room, event, data) { io.to(room.code).emit(event, data); }
    function current(room) { const s = states.get(room); return s.order[s.turnIndex] || ''; }
    function snapshot(room, uid) { const s = states.get(room); return { phase: s.phase, round: s.round, tieBreak: s.tieBreak, turnId: s.turnId, activePlayerId: current(room), turnEndsAt: s.turnEndsAt, serverNow: Date.now(), players: publicPlayers(room), eligible: s.eligible, hasVoted: s.votes.has(uid || ''), role: uid === s.fakeId ? 'fake' : uid === s.providerId ? 'provider' : 'artist', word: uid === s.fakeId ? null : s.word, providerId: s.providerId }; }
    function push(room) { const s = states.get(room); for (const p of room.players.values())
        if (p.sock)
            io.to(p.sock).emit('fakeartist:update', snapshot(room, p.id)); }
    function clearTimer(s) { if (s.timer)
        clearTimeout(s.timer); s.timer = undefined; }
    function rows(room, winnerId, detail) { const s = states.get(room); const all = [...room.players.keys()]; const order = winnerId === s.fakeId ? [s.fakeId, ...all.filter(id => id !== s.fakeId)] : [...all.filter(id => id !== s.fakeId), s.fakeId]; return order.map((id, i) => { const p = player(room, id); return { id, name: p.name, avatar: p.avatar, score: order.length - i, rank: i + 1, points: points[Math.min(i, points.length - 1)] || 0, detail: i === 0 ? detail : (id === s.fakeId ? 'Fake Artist' : 'Artist') }; }); }
    function finish(room, winnerId, detail) { const s = states.get(room); if (!s || s.finished)
        return; s.finished = true; s.phase = 'finished'; clearTimer(s); const result = rows(room, winnerId, detail); emit(room, 'fakeartist:reveal', { fakeId: s.fakeId, providerId: s.providerId, word: s.word, winnerId, detail, players: publicPlayers(room) }); s.resolve(result); states.delete(room); }
    function beginVoting(room) { const s = states.get(room); clearTimer(s); s.phase = 'voting'; s.votes.clear(); s.turnEndsAt = 0; emit(room, 'fakeartist:voting', { players: publicPlayers(room), eligible: s.eligible, tieBreak: s.tieBreak }); push(room); }
    function nextDrawingTurn(room) {
        const s = states.get(room);
        clearTimer(s);
        if (s.turnIndex >= s.order.length) {
            if (!s.tieBreak && s.round < 3) {
                s.round++;
                s.turnIndex = 0;
                emit(room, 'fakeartist:round', { round: s.round, total: 3 });
                startTurn(room);
            }
            else
                beginVoting(room);
            return;
        }
        s.turnId++;
        s.strokeStarted = false;
        s.strokeEnded = false;
        s.turnEndsAt = Date.now() + TURN_MS;
        const id = current(room);
        emit(room, 'fakeartist:turn', { activePlayerId: id, turnId: s.turnId, turnEndsAt: s.turnEndsAt, serverNow: Date.now(), round: s.round, tieBreak: s.tieBreak });
        push(room);
        const tid = s.turnId;
        s.timer = setTimeout(() => { const live = states.get(room); if (live === s && s.phase === 'drawing' && s.turnId === tid) {
            emit(room, 'fakeartist:turn-ended', { playerId: id, reason: 'timeout' });
            s.turnIndex++;
            nextDrawingTurn(room);
        } }, TURN_MS);
    }
    function startTurn(room) { const s = states.get(room); if (s.order.length === 0) {
        beginVoting(room);
        return;
    } nextDrawingTurn(room); }
    function startTieBreak(room, tied) { const s = states.get(room); s.tieBreak = true; s.order = tied.slice(); s.eligible = [...room.players.keys()]; s.turnIndex = 0; s.strokeStarted = false; emit(room, 'fakeartist:tie-break', { players: tied.map(id => ({ id, name: player(room, id)?.name, avatar: player(room, id)?.avatar })) }); startTurn(room); }
    function submitVote(room, uid, target) {
        const s = states.get(room);
        if (!s || s.phase !== 'voting' || s.votes.has(uid) || !s.eligible.includes(uid) || !s.eligible.includes(target))
            return;
        s.votes.set(uid, target);
        emit(room, 'fakeartist:vote-count', { count: s.votes.size, total: s.eligible.length });
        if (s.votes.size < s.eligible.length)
            return;
        const counts = new Map();
        for (const v of s.votes.values())
            counts.set(v, (counts.get(v) || 0) + 1);
        const high = Math.max(...counts.values());
        const tied = [...counts].filter(([, n]) => n === high).map(([id]) => id);
        if (tied.length > 1) {
            startTieBreak(room, tied);
            return;
        }
        const suspect = tied[0];
        if (suspect !== s.fakeId) {
            finish(room, s.fakeId, 'The group voted for the wrong player. Fake Artist wins!');
            return;
        }
        s.phase = 'guessing';
        emit(room, 'fakeartist:guess', { fakeId: s.fakeId, providerId: s.providerId, word: null });
        push(room);
    }
    function handle(room, uid, input) {
        const s = states.get(room);
        if (!s || s.finished)
            return;
        const reject = (reason) => { const p = player(room, uid); if (p?.sock)
            io.to(p.sock).emit('fakeartist:error', { message: reason }); };
        if (input?.type === 'fakeartist:vote') {
            submitVote(room, uid, String(input.target || ''));
            return;
        }
        if (input?.type === 'fakeartist:guess' && s.phase === 'guessing' && uid === s.fakeId) {
            const guess = String(input.word || '').trim().slice(0, 60);
            if (!guess)
                return;
            const correct = guess.toLocaleLowerCase() === s.word.toLocaleLowerCase();
            emit(room, 'fakeartist:guess-result', { guess, correct, word: s.word });
            finish(room, correct ? s.fakeId : s.providerId, correct ? 'Fake Artist guessed the word!' : 'Fake Artist guessed incorrectly. Artists win!');
            return;
        }
        if (!input?.type?.startsWith('fakeartist:stroke-'))
            return;
        if (s.phase !== 'drawing') {
            reject('Drawing is closed. Please wait for the next phase.');
            return;
        }
        if (uid !== current(room)) {
            reject('It is not your turn to draw yet.');
            return;
        }
        if (Number(input?.turnId) !== s.turnId) {
            reject('Your drawing turn has changed. Please wait for your next turn.');
            return;
        }
        if (input.type === 'fakeartist:stroke-start') {
            if (s.strokeStarted) {
                reject('You have already started your one stroke this turn.');
                return;
            }
            s.strokeStarted = true;
            emit(room, 'fakeartist:stroke-start', { playerId: uid, turnId: s.turnId });
            return;
        }
        if (input.type === 'fakeartist:stroke-points') {
            if (!s.strokeStarted || s.strokeEnded) {
                reject('Start a new stroke only when your turn begins.');
                return;
            }
            const pts = Array.isArray(input.points) ? input.points.slice(0, 160).map((p) => ({ x: Math.max(0, Math.min(1, Number(p.x) || 0)), y: Math.max(0, Math.min(1, Number(p.y) || 0)) })) : [];
            if (pts.length)
                emit(room, 'fakeartist:stroke-points', { playerId: uid, turnId: s.turnId, points: pts });
            return;
        }
        if (input.type === 'fakeartist:stroke-end') {
            if (!s.strokeStarted || s.strokeEnded) {
                reject('No active stroke was found for this turn.');
                return;
            }
            s.strokeEnded = true;
            clearTimer(s);
            emit(room, 'fakeartist:turn-ended', { playerId: uid, reason: 'drawn' });
            s.turnIndex++;
            nextDrawingTurn(room);
        }
    }
    async function play(room) {
        const ids = [...room.players.keys()];
        if (ids.length < 3)
            throw new Error('Fake Artist needs at least 3 players');
        emit(room, 'game:intro', { game: 'fakeartist' });
        await sleep(2500);
        for (let n = 3; n > 0; n--) {
            emit(room, 'game:countdown', { game: 'fakeartist', n });
            await sleep(1000);
        }
        const providerIndex = randomInt(ids.length);
        const fakeIndex = (providerIndex + 1 + randomInt(ids.length - 1)) % ids.length;
        const providerId = ids[providerIndex];
        const fakeId = ids[fakeIndex];
        const word = WORDS[randomInt(WORDS.length)];
        const s = { phase: 'drawing', providerId, fakeId, word, order: ids.slice(), eligible: ids.slice(), round: 1, tieBreak: false, turnIndex: 0, turnId: 0, turnEndsAt: 0, strokeStarted: false, strokeEnded: false, votes: new Map(), guessSubmitted: false, resolve: () => { }, finished: false };
        states.set(room, s);
        emit(room, 'fakeartist:start', { players: publicPlayers(room), round: 1, totalRounds: 3 });
        for (const p of room.players.values())
            if (p.sock)
                io.to(p.sock).emit('fakeartist:role', { role: p.id === fakeId ? 'fake' : p.id === providerId ? 'provider' : 'artist', word: p.id === fakeId ? null : word, providerId });
        return new Promise(resolve => { s.resolve = resolve; startTurn(room); });
    }
    return { play, handleInput: handle };
}
