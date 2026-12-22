'use strict';
const $=s=>document.querySelector(s),ui=$('#ui');
const GAMES={quickdraw:'Quick Draw',tapfrenzy:'Tap Frenzy',perfectfive:'Perfect Five',tab7:'Tab 7',fakeartist:'Fake Artist',balloonblast: 'Balloon Blast'};
const GAME_ICONS={quickdraw:'⚡',tapfrenzy:'👆',perfectfive:'🎯',tab7:'👏',fakeartist:'🎨',balloonblast: '🎈'};
const AV=['🦊','🐼','🐸','🦄','🐙','🐯','🦉','🐳','🐵','🦖','🐝','🐧'];
let selectedMode='online',socket=null,token='',uid='',playerName='',roomCode='',isHost=false;
const IDENTITY_KEY='faceoffparty.identity';
const ROOM_KEY='faceoffparty.room';

function loadIdentity(){
  try{
    const saved=JSON.parse(localStorage.getItem(IDENTITY_KEY)||'null');

    if(saved?.token&&saved?.uid&&saved?.name){
      token=saved.token;
      uid=saved.uid;
      playerName=saved.name;
    }
  }catch(e){
    console.warn('Could not restore player identity',e);
  }
}

function saveIdentity(){
  localStorage.setItem(IDENTITY_KEY,JSON.stringify({
    token,uid,name:playerName
  }));
}

function saveRoomCode(code){
  localStorage.setItem(ROOM_KEY,code);
}

function clearSavedRoom(){
  localStorage.removeItem(ROOM_KEY);
}
let roomSnapshot=null,qrData='',currentGame='',tapCount=0,gameLocked=false,gameTimer=null,holdStarted=0,holdInterval=null,showingFinal=false;
let tab7State=null,tab7ClockTimer=null,tab7ClockOffset=0,tab7Notice='',tab7LastFoulId='',tab7SubmittedTurnId=null,tab7NoticeTimer=null,tab7AudioContext=null;
function show(html){ui.innerHTML=html;ui.scrollTop=0;}
function toast(message){const el=$('#toast');if(el)el.textContent=message||'';}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function api(url,options={}){
  const response=await fetch(url,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
  let data={};try{data=await response.json();}catch{}
  if(!response.ok)throw new Error(data.error||`Request failed (${response.status})`);
  return data;
}
function landing(message=''){
  if(socket){socket.disconnect();socket=null;}
  show(`<div class="big">🎉</div><h1>FaceOffParty</h1>
  <p>Four fast party games. Everyone plays on their own device.</p>
  <div class="mode-grid">
    <button class="mode ${selectedMode==='online'?'selected':''}" onclick="chooseMode('online')"><span class="emoji">🌐</span><strong>Online</strong><small>Play from anywhere</small></button>
    <button class="mode ${selectedMode==='in-person'?'selected':''}" onclick="chooseMode('in-person')"><span class="emoji">🎉</span><strong>In-person</strong><small>Play together in one place</small></button>
  </div>
  <div class="panel">
    <h2>Create a room</h2>
    <input id="createName" maxlength="16" autocomplete="nickname" placeholder="Your player name">
    <div><button id="createBtn" onclick="createRoom()">Create room</button></div>
  </div>
  <div class="panel">
    <h2>Join a room</h2>
    <input id="joinName" maxlength="16" autocomplete="nickname" placeholder="Your player name">
    <input id="joinCode" maxlength="5" autocapitalize="characters" placeholder="5-character room code" value="${esc(new URLSearchParams(location.search).get('room')||'')}">
    <div><button onclick="joinRoom()">Join room</button></div>
  </div>
  <p id="toast" class="error">${esc(message)}</p>
  <p class="muted">Online and In-person use the same room-code system.</p>`);
}
function chooseMode(mode){selectedMode=mode;landing();}
function getName(id){return ($('#'+id)?.value||'').trim().slice(0,16);}
async function restoreIdentity(){
  if(!token||!uid||!playerName){
    throw new Error('No saved player identity.');
  }

  const data=await api('/api/auth/restore',{
    method:'POST',
    body:JSON.stringify({
      token,
      name:playerName
    })
  });

  token=data.token;
  uid=data.uid;
  playerName=data.name;

  saveIdentity();

  return data;
}

async function guest(name){
  if(!name)throw new Error('Please enter your player name.');

  // Reuse and renew the saved identity if the name is unchanged.
  if(token&&uid&&playerName===name){
    try{
      await restoreIdentity();
      return {token,uid,name:playerName};
    }catch(e){
      console.warn('Saved identity could not be restored. Creating a new one.',e);

      token='';
      uid='';
    }
  }

  const data=await api('/api/auth/guest',{
    method:'POST',
    body:JSON.stringify({name})
  });

  token=data.token;
  uid=data.uid;
  playerName=data.name;

  saveIdentity();

  return data;
}
function connectSocket(onConnected){
  if(typeof window.io!=='function')throw new Error('The multiplayer connection library did not load. Please refresh the page.');
  socket=io({auth:{token},transports:['websocket','polling'],reconnection:true,timeout:10000});
  socket.on('connect',()=>{toast('Connected');if(onConnected)onConnected();});
  socket.on('connect_error',err=>{toast('Connection error: '+(err.message||'Unable to connect'));});
  socket.on('disconnect',reason=>{if(roomSnapshot)toast('Disconnected. Reconnecting…');});
  socket.on('room:update',room=>{roomSnapshot=room;roomCode=room.code;isHost=room.hostId===uid;saveRoomCode(room.code);if(!showingFinal)renderLobby();});
  socket.on('room:kicked',()=>{clearSavedRoom();roomSnapshot=null;roomCode='';landing('The host removed you from this room.');});
  socket.on('game:intro',data=>gameIntro(data));
  socket.on('game:countdown',data=>gameCountdown(data));
  socket.on('qd:wait',()=>quickDrawWait());
  socket.on('qd:go',()=>quickDrawGo());
  socket.on('tf:start',data=>tapFrenzyStart(data));
  socket.on('pf:start',data=>perfectFiveStart(data));
  socket.on('tab7:update',data=>tab7Update(data));
  socket.on('tab7:event',data=>tab7Event(data));
  socket.on('fakeartist:start',data=>fakeArtistStart(data));
  socket.on('fakeartist:role',data=>fakeArtistRole(data));
  socket.on('fakeartist:topic', data => fakeArtistTopic(data));
  socket.on('fakeartist:topic-wait', data => fakeArtistTopicWait(data));
  socket.on('fakeartist:update',data=>fakeArtistUpdate(data));
  socket.on('fakeartist:turn',data=>fakeArtistTurn(data));
  socket.on('fakeartist:stroke-start',data=>fakeArtistStrokeStart(data));
  socket.on('fakeartist:stroke-points',data=>fakeArtistStrokePoints(data));
  socket.on('fakeartist:turn-ended',data=>fakeArtistTurnEnded(data));
  socket.on('fakeartist:round',data=>fakeArtistRound(data));
  socket.on('fakeartist:voting',data=>fakeArtistVoting(data));
  socket.on('fakeartist:tie-break',data=>fakeArtistTieBreak(data));
  socket.on('fakeartist:guess',data=>fakeArtistGuess(data));
  socket.on('fakeartist:judge',data=>fakeArtistJudge(data));
  socket.on('fakeartist:reveal',data=>fakeArtistReveal(data));
  socket.on('fakeartist:error',data=>fakeArtistError(data));
  socket.on('balloonblast:start', balloonBlastStart);
  socket.on('balloonblast:update', balloonBlastUpdate);
  socket.on('balloonblast:guess-result', balloonBlastGuessResult);
  socket.on('balloonblast:pop', balloonBlastPop);
  socket.on('balloonblast:error', balloonBlastError);
  socket.on('game:result',data=>gameResult(data));
  socket.on('session:end',data=>sessionEnd(data));
}
async function createRoom(){
  const btn=$('#createBtn');if(btn)btn.disabled=true;
  try{
    await guest(getName('createName'));
    const created=await api('/api/rooms',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({mode:selectedMode,maxPlayers:12})});
	roomCode=created.code;saveRoomCode(roomCode);qrData=created.qr;isHost=true;roomSnapshot=null;showingFinal=false;
    history.replaceState({},'',`/?room=${roomCode}`);
    show(`<div class="big">🎉</div><h1>Room created</h1><div class="code">${esc(roomCode)}</div><p>Share this code with everyone joining from their own device.</p>
      ${qrData?`<img class="qr" src="${qrData}" alt="Room QR code">`:''}
      <p class="muted">Mode: ${selectedMode==='online'?'Online':'In-person'}</p><div id="lobbyArea"><p>Connecting to your room…</p></div><p id="toast"></p>`);
    // The server automatically attaches the room creator's socket by guest user ID.
    // room:update will populate the live lobby.
	// The server automatically attaches the host using their guest user ID.
	connectSocket();
  }catch(e){landing(e.message);}
}
async function joinRoom(){
  const name=getName('joinName'),code=($('#joinCode')?.value||'').trim().toUpperCase();
  if(!name){toast('Please enter your player name.');return;}
  if(!/^[A-HJ-NP-Z2-9]{5}$/.test(code)){toast('Enter a valid 5-character room code.');return;}
  try{
    await guest(name);roomCode=code;saveRoomCode(roomCode);isHost=false;roomSnapshot=null;showingFinal=false;
    show(`<div class="big">🚪</div><h1>Joining room</h1><div class="code">${esc(code)}</div><p id="toast">Connecting…</p>`);
    connectSocket(()=>socket.emit('room:join',code,result=>{
      if(!result?.ok){landing(roomError(result?.error));return;}
      roomSnapshot=result.room;renderLobby();
    }));
    history.replaceState({},'',`/?room=${code}`);
  }catch(e){landing(e.message);}
}
function roomError(code){
  return ({not_found:'Room not found. Check the code and try again.',room_full:'This room is full.',in_progress:'This game has already started.',need_2_players:'At least two players are needed to start.',need_3_players:'At least three players are needed to start Fake Artist.',not_host:'Only the host can do that.'})[code]||'Unable to join this room.';
}

function renderLobby(){
  if(!roomSnapshot)return;

  const r=roomSnapshot;
  const players=r.players||[];

  // Always derive host status from the latest server snapshot.
  isHost=String(r.hostId)===String(uid);

  // Only connected players count toward starting a game.
  const onlineCount=players.filter(p=>p.online).length;

  const area=$('#lobbyArea');

  const body=`
    <div class="panel">
      <h2>Room ${esc(r.code)}</h2>

      <p>
        ${r.mode==='online'?'🌐 Online':'🎉 In-person'}
        · ${players.length}/${r.max} players
        · ${onlineCount} connected
      </p>

      <div class="players">
        ${players.map(p=>`
          <div class="player">
            <span>
              ${esc(p.avatar)} ${esc(p.name)}
              ${String(p.id)===String(r.hostId)?'👑':''}
            </span>
            <small>
              <span class="status ${p.online?'online':''}"></span>
              ${p.reconnecting?'Reconnecting…':p.online?'Connected':'Waiting'}
            </small>
          </div>
        `).join('')}
      </div>

      <p class="muted">
        ${onlineCount<2
          ?`Waiting for ${2-onlineCount} more connected player(s)…`
          :'The room is ready to start.'}
      </p>

      ${isHost?`
        <button
          onclick="startGame()"
          ${onlineCount<2?'disabled':''}>
          Start party
        </button>
      `:''}

      <button class="secondary" onclick="copyRoomCode()">
        Copy room code
      </button>

      <button class="secondary" onclick="leaveRoom()">
        Leave room
      </button>
    </div>
  `;

  if(area){
    area.innerHTML=body;
  }else{
    show(`
      <div class="big">🎉</div>
      <h1>Party lobby</h1>
      ${body}
      <p id="toast"></p>
    `);
  }
}

function copyRoomCode(){if(navigator.clipboard?.writeText)navigator.clipboard.writeText(roomCode).then(()=>toast('Room code copied!')).catch(()=>toast('Room code: '+roomCode));else toast('Room code: '+roomCode);}
function leaveRoom(){
  clearSavedRoom();

  const finish=()=>{
    if(socket){
      const oldSocket=socket;
      socket=null;
      oldSocket.disconnect();
    }

    roomSnapshot=null;
    roomCode='';
    isHost=false;

    history.replaceState({},'',location.pathname);
    landing();
  };

  if(socket?.connected&&roomCode){
    socket.emit('room:leave',result=>{
      if(!result?.ok){
        toast(roomError(result?.error));
        return;
      }

      finish();
    });
  }else{
    finish();
  }
}
function startGame(){
  if(!socket)return;
  socket.emit('room:start',result=>{if(!result?.ok)toast(roomError(result?.error));});
}
function gameIntro(data){
  clearInterval(tab7ClockTimer);
  tab7State=null;
  tab7SubmittedTurnId=null;
  currentGame=data?.game||'';gameLocked=false;clearInterval(gameTimer);clearInterval(holdInterval);
  const name=GAMES[currentGame]||'Party game';
  show(`<div class="big">${GAME_ICONS[currentGame]||'🎮'}</div><p>Get ready!</p><h1>${esc(name)}</h1><p>Everyone is playing on their own device.</p><div class="panel">Stay ready. The round is about to begin.</div><p id="toast"></p>`);
}
function gameCountdown(data){
  show(`<div class="big">${Number(data?.n)||'3'}</div><h2>${esc(GAMES[data?.game]||'Get ready')}</h2><p>Get ready to play!</p>`);
}
function gameResult(data){
  clearInterval(tab7ClockTimer);
  clearInterval(gameTimer);clearInterval(holdInterval);gameLocked=true;
  const rows=data?.results||[];
  const totals=data?.totals||[];
  const game=data?.game;
  
  if(game==='fakeartist'){fakeArtistResultScreen(data);return;}

  if(game==='tab7'&&!data?.tab7RevealDone){
    showTab7Reveal(data);
    return;
  }

  function performance(x){
    if(x.detail) return esc(x.detail);
    if(game==='tapfrenzy'){
      return `${Math.round(Number(x.score)/10)} taps`;
    }
    return 'Calculating result…';
  }

  show(`<h2>${esc(GAMES[game]||'Round')} results</h2>
    <table>
      ${rows.map(x=>`
        <tr>
          <td>
            ${Number(x.rank)}. ${esc(x.avatar||'')} ${esc(x.name)}
            <div class="muted">${performance(x)}</div>
          </td>
          <td>${game==='tab7'
		  ? `#${Number(x.rank)} · +${Number(x.points)} pts`
		  : `${Number(x.score)} (+${Number(x.points)})`
		}</td>
        </tr>
      `).join('')}
    </table>

    <h2>Overall standings</h2>
    <table>
      ${totals.slice().sort((a,b)=>b.total-a.total).map(x=>`
        <tr>
          <td>${esc(x.avatar||'')} ${esc(x.name)}</td>
          <td>${Number(x.total)} pts</td>
        </tr>
      `).join('')}
    </table>

    <p class="muted">Next round starting soon…</p>`);
}
function sessionEnd(data){
  clearInterval(tab7ClockTimer);
  showingFinal=true;clearInterval(gameTimer);clearInterval(holdInterval);gameLocked=true;
  const champ=data?.champion||{},totals=data?.totals||[];
  show(`<div class="big">👑</div><h1>Champion!</h1><h2>${esc(champ.avatar||'🏆')} ${esc(champ.name||'Winner')}</h2><p>Congratulations!</p>
    <h2>Final standings</h2><table>${totals.slice().sort((a,b)=>b.total-a.total).map(x=>`<tr><td>${esc(x.avatar||'')} ${esc(x.name)}</td><td>${Number(x.total)} pts</td></tr>`).join('')}</table>
    <p class="muted">The host can start another party from the lobby.</p><button onclick="returnToLobby()">Back to lobby</button>`);
}
function returnToLobby(){showingFinal=false;if(roomSnapshot)renderLobby();else landing();}
function initBackdrop(){
  try{
    const canvas=$('#c');const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(60,innerWidth/innerHeight,.1,100);cam.position.z=9;
    const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.setSize(innerWidth,innerHeight);
    const geo=[new THREE.TorusKnotGeometry(.7,.25,64,12),new THREE.IcosahedronGeometry(.9),new THREE.OctahedronGeometry(.9),new THREE.TorusGeometry(.8,.3,12,32)],objs=[];
    for(let i=0;i<14;i++){const m=new THREE.Mesh(geo[i%4],new THREE.MeshNormalMaterial());m.position.set((Math.random()-.5)*18,(Math.random()-.5)*11,-Math.random()*6);m.userData.s=.2+Math.random()*.6;scene.add(m);objs.push(m);}
    addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();});
    (function animate(){requestAnimationFrame(animate);objs.forEach(o=>{o.rotation.x+=.005*o.userData.s;o.rotation.y+=.008*o.userData.s;o.position.y+=Math.sin(Date.now()/1000*o.userData.s+o.id)*.004;});renderer.render(scene,cam);})();
  }catch(e){console.warn('3D background unavailable',e);}
}

initBackdrop();
loadIdentity();

const inviteCode=new URLSearchParams(location.search).get('room');
const savedRoom=localStorage.getItem(ROOM_KEY);

landing();

(async()=>{
  // Renew the saved identity before attempting socket reconnection.
  if(token&&uid&&playerName){
    try{
      await restoreIdentity();
    }catch(e){
      console.warn('Could not restore saved identity:',e);

      // Keep the saved player name so the player can create
      // a replacement identity without manually clearing storage.
      token='';
      uid='';
    }
  }

  if(token&&uid&&playerName&&savedRoom){

    roomCode=savedRoom.toUpperCase();
    showingFinal=false;

    show(`
      <div class="big">🔄</div>
      <h1>Rejoining room</h1>
      <div class="code">${esc(roomCode)}</div>
      <p>Restoring your player identity...</p>
      <div id="lobbyArea"><p>Connecting...</p></div>
      <p id="toast"></p>
    `);

    connectSocket(()=>{
      socket.emit('room:join',roomCode,result=>{

        if(!result?.ok){
          clearSavedRoom();
          roomSnapshot=null;
          roomCode='';
          landing(roomError(result?.error));
          return;
        }

        roomSnapshot=result.room;
        isHost=result.room.hostId===uid;
        renderLobby();
      });
    });

  }else if(inviteCode){

    $('#joinCode').value=inviteCode.toUpperCase();
    $('#joinName').value=playerName||'';
    $('#joinName').focus();

  }
})();