"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const socket_io_1 = require("socket.io");
const pg_1 = require("pg");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const helmet_1 = __importDefault(require("helmet"));
const cors_1 = __importDefault(require("cors"));
const qrcode_1 = __importDefault(require("qrcode"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = require("crypto");
const tab7_1 = require("./games/tab7");
const quickdraw_1 = require("./games/quickdraw");
const tapfrenzy_1 = require("./games/tapfrenzy");
const perfectfive_1 = require("./games/perfectfive");
const fakeartist_1 = require("./games/fakeartist");
const registry_1 = require("./games/registry");
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const SECRET = process.env.JWT_SECRET || '';
const PUBLIC_URL = process.env.PUBLIC_URL || `http://localhost:${PORT}`;
if (SECRET.length < 16) {
    console.error('JWT_SECRET must be at least 16 characters');
    process.exit(1);
}
const pool = new pg_1.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const AVATARS = ['🦊', '🐼', '🐸', '🦄', '🐙', '🐯', '🦉', '🐳', '🐵', '🦖', '🐝', '🐧'];
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', TAB7_TURN_MS = 5000;
const GAMES = registry_1.GAME_ORDER;
const POINTS = [10, 7, 5, 3, 2, 1];
const rooms = new Map();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function migrate() {
    await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY)');
    const dir = path_1.default.join(__dirname, '..', 'migrations');
    for (const f of fs_1.default.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
        if ((await pool.query('SELECT 1 FROM schema_migrations WHERE name=$1', [f])).rowCount)
            continue;
        const c = await pool.connect();
        try {
            await c.query('BEGIN');
            await c.query(fs_1.default.readFileSync(path_1.default.join(dir, f), 'utf8'));
            await c.query('INSERT INTO schema_migrations(name) VALUES($1)', [f]);
            await c.query('COMMIT');
            console.log('migrated', f);
        }
        catch (e) {
            await c.query('ROLLBACK');
            throw e;
        }
        finally {
            c.release();
        }
    }
}
const app = (0, express_1.default)();
app.use((0, helmet_1.default)({ contentSecurityPolicy: false }), (0, cors_1.default)({ origin: process.env.CORS_ORIGIN || '*' }), express_1.default.json({ limit: '10kb' }));
const hits = new Map();
app.use('/api', (req, res, next) => {
    const k = req.ip || '', now = Date.now(), h = hits.get(k);
    if (!h || now - h.t > 60000) {
        hits.set(k, { n: 1, t: now });
        return next();
    }
    if (++h.n > 120)
        return res.status(429).json({ error: 'rate_limited' });
    next();
});
const auth = (req, res, next) => { try {
    req.user = jsonwebtoken_1.default.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET);
    next();
}
catch {
    res.status(401).json({ error: 'unauthorized' });
} };
const h = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: 'server_error' }); });
app.get('/health', (_q, r) => r.json({ ok: true }));
app.post('/api/auth/guest', h(async (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 16);
    if (!name)
        return res.status(400).json({ error: 'name_required' });
    const { rows } = await pool.query('INSERT INTO users(name) VALUES($1) RETURNING id', [name]);
    res.json({ token: jsonwebtoken_1.default.sign({ uid: rows[0].id, name }, SECRET, { expiresIn: '7d' }), uid: rows[0].id, name });
}));
app.post('/api/rooms', auth, h(async (req, res) => {
    const mode = req.body?.mode === 'online' ? 'online' : 'in-person', max = Math.min(12, Math.max(2, +req.body?.maxPlayers || 8));
    let code;
    do {
        code = Array.from({ length: 5 }, () => ALPHA[(0, crypto_1.randomInt)(ALPHA.length)]).join('');
    } while (rooms.has(code));
    const { uid, name } = req.user;
    const room = { code, hostId: uid, mode, max, state: 'lobby', players: new Map(), active: Date.now() };
    room.players.set(uid, { id: uid, name, avatar: AVATARS[0], online: false, total: 0 });
    rooms.set(code, room);
    await pool.query('INSERT INTO rooms(code,host_id,mode,max_players) VALUES($1,$2,$3,$4)', [code, uid, mode, max]);
    const url = `${PUBLIC_URL}/?room=${code}`;
    res.json({ code, mode, maxPlayers: max, url, qr: await qrcode_1.default.toDataURL(url) });
}));
app.get('/api/rooms/:code', (req, res) => {
    const r = rooms.get(req.params.code.toUpperCase());
    if (!r)
        return res.status(404).json({ error: 'not_found' });
    res.json({ code: r.code, mode: r.mode, players: r.players.size, maxPlayers: r.max, state: r.state });
});
app.get('/api/rooms/:code/history', h(async (req, res) => {
    const { rows } = await pool.query(`SELECT s.id session,s.played_at,u.name,g.game,g.score,g.rank,g.points FROM sessions s
   JOIN game_results g ON g.session_id=s.id JOIN users u ON u.id=g.user_id WHERE s.room_code=$1 ORDER BY s.id DESC,g.game,g.rank LIMIT 500`, [req.params.code.toUpperCase()]);
    res.json(rows);
}));
app.get('/api/me/history', auth, h(async (req, res) => {
    const { rows } = await pool.query('SELECT session_id,game,score,rank,points FROM game_results WHERE user_id=$1 ORDER BY id DESC LIMIT 200', [req.user.uid]);
    res.json(rows);
}));
const pub = path_1.default.join(__dirname, '..', 'public');
if (fs_1.default.existsSync(pub))
    app.use(express_1.default.static(pub));
const server = http_1.default.createServer(app);
const io = new socket_io_1.Server(server, { cors: { origin: process.env.CORS_ORIGIN || '*' } });
const snap = (r) => ({ code: r.code, mode: r.mode, max: r.max, hostId: r.hostId, state: r.state,
    players: [...r.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.avatar, online: p.online, total: p.total })) });
const push = (r) => io.to(r.code).emit('room:update', snap(r));
const tab7Game = (0, tab7_1.createTab7Game)({ io, sleep, points: POINTS, turnMs: TAB7_TURN_MS });
const quickDrawGame = (0, quickdraw_1.createQuickDrawGame)({ io, sleep, randomInt: crypto_1.randomInt });
const tapFrenzyGame = (0, tapfrenzy_1.createTapFrenzyGame)({ io, sleep, randomInt: crypto_1.randomInt });
const perfectFiveGame = (0, perfectfive_1.createPerfectFiveGame)({ io, sleep, randomInt: crypto_1.randomInt });
const fakeArtistGame = (0, fakeartist_1.createFakeArtistGame)({ io, sleep, randomInt: crypto_1.randomInt, points: POINTS });
const standardGames = { quickdraw: quickDrawGame, tapfrenzy: tapFrenzyGame, perfectfive: perfectFiveGame };
async function expireRoomIfEmpty(r) {
    // Keep the room if at least one player is still connected.
    if ([...r.players.values()].some(p => p.online))
        return;
    // Only expire the room if it is still the active room.
    if (rooms.get(r.code) !== r)
        return;
    // Remove the room from Render's memory immediately.
    rooms.delete(r.code);
    // Also delete the room record from PostgreSQL.
    try {
        await pool.query('DELETE FROM rooms WHERE code=$1', [r.code]);
        console.log('Room expired and deleted:', r.code);
    }
    catch (e) {
        console.error('Failed to delete expired room:', r.code, e);
    }
}
function scheduleRoomExpiry(r) {
    if (r.expiryTimer)
        clearTimeout(r.expiryTimer);
    r.expiryTimer = setTimeout(() => {
        r.expiryTimer = undefined;
        void expireRoomIfEmpty(r);
    }, 30000);
}
io.use((s, next) => { try {
    const t = jsonwebtoken_1.default.verify(String(s.handshake.auth?.token), SECRET);
    s.data.uid = t.uid;
    s.data.name = t.name;
    next();
}
catch {
    next(new Error('unauthorized'));
} });
io.on('connection', s => {
    const uid = s.data.uid;
    const attach = (r, p) => { if (r.expiryTimer) {
        clearTimeout(r.expiryTimer);
        r.expiryTimer = undefined;
    } p.sock = s.id; p.online = true; s.data.code = r.code; r.active = Date.now(); s.join(r.code); push(r); };
    for (const r of rooms.values()) {
        const p = r.players.get(uid);
        if (p) {
            attach(r, p);
            break;
        }
    } // reconnection
    s.on('room:join', (code, cb) => {
        const r = rooms.get(String(code || '').toUpperCase());
        if (!r)
            return cb?.({ error: 'not_found' });
        let p = r.players.get(uid);
        if (!p) {
            if (r.state !== 'lobby')
                return cb?.({ error: 'in_progress' });
            if (r.players.size >= r.max)
                return cb?.({ error: 'room_full' });
            p = { id: uid, name: s.data.name, avatar: AVATARS[r.players.size % AVATARS.length], online: true, total: 0 };
            r.players.set(uid, p);
        }
        attach(r, p);
        cb?.({ ok: true, room: snap(r) });
    });
    s.on('room:kick', (id) => {
        const r = rooms.get(s.data.code);
        if (!r || r.hostId !== uid || id === uid || r.state !== 'lobby')
            return;
        const p = r.players.get(id);
        if (!p)
            return;
        if (p.sock)
            io.sockets.sockets.get(p.sock)?.leave(r.code), io.to(p.sock).emit('room:kicked');
        r.players.delete(id);
        push(r);
    });
    s.on('room:start', (cb) => {
        const r = rooms.get(s.data.code);
        if (!r || r.hostId !== uid)
            return cb?.({ error: 'not_host' });
        if (r.state !== 'lobby')
            return cb?.({ error: 'in_progress' });
        if ([...r.players.values()].filter(p => p.online).length < 3)
            return cb?.({ error: 'need_3_players' });
        cb?.({ ok: true });
        session(r).catch(console.error);
    });
    s.on('input', (e) => {
        const r = rooms.get(s.data.code);
        if (!r)
            return;
        if (e?.type?.startsWith('fakeartist:')) {
            fakeArtistGame.handleInput(r, uid, e);
            return;
        }
        if (r.tab7) {
            tab7Game.handleInput(r, uid, e);
            return;
        }
        if (r.round) {
            const game = standardGames[r.round.game];
            game?.handleInput(r.round, uid, String(e?.type));
        }
    });
    s.on('disconnect', () => {
        const r = rooms.get(s.data.code);
        const p = r?.players.get(uid);
        if (r && p && p.sock === s.id) {
            p.online = false;
            p.sock = undefined;
            // Remove disconnected players from the lobby immediately.
            if (r.state === 'lobby') {
                r.players.delete(uid);
            }
            // Update everyone's lobby.
            push(r);
            // Start the 30-second expiry countdown only when nobody is online.
            if (![...r.players.values()].some(x => x.online)) {
                scheduleRoomExpiry(r);
            }
        }
    });
});
async function session(r) {
    r.state = 'playing';
    r.players.forEach(p => p.total = 0);
    push(r);
    const log = [];
    for (const g of GAMES) {
        if (g === 'fakeartist') {
            const rows = await fakeArtistGame.play(r);
            rows.forEach(x => { const p = r.players.get(x.id); if (p)
                p.total += x.points; });
            log.push({ g, rows });
            io.to(r.code).emit('game:result', { game: g, results: rows, totals: snap(r).players });
            await sleep(6000);
            continue;
        }
        if (g === 'tab7') {
            const rows = await tab7Game.play(r);
            rows.forEach(x => { const p = r.players.get(x.id); if (p)
                p.total += x.points; });
            log.push({ g, rows });
            io.to(r.code).emit('game:result', { game: g, results: rows, totals: snap(r).players });
            await sleep(6000);
            continue;
        }
        const standardGame = standardGames[g];
        if (!standardGame)
            throw new Error(`No game controller registered for ${g}`);
        const rd = await standardGame.play(r);
        const rows = [...r.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.avatar, score: rd.res.get(p.id) || 0, detail: rd.detail.get(p.id) || (g === 'tapfrenzy' ? `${Math.round((rd.res.get(p.id) || 0) / 10)} taps` : 'No response') })).sort((a, b) => b.score - a.score)
            .map((x, i) => ({ ...x, rank: i + 1, points: POINTS[Math.min(i, POINTS.length - 1)] }));
        rows.forEach(x => { r.players.get(x.id).total += x.points; });
        log.push({ g, rows });
        io.to(r.code).emit('game:result', { game: g, results: rows, totals: snap(r).players });
        await sleep(6000);
    }
    const champ = [...r.players.values()].sort((a, b) => b.total - a.total)[0];
    io.to(r.code).emit('session:end', { champion: { id: champ.id, name: champ.name, avatar: champ.avatar }, totals: snap(r).players });
    r.state = 'lobby';
    push(r);
    try {
        const s = await pool.query('INSERT INTO sessions(room_code,champion_id) VALUES($1,$2) RETURNING id', [r.code, champ.id]);
        for (const l of log)
            for (const x of l.rows)
                await pool.query('INSERT INTO game_results(session_id,user_id,game,score,rank,points) VALUES($1,$2,$3,$4,$5,$6)', [s.rows[0].id, x.id, l.g, x.score, x.rank, x.points]);
    }
    catch (e) {
        console.error('persist failed', e);
    }
}
migrate().then(() => server.listen(PORT, '0.0.0.0', () => { console.log('FaceOffParty listening on 0.0.0.0:', PORT); })).catch(e => { console.error(e); process.exit(1); });
