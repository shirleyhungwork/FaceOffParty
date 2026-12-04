import express from 'express';import http from 'http';import {Server} from 'socket.io';import {Pool} from 'pg';
import jwt from 'jsonwebtoken';import helmet from 'helmet';import cors from 'cors';import QRCode from 'qrcode';
import fs from 'fs';import path from 'path';import {randomInt} from 'crypto';


const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const SECRET = process.env.JWT_SECRET || '';
const PUBLIC_URL=process.env.PUBLIC_URL||`http://localhost:${PORT}`;
if(SECRET.length<16){console.error('JWT_SECRET must be at least 16 characters');process.exit(1);}
const pool=new Pool({connectionString:process.env.DATABASE_URL, ssl:{rejectUnauthorized: false}});
const AVATARS=['🦊','🐼','🐸','🦄','🐙','🐯','🦉','🐳','🐵','🦖','🐝','🐧'];
const ALPHA='ABCDEFGHJKLMNPQRSTUVWXYZ23456789', GAMES=['quickdraw','tapfrenzy','perfectfive','tab7'], TAB7_TURN_MS=5000;
const POINTS=[10,7,5,3,2,1];
type P={id:string;name:string;avatar:string;sock?:string;online:boolean;total:number};
type Round={game:string;open:boolean;armed:boolean;t0:number;res:Map<string,number>;down:Map<string,number>;last:Map<string,number>;detail:Map<string,string>;};
type Tab7State={active:string[];eliminated:string[];eliminationInfo:Map<string,{round:number;reason:string;number:number}>;number:number;round:number;turnId:number;currentPlayerId:string;turnEndsAt:number;timer?:ReturnType<typeof setTimeout>;paused:boolean;finished:boolean;resolve:(rows:any[])=>void;};
type Room={code:string;hostId:string;mode:string;max:number;state:'lobby'|'playing';players:Map<string,P>;round?:Round;tab7?:Tab7State;active:number;expiryTimer?:ReturnType<typeof setTimeout>;};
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
app.post('/api/rooms',auth,h(async(req:any,res:any)=>{
  const mode=req.body?.mode==='online'?'online':'in-person', max=Math.min(12,Math.max(2,+req.body?.maxPlayers||8));
  let code:string;do{code=Array.from({length:5},()=>ALPHA[randomInt(ALPHA.length)]).join('');}while(rooms.has(code));
  const {uid,name}=req.user;
  const room:Room={code,hostId:uid,mode,max,state:'lobby',players:new Map(),active:Date.now()};
  room.players.set(uid,{id:uid,name,avatar:AVATARS[0],online:false,total:0});rooms.set(code,room);
  await pool.query('INSERT INTO rooms(code,host_id,mode,max_players) VALUES($1,$2,$3,$4)',[code,uid,mode,max]);
  const url=`${PUBLIC_URL}/?room=${code}`;res.json({code,mode,maxPlayers:max,url,qr:await QRCode.toDataURL(url)});}));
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
const snap=(r:Room)=>({code:r.code,mode:r.mode,max:r.max,hostId:r.hostId,state:r.state,
  players:[...r.players.values()].map(p=>({id:p.id,name:p.name,avatar:p.avatar,online:p.online,total:p.total}))});
const push=(r:Room)=>io.to(r.code).emit('room:update',snap(r));


function tab7Snapshot(r:Room){
  const s=r.tab7!;
  return {
    number:s.number,
    round:s.round,
    turnId:s.turnId,
    activePlayerId:s.currentPlayerId,
    turnEndsAt:s.turnEndsAt,
    serverNow:Date.now(),
    players:[...r.players.values()].map(p=>({
      id:p.id,
      name:p.name,
      avatar:p.avatar,
      online:p.online,
      active:s.active.includes(p.id),
      eliminated:s.eliminated.includes(p.id)
    }))
  };
}

function pushTab7(r:Room){
  if(r.tab7)io.to(r.code).emit('tab7:update',tab7Snapshot(r));
}

function startTab7Turn(r:Room){
  const s=r.tab7;
  if(!s||s.finished||s.paused)return;

  if(s.active.length<=1){
    finishTab7(r);
    return;
  }

  if(!s.currentPlayerId||!s.active.includes(s.currentPlayerId)){
    s.currentPlayerId=s.active[0];
  }

  if(s.timer)clearTimeout(s.timer);

  s.turnId++;
  const thisTurn=s.turnId;
  const thisPlayer=s.currentPlayerId;

  s.turnEndsAt=Date.now()+TAB7_TURN_MS;

  s.timer=setTimeout(()=>{
    if(
      r.tab7===s&&
      !s.finished&&
      !s.paused&&
      s.turnId===thisTurn&&
      s.currentPlayerId===thisPlayer
    ){
      eliminateTab7(r,thisPlayer,'time ran out');
    }
  },TAB7_TURN_MS);

  pushTab7(r);
}

function finishTab7(r:Room){
  const s=r.tab7;
  if(!s||s.finished)return;

  s.finished=true;
  if(s.timer)clearTimeout(s.timer);

  const winnerId=s.active[0];
  const order=[
    ...(winnerId?[winnerId]:[]),
    ...s.eliminated.slice().reverse()
  ];

  const rows=order.map((id,i)=>{
    const p=r.players.get(id);
    if(!p)return null;

    const info=s.eliminationInfo.get(id);

    return {
      id:p.id,
      name:p.name,
      avatar:p.avatar,
      score:order.length-i,
      rank:i+1,
      points:POINTS[Math.min(i,POINTS.length-1)],
	  number:info?.number??null,
      detail:i===0
        ? 'Tab 7 champion'
        : `Eliminated in round ${info?.round??'?'} · ${info?.reason??'foul'}`
    };
  }).filter(Boolean) as any[];

  const resolve=s.resolve;
  r.tab7=undefined;
  resolve(rows);
}

function eliminateTab7(r:Room,playerId:string,reason:string){
  const s=r.tab7;

  if(!s||s.finished||s.paused||!s.active.includes(playerId))return;

  if(s.timer)clearTimeout(s.timer);

  const failedNumber=s.number;
  const eliminatedRound=s.round;
  const player=r.players.get(playerId);

  s.paused=true;
  s.eliminated.push(playerId);
  s.eliminationInfo.set(playerId,{round:eliminatedRound,reason,number:failedNumber});

  s.active=s.active.filter(id=>id!==playerId);

  // Every elimination begins a new counting round.
  s.number=1;
  s.round++;
  s.turnId++;
  s.currentPlayerId='';
  s.turnEndsAt=0;

  io.to(r.code).emit('tab7:event',{
    type:'foul',
    playerId,
    name:player?.name||'Player',
    reason,
    number:failedNumber,
    round:eliminatedRound
  });

  pushTab7(r);

  if(s.active.length<=1){
    setTimeout(()=>finishTab7(r),1300);
    return;
  }

  // Give everyone a moment to see the elimination.
  setTimeout(()=>{
    if(r.tab7!==s||s.finished)return;

    s.paused=false;
    s.currentPlayerId=s.active[0];
    startTab7Turn(r);
  },1300);
}

function onTab7Input(
  r:Room,
  uid:string,
  input:{type:string;turnId?:number}
){
  const s=r.tab7;
  if(!s||s.finished||s.paused)return;

  // Ignore duplicate or delayed messages from previous turns.
  if(Number(input?.turnId)!==s.turnId)return;

  if(!s.active.includes(uid))return;

  // An active player acting out of turn is eliminated.
  if(uid!==s.currentPlayerId){
    eliminateTab7(r,uid,'out of turn');
    return;
  }

  const mustClap=
    s.number%7===0||
    String(s.number).includes('7');

  const correct=mustClap
    ? input.type==='tab7:clap'
    : input.type==='tab7:call';

  if(!correct){
    eliminateTab7(r,uid,'wrong button');
    return;
  }

  const calledNumber=s.number;
  const player=r.players.get(uid);

  io.to(r.code).emit('tab7:event',{
    type:'correct',
    playerId:uid,
    name:player?.name||'Player',
    number:calledNumber,
    action:mustClap?'clap':'call'
  });

  if(s.timer)clearTimeout(s.timer);

  s.number++;

  const currentIndex=s.active.indexOf(uid);
  s.currentPlayerId=s.active[
    (currentIndex+1)%s.active.length
  ];

  startTab7Turn(r);
}

async function playTab7(r:Room):Promise<any[]>{
  io.to(r.code).emit('game:intro',{game:'tab7'});
  await sleep(2500);

  for(let n=3;n>0;n--){
    io.to(r.code).emit('game:countdown',{game:'tab7',n});
    await sleep(1000);
  }

  const participants=[...r.players.values()].map(p=>p.id);

  return await new Promise<any[]>(resolve=>{
    const s:Tab7State={
      active:participants,
      eliminated:[],
      eliminationInfo:new Map(),
      number:1,
      round:1,
      turnId:0,
      currentPlayerId:participants[0]||'',
      turnEndsAt:0,
      paused:false,
      finished:false,
      resolve
    };

    r.tab7=s;
    startTab7Turn(r);
  });
}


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

function scheduleRoomExpiry(r:Room){
  if(r.expiryTimer)clearTimeout(r.expiryTimer);

  r.expiryTimer=setTimeout(()=>{
    r.expiryTimer=undefined;
    void expireRoomIfEmpty(r);
  },30000);
}

io.use((s,next)=>{try{const t:any=jwt.verify(String(s.handshake.auth?.token),SECRET);s.data.uid=t.uid;s.data.name=t.name;next();}catch{next(new Error('unauthorized'));}});
io.on('connection',s=>{
  const uid:string=s.data.uid;
  const attach=(r:Room,p:P)=>{if(r.expiryTimer){clearTimeout(r.expiryTimer);r.expiryTimer=undefined;}p.sock=s.id;p.online=true;s.data.code=r.code;r.active=Date.now();s.join(r.code);push(r);};
  for(const r of rooms.values()){const p=r.players.get(uid);if(p){attach(r,p);break;}}   // reconnection
  s.on('room:join',(code:string,cb?:Function)=>{
    const r=rooms.get(String(code||'').toUpperCase());if(!r)return cb?.({error:'not_found'});
    let p=r.players.get(uid);
    if(!p){if(r.state!=='lobby')return cb?.({error:'in_progress'});if(r.players.size>=r.max)return cb?.({error:'room_full'});
      p={id:uid,name:s.data.name,avatar:AVATARS[r.players.size%AVATARS.length],online:true,total:0};r.players.set(uid,p);}
    attach(r,p);cb?.({ok:true,room:snap(r)});});
  s.on('room:kick',(id:string)=>{const r=rooms.get(s.data.code);if(!r||r.hostId!==uid||id===uid||r.state!=='lobby')return;
    const p=r.players.get(id);if(!p)return;if(p.sock)io.sockets.sockets.get(p.sock)?.leave(r.code),io.to(p.sock).emit('room:kicked');r.players.delete(id);push(r);});
  s.on('room:start',(cb?:Function)=>{const r=rooms.get(s.data.code);if(!r||r.hostId!==uid)return cb?.({error:'not_host'});
    if(r.state!=='lobby'||[...r.players.values()].filter(p=>p.online).length<2)return cb?.({error:'need_2_players'});cb?.({ok:true});session(r).catch(console.error);});
  s.on('input',(e:{type:string;turnId?:number})=>{const r=rooms.get(s.data.code);if(!r)return;if(r.tab7){onTab7Input(r,uid,e);return;}if(r.round){onInput(r,r.round,uid,String(e?.type));}});

  s.on('disconnect',()=>{const r=rooms.get(s.data.code);const p=r?.players.get(uid);if(r&&p&&p.sock===s.id){
    p.online=false;
    p.sock=undefined;
    // Remove disconnected players from the lobby immediately.
    if(r.state==='lobby'){
      r.players.delete(uid);
    }
    // Update everyone's lobby.
    push(r);
    // Start the 30-second expiry countdown only when nobody is online.
    if(![...r.players.values()].some(x=>x.online)){
      scheduleRoomExpiry(r);
    }
  }
 });
});


function onInput(r:Room,rd:Round,uid:string,type:string){
  if(!r.players.has(uid))return;
  const now=Date.now();

  if(rd.game==='quickdraw'&&type==='tap'){
    if(rd.res.has(uid))return;

    if(!rd.open){
      rd.res.set(uid,0);
      rd.detail.set(uid,'False start');
    }else{
      const elapsed=now-rd.t0;
      rd.res.set(uid,Math.max(0,1000-elapsed));
      rd.detail.set(uid,`${(elapsed/1000).toFixed(2)}s reaction time`);
    }

  }else if(rd.game==='tapfrenzy'&&type==='tap'&&rd.open){
    if(now-(rd.last.get(uid)||0)<40)return;
    rd.last.set(uid,now);
    rd.res.set(uid,(rd.res.get(uid)||0)+10);

  }else if(rd.game==='perfectfive'&&rd.open&&!rd.res.has(uid)){
    if(type==='down'&&!rd.down.has(uid)){
      rd.down.set(uid,now);
    }

    if(type==='up'&&rd.down.has(uid)){
      const duration=now-rd.down.get(uid)!;
      const difference=Math.abs(duration-5000);

      rd.res.set(uid,Math.max(0,Math.round(1000-difference/2)));

      if(difference===0){
        rd.detail.set(uid,'Perfect! Exactly 5.00s');
      }else{
        rd.detail.set(
          uid,
          `${(difference/1000).toFixed(2)}s ${duration<5000?'too early':'too late'}`
        );
      }
    }
  }
}

async function play(r:Room,game:string){
  const rd:Round={game,open:false,armed:false,t0:0,res:new Map(),down:new Map(),last:new Map(),detail:new Map()};r.round=rd;const emit=(e:string,d?:any)=>io.to(r.code).emit(e,d);
  emit('game:intro',{game});await sleep(2500);
  for(let n=3;n>0;n--){emit('game:countdown',{game,n});await sleep(1000);}
  if(game==='quickdraw'){emit('qd:wait');await sleep(2000+randomInt(4000));rd.t0=Date.now();rd.open=true;emit('qd:go');await sleep(3000);}
  else if(game==='tapfrenzy'){rd.open=true;emit('tf:start',{ms:10000});await sleep(10000);}
  else{rd.open=true;emit('pf:start',{ms:12000,target:5000});await sleep(12000);}
  rd.open=false;r.round=undefined;return rd;
}
async function session(r:Room){
  r.state='playing';r.players.forEach(p=>p.total=0);push(r);const log:any[]=[];
  
  for(const g of GAMES){
    if(g==='tab7'){
      const rows=await playTab7(r);
      rows.forEach(x=>{const p=r.players.get(x.id);if(p)p.total+=x.points;});
      log.push({g,rows});
      io.to(r.code).emit('game:result',{game:g,results:rows,totals:snap(r).players});
      await sleep(6000);
      continue;
   }
    const rd=await play(r,g);

    const rows=[...r.players.values()].map(p=>({id:p.id,name:p.name,avatar:p.avatar,score:rd.res.get(p.id)||0,detail:rd.detail.get(p.id)||(g==='tapfrenzy'? `${Math.round((rd.res.get(p.id)||0)/10)} taps`: 'No response')})).sort((a,b)=>b.score-a.score)
         .map((x,i)=>({...x,rank:i+1,points:POINTS[Math.min(i,POINTS.length-1)]}));
    rows.forEach(x=>{r.players.get(x.id)!.total+=x.points;});log.push({g,rows});
    io.to(r.code).emit('game:result',{game:g,results:rows,totals:snap(r).players});await sleep(6000);
  }
  const champ=[...r.players.values()].sort((a,b)=>b.total-a.total)[0];
  io.to(r.code).emit('session:end',{champion:{id:champ.id,name:champ.name,avatar:champ.avatar},totals:snap(r).players});
  r.state='lobby';push(r);
  try{const s=await pool.query('INSERT INTO sessions(room_code,champion_id) VALUES($1,$2) RETURNING id',[r.code,champ.id]);
    for(const l of log)for(const x of l.rows)await pool.query('INSERT INTO game_results(session_id,user_id,game,score,rank,points) VALUES($1,$2,$3,$4,$5,$6)',[s.rows[0].id,x.id,l.g,x.score,x.rank,x.points]);}
  catch(e){console.error('persist failed',e);}
}
migrate().then(() => server.listen(PORT, '0.0.0.0', () => {console.log('FaceOffParty listening on 0.0.0.0:', PORT);})).catch(e => {console.error(e);process.exit(1);});