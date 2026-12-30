import express from 'express';import http from 'http';import {Server} from 'socket.io';import {Pool} from 'pg';
import jwt from 'jsonwebtoken';import helmet from 'helmet';import cors from 'cors';import QRCode from 'qrcode';
import fs from 'fs';import path from 'path';
import {randomInt, randomUUID} from 'crypto';
import type {
  Player as P,
  StandardRound as Round,
  Room,
  GameReadyCheck
} from './gameTypes';
import {createTab7Game} from './games/tab7';
import {createQuickDrawGame} from './games/quickdraw';
import {createTapFrenzyGame} from './games/tapfrenzy';
import {createPerfectFiveGame} from './games/perfectfive';
import {createFakeArtistGame} from './games/fakeartist';
import { createBalloonBlastGame } from './games/balloonblast';
import { createRedLightRunGame } from './games/redlightrun';
import { createMasterMindGame } from './games/mastermind';
import { createColorPanicGame } from './games/colorpanic';
import { createPianoRushGame } from './games/pianorush';
import { GAME_ORDER, GAME_MIN_PLAYERS } from './games/registry';

const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const SECRET = process.env.JWT_SECRET || '';
const PUBLIC_URL = (
  process.env.NODE_ENV === 'production'
    ? (process.env.PUBLIC_URL?.startsWith('https://')
        ? process.env.PUBLIC_URL
        : 'https://faceoffparty.onrender.com')
    : (process.env.PUBLIC_URL || `http://localhost:${PORT}`)
).replace(/\/+$/, '');
if(SECRET.length<16){console.error('JWT_SECRET must be at least 16 characters');process.exit(1);}
const pool=new Pool({connectionString:process.env.DATABASE_URL, ssl:{rejectUnauthorized: false}});
const AVATARS=['🦊','🐼','🐸','🦄','🐙','🐯','🦉','🐳','🐵','🦖','🐝','🐧'];
const ALPHA='ABCDEFGHJKLMNPQRSTUVWXYZ23456789', TAB7_TURN_MS=5000;
const GAMES=GAME_ORDER;
const POINTS=[10,7,5,3,2,1];
const rooms=new Map<string,Room>();
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));

async function migrate(){
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY)');
  const dir=path.join(__dirname,'..','migrations');
  for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()){
    if((await pool.query('SELECT 1 FROM schema_migrations WHERE name=$1',[f])).rowCount) continue;
    const c=await pool.connect();
    try{await c.query('BEGIN');await c.query(fs.readFileSync(path.join(dir,f),'utf8'));
      await c.query('INSERT INTO schema_migrations(name) VALUES($1)',[f]);await c.query('COMMIT');console.log('migrated',f);}
    catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }
}

const app=express();
app.use(helmet({contentSecurityPolicy:false}),cors({origin:process.env.CORS_ORIGIN||'*'}),express.json({limit:'10kb'}));
const hits=new Map<string,{n:number;t:number}>();
app.use('/api',(req,res,next)=>{const k=req.ip||'',now=Date.now(),h=hits.get(k);
  if(!h||now-h.t>60000){hits.set(k,{n:1,t:now});return next();} if(++h.n>120)return res.status(429).json({error:'rate_limited'});next();});
const auth=(req:any,res:any,next:any)=>{try{req.user=jwt.verify((req.headers.authorization||'').replace('Bearer ',''),SECRET);next();}catch{res.status(401).json({error:'unauthorized'});}};
const h=(fn:any)=>(req:any,res:any)=>fn(req,res).catch((e:any)=>{console.error(e);res.status(500).json({error:'server_error'});});

app.get('/health',(_q,r)=>r.json({ok:true}));
app.post('/api/auth/guest',h(async(req:any,res:any)=>{
  const name=String(req.body?.name||'').trim().slice(0,16); if(!name)return res.status(400).json({error:'name_required'});
  const {rows}=await pool.query('INSERT INTO users(name) VALUES($1) RETURNING id',[name]);
  res.json({token:jwt.sign({uid:rows[0].id,name},SECRET,{expiresIn:'7d'}),uid:rows[0].id,name});}));
  
app.post('/api/auth/restore',h(async(req:any,res:any)=>{
  const oldToken=String(req.body?.token||'');
  const fallbackName=String(req.body?.name||'Player')
    .trim()
    .slice(0,16) || 'Player';

  let claims:any;

  // Accept an expired but genuinely signed token so returning
  // players can renew their identity without losing their UID.
  try{
    claims=jwt.verify(oldToken,SECRET,{ignoreExpiration:true});
  }catch{
    return res.status(401).json({error:'invalid_identity'});
  }

  const oldUid=String(claims?.uid||'');
  if(!oldUid){
    return res.status(401).json({error:'invalid_identity'});
  }

  // Preserve the original database identity when it still exists.
  const existing=await pool.query(
    'SELECT id,name FROM users WHERE id=$1',
    [oldUid]
  );

  if(existing.rowCount){
    const user=existing.rows[0];
    const token=jwt.sign(
      {uid:user.id,name:user.name},
      SECRET,
      {expiresIn:'7d'}
    );

    return res.json({
      token,
      uid:user.id,
      name:user.name
    });
  }

  // The old identity is no longer in this database
  // (for example, after a database migration).
  const created=await pool.query(
    'INSERT INTO users(name) VALUES($1) RETURNING id',
    [fallbackName]
  );

  const uid=created.rows[0].id;
  const token=jwt.sign(
    {uid,name:fallbackName},
    SECRET,
    {expiresIn:'7d'}
  );

  return res.json({
    token,
    uid,
    name:fallbackName,
    restored:false
  });
}));


app.post('/api/rooms',auth,h(async(req:any,res:any)=>{
  const mode=req.body?.mode==='online'?'online':'in-person';
  const max=2147483647;

  const requestedCount=Number(req.body?.gameCount ?? 6);
  const gameCount=Number.isFinite(requestedCount)
    ? Math.min(20,Math.max(1,Math.floor(requestedCount)))
    : 6;

  const gameSelectionMode=
    req.body?.gameSelectionMode==='manual'
      ? 'manual'
      : 'random';

  let code:string;
  do {
    code=Array.from(
      {length:5},
      ()=>ALPHA[randomInt(ALPHA.length)]
    ).join('');
  } while(rooms.has(code));

  const {uid,name}=req.user;

  const room:Room={
    code,
    hostId:uid,
    mode,
    max,
    gameCount,
    gameSelectionMode,
    state:'lobby',
    players:new Map(),
    active:Date.now(),
    shareScreen: req.body?.shareScreen === true,
  };

  room.players.set(uid,{
    id:uid,
    name,
    avatar:AVATARS[0],
    online:false,
    ready:true,
    total:0
  });

  await pool.query(
    'INSERT INTO rooms(code,host_id,mode,max_players) VALUES($1,$2,$3,$4)',
    [code,uid,mode,max]
  );

  rooms.set(code,room);

  const url=`${PUBLIC_URL}/?room=${code}`;

  res.json({
    code,
    mode,
    maxPlayers:max,
    gameCount,
    gameSelectionMode,
    url,
    qr:await QRCode.toDataURL(url)
  });
}));

app.get('/api/rooms/:code',(req,res)=>{const r=rooms.get(req.params.code.toUpperCase());
  if(!r)return res.status(404).json({error:'not_found'});res.json({code:r.code,mode:r.mode,players:r.players.size,maxPlayers:r.max,state:r.state});});
app.get('/api/rooms/:code/history',h(async(req:any,res:any)=>{
  const {rows}=await pool.query(`SELECT s.id session,s.played_at,u.name,g.game,g.score,g.rank,g.points FROM sessions s
   JOIN game_results g ON g.session_id=s.id JOIN users u ON u.id=g.user_id WHERE s.room_code=$1 ORDER BY s.id DESC,g.game,g.rank LIMIT 500`,[req.params.code.toUpperCase()]);
  res.json(rows);}));
app.get('/api/me/history',auth,h(async(req:any,res:any)=>{
  const {rows}=await pool.query('SELECT session_id,game,score,rank,points FROM game_results WHERE user_id=$1 ORDER BY id DESC LIMIT 200',[req.user.uid]);res.json(rows);}));
const pub=path.join(__dirname,'..','public');if(fs.existsSync(pub))app.use(express.static(pub));

const server=http.createServer(app);
const io=new Server(server,{cors:{origin:process.env.CORS_ORIGIN||'*'}});
const snap=(r:Room)=>({
  code:r.code,
  mode:r.mode,
  max:r.max,
  hostId:r.hostId,
  state:r.state,
  activeGame:r.activeGame || null,
  shareScreen: r.shareScreen,
  players:[...r.players.values()].map(p=>({
    id:p.id,
    name:p.name,
    avatar:p.avatar,
    online:p.online,
    reconnecting:!!p.reconnecting,
    ready:!!p.ready,
    total:p.total
  }))
});
const push=(r:Room)=>io.to(r.code).emit('room:update',snap(r));


function publishGameReadyCheck(r:Room,check:GameReadyCheck){
  io.to(r.code).emit('game:ready-update',{
    game:check.game,
    players:[...r.players.values()].map(p=>({
      id:p.id,
      name:p.name,
      avatar:p.avatar,
      online:!!p.online&&!p.reconnecting&&!!p.sock,
      ready:check.ready.has(p.id),
      waiting:check.waiting.has(p.id),
      expired:check.expired.has(p.id)
    }))
  });
}


function finishGameReadyCheck(r:Room,check:GameReadyCheck){
  if(check.finished||check.waiting.size>0)return;

  // Players whose disconnect buffer expired no longer block the start.
  const blockers=[...r.players.values()].filter(p=>
    !check.expired.has(p.id)&&
    !check.ready.has(p.id)
  );

  if(blockers.length>0)return;

  check.finished=true;

  for(const timer of check.timers.values()){
    clearTimeout(timer);
  }

  check.timers.clear();

  io.to(r.code).emit('game:ready-start',{
    game:check.game
  });

  if(r.readyCheck===check){
    r.readyCheck=undefined;
  }

  check.resolve();
}


function addReadyCheckDisconnect(r:Room,check:GameReadyCheck,uid:string){
  if(
    check.finished||
    check.ready.has(uid)||
    check.waiting.has(uid)||
    check.expired.has(uid)
  )return;

  check.waiting.add(uid);

  const timer=setTimeout(()=>{
    if(r.readyCheck!==check||check.finished)return;

    check.timers.delete(uid);
    check.waiting.delete(uid);
    check.expired.add(uid);

    publishGameReadyCheck(r,check);
    finishGameReadyCheck(r,check);
  },30_000);

  check.timers.set(uid,timer);
  publishGameReadyCheck(r,check);
}


function waitForGameReady(r:Room,game:string):Promise<void>{
  // Clean up any previous Ready Check.
  if(r.readyCheck){
    for(const timer of r.readyCheck.timers.values()){
      clearTimeout(timer);
    }
    r.readyCheck.finished=true;
    r.readyCheck.resolve();
  }

  return new Promise<void>(resolve=>{
    const check:GameReadyCheck={
      game,
      ready:new Set<string>(),
      waiting:new Set<string>(),
      expired:new Set<string>(),
      timers:new Map<string,ReturnType<typeof setTimeout>>(),
      resolve,
      finished:false
    };

    r.readyCheck=check;

    // Players already inactive after their 60-second grace period
    // are immediately excluded from this Ready Check.
    for (const p of r.players.values()) {
      if (!p.online && !p.reconnecting) {
        check.expired.add(p.id);
      } else if (p.reconnecting || !p.sock) {
        // Players still within their reconnection grace period
        // get the existing individual Ready Check buffer.
        addReadyCheckDisconnect(r, check, p.id);
      }
    }

    io.to(r.code).emit('game:ready-check',{
      game,
      players:[...r.players.values()].map(p=>({
        id:p.id,
        name:p.name,
        avatar:p.avatar
      }))
    });

    publishGameReadyCheck(r,check);
    finishGameReadyCheck(r,check);
  });
}


function waitForHostGameSelection(
  r: Room,
  round: number,
  total: number,
  games: string[]
): Promise<string> {
  return new Promise(resolve => {
    r.gameSelectionPending = {
      round,
      total,
      games,
      resolve
    };

    io.to(r.code).emit('session:choose-game', {
      round,
      total,
      games
    });
  });
}

function transferHost(r:Room){
  const nextHost=[...r.players.values()].find(p=>p.online);

  if(nextHost){
    r.hostId=nextHost.id;
    console.log(`Room ${r.code}: host transferred to ${nextHost.name}`);

    if(r.gameSelectionPending){
      io.to(r.code).emit('session:choose-game',{
        round:r.gameSelectionPending.round,
        total:r.gameSelectionPending.total,
        games:r.gameSelectionPending.games
      });
    }
  }
}


const tab7Game=createTab7Game({io,sleep,points:POINTS,turnMs:TAB7_TURN_MS});
const quickDrawGame=createQuickDrawGame({io,sleep,randomInt});
const tapFrenzyGame=createTapFrenzyGame({io,sleep,randomInt});
const perfectFiveGame=createPerfectFiveGame({io,sleep,randomInt});
const fakeArtistGame=createFakeArtistGame({io,sleep,randomInt,points:POINTS});
const balloonBlastGame = createBalloonBlastGame({io,sleep,randomInt,points: POINTS});
const redLightRunGame = createRedLightRunGame({ io,sleep,randomInt,points: POINTS,});
const masterMindGame = createMasterMindGame({io,sleep, randomInt,});
const colorPanicGame = createColorPanicGame({io,sleep,points: POINTS});
const pianoRushGame = createPianoRushGame({io,sleep,points: POINTS,randomInt,});
const standardGames={quickdraw:quickDrawGame,tapfrenzy:tapFrenzyGame,perfectfive:perfectFiveGame} as const;


async function expireRoomIfEmpty(r:Room){
  // Keep the room if at least one player is still connected.
  if([...r.players.values()].some(p=>p.online))return;
  // Only expire the room if it is still the active room.
  if(rooms.get(r.code)!==r)return;

  // Remove the room from Render's memory immediately.
  rooms.delete(r.code);

  // Also delete the room record from PostgreSQL.
  try{
    await pool.query('DELETE FROM rooms WHERE code=$1',[r.code]);
    console.log('Room expired and deleted:',r.code);
  }catch(e){
    console.error('Failed to delete expired room:',r.code,e);
  }
}

function normalizePlayerName(name:string){
  return name.trim().replace(/\s+/g,' ').toLowerCase();
}

function scheduleRoomExpiry(r:Room){
  if(r.expiryTimer)clearTimeout(r.expiryTimer);

  r.expiryTimer=setTimeout(()=>{
    r.expiryTimer=undefined;
    void expireRoomIfEmpty(r);
  },30000);
}

function applyPlayerDeparture(r: Room, p: P) {
  p.online = false;
  p.reconnecting = false;

  if (p.reconnectTimer) {
    clearTimeout(p.reconnectTimer);
    p.reconnectTimer = undefined;
  }

  // Preserve the player's session score, but exclude them
  // from further active gameplay.
  if (r.round) {
    r.round.missed.add(p.id);
    r.round.down.delete(p.id);
  }

  if (r.tab7) {
    tab7Game.handleDisconnect(r, p.id);
  }

  fakeArtistGame.handleDisconnect(r, p.id);
  balloonBlastGame.handleDisconnect(r, p.id);
  redLightRunGame.handleDisconnect(r, p.id);

  push(r);

  if (![...r.players.values()].some(x => x.online)) {
    scheduleRoomExpiry(r);
  }
}

function finalizeDisconnect(r: Room, p: P) {
  // Ignore stale timers or players who have already reconnected.
  if (
    rooms.get(r.code) !== r ||
    r.players.get(p.id) !== p ||
    p.sock ||
    !p.reconnecting
  ) return;

  p.reconnectTimer = undefined;

  applyPlayerDeparture(r, p);

  if (r.hostId === p.id) {
    transferHost(r);
    push(r);
  }
}

io.use((s,next)=>{
  const rawToken=String(s.handshake.auth?.token||'');

  // Allow an unauthenticated visitor to view a lobby.
  if(!rawToken){
    s.data.uid=`visitor:${randomUUID()}`;
    s.data.name='Visitor';
    s.data.visitor=true;
    return next();
  }

  try{
    const t:any=jwt.verify(rawToken,SECRET);
    s.data.uid=t.uid;
    s.data.name=t.name;
    s.data.visitor=false;
    next();
  }catch{
    next(new Error('unauthorized'));
  }
});


io.on('connection',s=>{
  const uid:string=s.data.uid;
  const attach=(r:Room,p:P)=>{
  
    // Cancel the grace-period timer when the player reconnects.
    if(p.reconnectTimer){
      clearTimeout(p.reconnectTimer);
      p.reconnectTimer=undefined;
    }

    p.reconnecting=false;
      
    if(r.expiryTimer){
      clearTimeout(r.expiryTimer);
      r.expiryTimer=undefined;
    }

    p.sock=s.id;
    p.online=true;

    // If this player reconnects during the Ready Check,
    // cancel their individual disconnect buffer.
    const check=r.readyCheck;

    if(check&&!check.finished&&check.waiting.has(p.id)){
      check.waiting.delete(p.id);

      const timer=check.timers.get(p.id);
      if(timer)clearTimeout(timer);

      check.timers.delete(p.id);

      publishGameReadyCheck(r,check);
      finishGameReadyCheck(r,check);
    }

    // If the previous host is offline, the reconnecting player becomes host.
    const currentHost=r.players.get(r.hostId);

    if(!currentHost?.online){
      r.hostId=p.id;
    }

    s.data.code=r.code;
    r.active=Date.now();

    s.join(r.code);

    if(r.gameSelectionPending){
      s.emit('session:choose-game',{
        round:r.gameSelectionPending.round,
        total:r.gameSelectionPending.total,
        games:r.gameSelectionPending.games
      });
    }

    push(r);
	};

  if(!s.data.visitor){
    for(const r of rooms.values()){
      const p=r.players.get(uid);
      if(p){
        attach(r,p);
        break;
      }
    }
  }

  s.on('room:visit',(code:string,cb?:Function)=>{
    const r=rooms.get(String(code||'').toUpperCase());
  
    if(!r)return cb?.({error:'not_found'});
    if(r.state!=='lobby')return cb?.({error:'in_progress'});
  
    // A visitor can see the lobby without becoming a player.
    s.data.visitor=true;
    s.data.code=r.code;
    s.join(r.code);
  
    cb?.({ok:true,room:snap(r)});
  });

  
  s.on('room:join',(code:string,cb?:Function)=>{
    if(s.data.visitor)return cb?.({error:'unauthorized'});

    const r=rooms.get(String(code||'').toUpperCase());
    if(!r)return cb?.({error:'not_found'});

    let p=r.players.get(uid);

    // Only existing players can reconnect after the game starts.
    if(!p && r.state!=='lobby'){
      return cb?.({error:'in_progress'});
    }

    // Register a new player.
    if(!p){
      if(r.players.size>=r.max){
        return cb?.({error:'room_full'});
      }

      const cleanName=String(s.data.name||'')
        .trim()
        .replace(/\s+/g,' ')
        .slice(0,16);

      if(!cleanName){
        return cb?.({error:'name_required'});
      }

      const normalized=normalizePlayerName(cleanName);

      // Names must be unique among existing ready players.
      const duplicate=[...r.players.values()].some(existing =>
        existing.ready &&
        normalizePlayerName(existing.name)===normalized
      );

      if(duplicate){
        return cb?.({error:'duplicate_name'});
      }

      p={
        id:uid,
        name:cleanName,
        avatar:AVATARS[r.players.size%AVATARS.length],
        online:true,
        ready:true,
        total:0
      };

      r.players.set(uid,p);
    }

    attach(r,p);
    cb?.({ok:true,room:snap(r)});
  });

  s.on('game:resume', (cb?: Function) => {
    if (s.data.visitor) {
      return cb?.({ error: 'unauthorized' });
    }
  
    const r = rooms.get(s.data.code);
  
    if (!r) {
      return cb?.({ error: 'not_found' });
    }
  
    const p = r.players.get(uid);
  
    // Only the authenticated player's currently attached socket
    // can request their private game state.
    if (!p || p.sock !== s.id) {
      return cb?.({ error: 'unauthorized' });
    }
  
    if (r.state !== 'playing') {
      return cb?.({ ok: true, state: 'lobby' });
    }
  
    const game =
      (r as any).activeGame ||
      r.round?.game ||
      (r.tab7 ? 'tab7' : null);
  
    let snapshot: any = null;
  
    if (game === 'tab7') {
      snapshot = (tab7Game as any).getResumeSnapshot?.(r) ?? null;
    } else if (game === 'fakeartist') {
      snapshot =
        (fakeArtistGame as any).getResumeSnapshot?.(r, uid) ?? null;
    } else if (game === 'balloonblast') {
      snapshot =
        balloonBlastGame.getResumeSnapshot(r) ?? null;
    } else if (game === 'redlightrun') {
        snapshot = redLightRunGame.getResumeSnapshot(r);
    } else if (game === 'mastermind') {
        snapshot = masterMindGame.getResumeSnapshot(r, uid);
    } else if (game === 'colorpanic') {
          snapshot = colorPanicGame.getResumeSnapshot(r, uid);
    } else if (game === 'pianorush') {
          snapshot = pianoRushGame.getResumeSnapshot(r, uid);
    } else if (
      game === 'quickdraw' ||
      game === 'tapfrenzy' ||
      game === 'perfectfive'
    ) {
      if (game === 'quickdraw') {
        snapshot = quickDrawGame.getResumeSnapshot?.(r) ?? null;
      } else if (game === 'tapfrenzy') {
        snapshot = tapFrenzyGame.getResumeSnapshot?.(r) ?? null;
      } else if (game === 'perfectfive') {
        snapshot = perfectFiveGame.getResumeSnapshot?.(r) ?? null;
      }
    }
  
    cb?.({
      ok: true,
      state: 'playing',
      game,
      snapshot,
      ready: snapshot !== null
    });
  });

  s.on('room:ready',(ready:boolean,cb?:Function)=>{
    const r=rooms.get(s.data.code);
    if(!r)return cb?.({error:'not_found'});
    if(r.state!=='lobby')return cb?.({error:'in_progress'});

    const p=r.players.get(uid);
    if(!p)return cb?.({error:'unauthorized'});
    if(!p.online || p.reconnecting){
      return cb?.({error:'not_connected'});
    }

    p.ready=!!ready;
    push(r);

    cb?.({ok:true,ready:p.ready});
  });

  s.on('game:ready',(game:string,cb?:Function)=>{
    const r=rooms.get(s.data.code);
    if(!r)return cb?.({error:'not_found'});
  
    const check=r.readyCheck;
    if(!check||check.finished){
      return cb?.({error:'no_ready_check'});
    }
  
    if(game!==check.game){
      return cb?.({error:'wrong_game'});
    }
  
    const p=r.players.get(uid);
  
    if(!p||p.sock!==s.id||!p.online||p.reconnecting){
      return cb?.({error:'not_connected'});
    }
  
    check.ready.add(uid);
  
    // Reconnecting within the 30-second buffer cancels
    // this player's individual waiting timer.
    if(check.waiting.has(uid)){
      check.waiting.delete(uid);
  
      const timer=check.timers.get(uid);
      if(timer)clearTimeout(timer);
  
      check.timers.delete(uid);
    }
  
    publishGameReadyCheck(r,check);
    finishGameReadyCheck(r,check);
  
    cb?.({ok:true});
  });

  s.on('room:kick',(id:string)=>{const r=rooms.get(s.data.code);if(!r||r.hostId!==uid||id===uid||r.state!=='lobby')return;
    const p=r.players.get(id);
    if(!p)return;
    if(p.sock)io.sockets.sockets.get(p.sock)?.leave(r.code),io.to(p.sock).emit('room:kicked');
    if(p.reconnectTimer){
      clearTimeout(p.reconnectTimer);
      p.reconnectTimer=undefined;
    }
    r.players.delete(id);push(r);
  });


  s.on('room:cancel', async (cb?: Function) => {
    const r = rooms.get(s.data.code);
  
    if (!r) return cb?.({ error: 'not_found' });
    if (r.hostId !== uid) return cb?.({ error: 'not_host' });
    if (r.cancelled) return cb?.({ error: 'already_cancelled' });
  
    // Immediately prevent the session from processing more results.
    r.cancelled = true;
  
    // Wake a host-selection wait.
    if (r.gameSelectionPending) {
      const pending = r.gameSelectionPending;
      r.gameSelectionPending = undefined;
      pending.resolve('');
    }
  
    // Stop the Ready Check from waiting for players.
    if (r.readyCheck && !r.readyCheck.finished) {
      const check = r.readyCheck;
  
      check.finished = true;
  
      for (const timer of check.timers.values()) {
        clearTimeout(timer);
      }
  
      check.timers.clear();
      r.readyCheck = undefined;
      check.resolve();
    }
  
    if (r.expiryTimer) {
      clearTimeout(r.expiryTimer);
      r.expiryTimer = undefined;
    }
  
    for (const p of r.players.values()) {
      if (p.reconnectTimer) {
        clearTimeout(p.reconnectTimer);
        p.reconnectTimer = undefined;
      }
    }
  
    // Notify everyone before removing their room memberships.
    io.to(r.code).emit('room:cancelled');
    io.in(r.code).socketsLeave(r.code);
  
    // Remove the room from Render's memory.
    rooms.delete(r.code);
  
    try {
      await pool.query(
        'DELETE FROM rooms WHERE code=$1',
        [r.code]
      );
  
      cb?.({ ok: true });
    } catch (error) {
      console.error('Failed to delete cancelled room:', error);
      cb?.({ error: 'server_error' });
    }
  });


	s.on('room:leave', (cb?: Function) => {
    const r = rooms.get(s.data.code);
  
    if (!r) return cb?.({ ok: true });
  
    // The host must cancel the party rather than leave it running
    // without a host through this action.
    if (r.hostId === uid) {
      return cb?.({ error: 'host_must_cancel' });
    }
  
    const p = r.players.get(uid);
  
    if (p) {
      // Remove this player from any Ready Check waiting list.
      const check = r.readyCheck;
  
      if (check && !check.finished) {
        check.waiting.delete(uid);
        check.expired.add(uid);
  
        const timer = check.timers.get(uid);
  
        if (timer) clearTimeout(timer);
  
        check.timers.delete(uid);
  
        publishGameReadyCheck(r, check);
        finishGameReadyCheck(r, check);
      }
  
      // Mark this as an intentional departure immediately.
      p.sock = undefined;
      applyPlayerDeparture(r, p);
    }
  
    // Remove the departing socket from the room.
    s.leave(r.code);
    s.data.code = undefined;
  
    push(r);
  
    cb?.({ ok: true });
  });

  s.on('session:choose-game',(game:string,cb?:Function)=>{
    const r=rooms.get(s.data.code);

    if(!r)return cb?.({error:'not_found'});
    if(r.hostId!==uid)return cb?.({error:'not_host'});

    const pending=r.gameSelectionPending;

    if(!pending){
      return cb?.({error:'no_selection_pending'});
    }

    if(!pending.games.includes(game)){
      return cb?.({error:'invalid_game'});
    }

    r.gameSelectionPending=undefined;

    io.to(r.code).emit('session:game-selected',{
      game,
      round:pending.round,
      total:pending.total
    });

    pending.resolve(game);

    cb?.({ok:true});
  });

  s.on('room:start',(cb?:Function)=>{const r=rooms.get(s.data.code);if(!r||r.hostId!==uid)return cb?.({error:'not_host'});
    if(r.state!=='lobby' || r.sessionRunning)return cb?.({error:'in_progress'});
    const readyOnlineCount = [...r.players.values()].filter(p => p.online && p.ready &&!p.reconnecting).length;

	if(readyOnlineCount < 2){
	  return cb?.({error:'need_2_players'});
	}
    cb?.({ok:true});session(r).catch(console.error);});
  s.on('input',(e:{type:string;turnId?:number;[key:string]:any})=>{
    if(s.data.visitor)return;
    const r=rooms.get(s.data.code);
    if(!r)return;
    if(e?.type?.startsWith('fakeartist:')){fakeArtistGame.handleInput(r,uid,e);return;}
    if(e?.type?.startsWith('balloonblast:')){balloonBlastGame.handleInput(r, uid, e);return;}
    if (e?.type?.startsWith('redlightrun:')) {redLightRunGame.handleInput(r, uid, e);return;}
    if (e?.type?.startsWith('mastermind:')) {masterMindGame.handleInput(r, uid, e);return;}
    if (e?.type === 'colorpanic:answer') {colorPanicGame.handleInput(r, uid, e);return;}
    if (e?.type === 'pianorush:tap') {pianoRushGame.handleInput(r, uid, e);return;}
    if(r.tab7){tab7Game.handleInput(r,uid,e);return;}
    if(r.round){
      const game=standardGames[r.round.game as keyof typeof standardGames];
    
      const result = game?.handleInput(
        r.round,
        uid,
        String(e?.type),
        s.id
      );
    
      if(r.round.game === 'quickdraw' && result === 'foul'){
        s.emit('qd:foul');
      }
    }
});

s.on('disconnect',()=>{
  const r=rooms.get(s.data.code);
  const p=r?.players.get(uid);

  if(!r||!p||p.sock!==s.id)return;

  // Keep the player participating during the 90-second grace period.
  p.sock=undefined;
  p.online=true;
  p.reconnecting=true;

  // A player who hasn't confirmed Ready gets a 30-second
  // buffer before they stop blocking the game start.
  const check=r.readyCheck;

  if(check&&!check.finished){
    addReadyCheckDisconnect(r,check,uid);
  }

  push(r);

  // Only treat this as a genuine disconnect after 90 seconds.
  if(p.reconnectTimer){
    clearTimeout(p.reconnectTimer);
  }

  p.reconnectTimer=setTimeout(()=>{
    finalizeDisconnect(r,p);
  },90_000);
});
});


async function session(r: Room) {
  // Prevent two sessions from starting in the same room.
  if (r.sessionRunning || r.state !== 'lobby') {
    return;
  }

  r.sessionRunning = true;
  r.state = 'playing';

  const log: any[] = [];

  try {
    r.players.forEach(p => p.total = 0);
    push(r);

    // Count currently online players.
    const onlineCount = () =>
      [...r.players.values()].filter(p => p.online).length;

    // Total number of games configured by the host.
    const gameCount = Math.max(
      1,
      Math.min(20, Math.floor(r.gameCount || 6))
    );

    let completedGames = 0;

    // Games can repeat. The session ends after the configured
    // number of successfully completed games.
    while (completedGames < gameCount) {

      if (r.cancelled) return;

      // Recalculate eligible games before every selection.
      const eligibleGames = GAMES.filter(
        g => onlineCount() >= GAME_MIN_PLAYERS[g]
      );

      if (eligibleGames.length === 0) {
        console.log(`Room ${r.code}: no eligible games available.`);
        break;
      }

      let g: typeof GAMES[number];

      if (r.gameSelectionMode === 'manual') {
        // Wait for the current host to choose the next game.
        const selectedGame = await waitForHostGameSelection(
          r,
          completedGames + 1,
          gameCount,
          eligibleGames
        );
        if (r.cancelled) return;

        g = selectedGame as typeof GAMES[number];
      } else {
        // Random mode allows previously played games to repeat.
        g = eligibleGames[randomInt(eligibleGames.length)];
      }

      r.activeGame = g;
      push(r);

      // Recheck player count before starting.
      if (onlineCount() < GAME_MIN_PLAYERS[g]) {
        r.activeGame = undefined;
        push(r);
        continue;
      }

      // Show the demo and wait for the Ready Check.
      io.to(r.code).emit('game:intro', { game: g });
      await waitForGameReady(r, g);
      if (r.cancelled) return;

      // BALLOON BLAST
      if (g === 'balloonblast') {
        const rows = await balloonBlastGame.play(r);
        if (r.cancelled) return;

        rows.forEach(x => {
          const p = r.players.get(x.id);
          if (p) p.total += x.points;
        });

        log.push({ g, rows });

        io.to(r.code).emit('game:result', {
          game: g,
          results: rows,
          totals: snap(r).players
        });

        await sleep(6000);

        r.activeGame = undefined;
        push(r);

        completedGames++;
        continue;
      }

      // FAKE ARTIST
      if (g === 'fakeartist') {
        const rows = await fakeArtistGame.play(r);
        if (r.cancelled) return;

        rows.forEach(x => {
          const p = r.players.get(x.id);
          if (p) p.total += x.points;
        });

        log.push({ g, rows });

        io.to(r.code).emit('game:result', {
          game: g,
          results: rows,
          totals: snap(r).players
        });

        await sleep(6000);

        r.activeGame = undefined;
        push(r);

        completedGames++;
        continue;
      }

      // RED LIGHT RUN
      if (g === 'redlightrun') {
        const rows = await redLightRunGame.play(r);
        if (r.cancelled) return;

        rows.forEach(x => {
          const p = r.players.get(x.id);
          if (p) p.total += x.points;
        });

        log.push({ g, rows });

        io.to(r.code).emit('game:result', {
          game: g,
          results: rows,
          totals: snap(r).players
        });

        await sleep(6000);

        r.activeGame = undefined;
        push(r);
        completedGames++;
        continue;
      }

      // MASTER MIND
      if (g === 'mastermind') {
        const rows = await masterMindGame.play(r);
        if (r.cancelled) return;

        rows.forEach(x => {
          const p = r.players.get(x.id);
          if (p) p.total += x.points;
        });

        log.push({ g, rows });

        io.to(r.code).emit('game:result', {
          game: g,
          results: rows,
          totals: snap(r).players
        });

        await sleep(6000);
        r.activeGame = undefined;
        push(r);
        completedGames++;
        continue;
      }

      // PIANO RUSH
      if (g === 'pianorush') {
        const rows = await pianoRushGame.play(r);
        if (r.cancelled) return;

        rows.forEach(x => {
          const p = r.players.get(x.id);
          if (p) p.total += x.points;
        });

        log.push({ g, rows });

        io.to(r.code).emit('game:result', {
          game: g,
          results: rows,
          totals: snap(r).players
        });

        await sleep(6000);

        r.activeGame = undefined;
        push(r);
        completedGames++;
        continue;
      }

      // TAB 7
      if (g === 'tab7') {
        const rows = await tab7Game.play(r);
        if (r.cancelled) return;

        rows.forEach(x => {
          const p = r.players.get(x.id);
          if (p) p.total += x.points;
        });

        log.push({ g, rows });

        io.to(r.code).emit('game:result', {
          game: g,
          results: rows,
          totals: snap(r).players
        });

        await sleep(6000);

        r.activeGame = undefined;
        push(r);

        completedGames++;
        continue;
      }

      // COLOR PANIC
      if (g === 'colorpanic') {
        const rows = await colorPanicGame.play(r);
        if (r.cancelled) return;

        rows.forEach(x => {
          const p = r.players.get(x.id);
          if (p) p.total += x.points;
        });

        log.push({ g, rows });

        io.to(r.code).emit('game:result', {
          game: g,
          results: rows,
          totals: snap(r).players
        });

        await sleep(6000);
        if (r.cancelled) return;

        r.activeGame = undefined;
        push(r);
        completedGames++;
        continue;
      }

      // STANDARD GAMES
      const standardGame =
        standardGames[g as keyof typeof standardGames];

      if (!standardGame) {
        throw new Error(`No game controller registered for ${g}`);
      }

      const rd = await standardGame.play(r);

      const quickDrawAllFoul =
      g === 'quickdraw' &&
      [...r.players.values()]
        .filter(p => p.online && !p.reconnecting)
        .every(p => rd.detail.get(p.id)?.startsWith('FOUL'));

      const rows = [...r.players.values()]
        .map(p => ({
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          score: rd.res.get(p.id) || 0,
          detail: rd.missed.has(p.id)
            ? 'Disconnected · minimum points'
            : rd.detail.get(p.id) ||
              (g === 'tapfrenzy'
                ? `${Math.round((rd.res.get(p.id) || 0) / 10)} taps`
                : 'No response'),
          missed: rd.missed.has(p.id)
        }))
        .sort((a, b) => b.score - a.score)
        .map((x, i) => ({
          ...x,
          rank: i + 1,
          points: quickDrawAllFoul
          ? 0
          : x.missed
            ? 1
            : POINTS[Math.min(i, POINTS.length - 1)]
        }));

      rows.forEach(x => {
        const p = r.players.get(x.id);
        if (p) p.total += x.points;
      });

      log.push({ g, rows });

      io.to(r.code).emit('game:result', {
        game: g,
        results: rows,
        totals: snap(r).players
      });

      await sleep(6000);

      r.activeGame = undefined;
      push(r);

      completedGames++;
    }

    if (r.cancelled) return;

    // SESSION CHAMPION
    const champ = [...r.players.values()]
      .sort((a, b) => b.total - a.total)[0];

    if (champ) {
      io.to(r.code).emit('session:end', {
        champion: {
          id: champ.id,
          name: champ.name,
          avatar: champ.avatar
        },
        totals: snap(r).players
      });

      // SAVE SESSION RESULTS
      try {
        const s = await pool.query(
          'INSERT INTO sessions(room_code,champion_id) VALUES($1,$2) RETURNING id',
          [r.code, champ.id]
        );

        for (const l of log) {
          for (const x of l.rows) {
            await pool.query(
              'INSERT INTO game_results(session_id,user_id,game,score,rank,points) VALUES($1,$2,$3,$4,$5,$6)',
              [s.rows[0].id, x.id, l.g, x.score, x.rank, x.points]
            );
          }
        }
      } catch (e) {
        console.error('persist failed', e);
      }
    }

  } catch (e) {
    console.error(`Session failed in room ${r.code}:`, e);

  } finally {
    // A cancelled room must never be restored to the lobby.
    if (!r.cancelled) {
      r.state = 'lobby';
      r.sessionRunning = false;
      r.activeGame = undefined;
      r.gameSelectionPending = undefined;
  
      push(r);
    } else {
      r.sessionRunning = false;
    }
  }
}


migrate().then(() => server.listen(PORT, '0.0.0.0', () => {console.log('FaceOffParty listening on 0.0.0.0:', PORT);})).catch(e => {console.error(e);process.exit(1);});