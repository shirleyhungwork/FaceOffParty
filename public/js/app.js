'use strict';

/* Prevent accidental browser zoom on desktop.
Mobile zoom and mobile gestures remain unchanged. */
if (window.matchMedia('(min-width: 701px)').matches) {
  // Prevent Ctrl + mouse wheel and trackpad pinch zoom.
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
    }
  }, { passive: false, capture: true });

  // Prevent accidental Ctrl/Cmd + Plus, Minus or 0 zoom shortcuts.
  window.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey)) return;

    const key = event.key;

    if (
      key === '+' ||
      key === '-' ||
      key === '=' ||
      key === '0' ||
      key === '_' ||
      event.code === 'NumpadAdd' ||
      event.code === 'NumpadSubtract'
    ) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  // Prevent Safari trackpad gesture zoom.
  window.addEventListener('gesturestart', event => {
    event.preventDefault();
  }, { passive: false });

  window.addEventListener('gesturechange', event => {
    event.preventDefault();
  }, { passive: false });
}
  
const $=s=>document.querySelector(s),ui=$('#ui');

// ===================================
// FaceOffParty music
// ===================================
let partyAudioWasPlayingWhenHidden = false;

/* ===================================
   FaceOffParty Jelly Sound Effects
=================================== */
let partySfxContext = null;

function partySfx(name) {
  if (!partyMusicEnabled) return;

  try {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return;

    if (!partySfxContext) {
      partySfxContext = new AudioContextClass();
    }

    const ctx = partySfxContext;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    function tone(freq, duration, volume, type = 'sine', endFreq = null, delay = 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);

      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(1, endFreq),
          now + delay + duration
        );
      }

      gain.gain.setValueAtTime(0.001, now + delay);
      gain.gain.exponentialRampToValueAtTime(
        volume ,
        now + delay + 0.015
      );
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + delay + duration
      );

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.025);
    }

    switch (name) {
      case 'countdown':
        tone(660, 0.12, 0.12, 'sine');
        break;

      case 'tap':
        tone(520, 0.09, 0.13, 'sine', 760);
        tone(920, 0.07, 0.045, 'sine', 620, 0.035);
        break;

      case 'go':
        tone(520, 0.16, 0.13, 'sine');
        tone(780, 0.22, 0.15, 'sine', 1040, 0.10);
        break;

      case 'foul':
        tone(250, 0.22, 0.16, 'triangle', 110);
        tone(170, 0.20, 0.10, 'sine', 90, 0.12);
        break;

      case 'success':
        tone(660, 0.12, 0.13, 'sine');
        tone(880, 0.14, 0.14, 'sine', null, 0.10);
        tone(1046, 0.20, 0.13, 'sine', null, 0.20);
        break;

      case 'green':
        tone(660, 0.14, 0.11, 'sine');
        tone(880, 0.20, 0.13, 'sine', null, 0.10);
        break;

      case 'yellow':
        tone(620, 0.20, 0.13, 'triangle');
        tone(620, 0.20, 0.10, 'triangle', null, 0.24);
        break;

      case 'red':
        tone(390, 0.25, 0.14, 'triangle', 260);
        break;

      case 'caught':
        tone(440, 0.13, 0.13, 'sine', 300);
        tone(300, 0.20, 0.12, 'triangle', 180, 0.12);
        break;
    }
  } catch (error) {
    console.warn('Sound effect unavailable:', error);
  }
}


// ===================================
// FaceOffParty Chill & Cheerful Background Music
// ===================================
let partyMusicAudio = null;
let partyMusicTimer = null;
let partyMusicEnabled =
  localStorage.getItem('faceoffparty.music') !== 'off';

let partyMusicGame = '';
const PARTY_MUSIC_NORMAL_VOLUME = 0.22;
const PARTY_MUSIC_GAME_VOLUME = 0.11;

function partyMusicApplyVolume() {
  if (!partyMusicAudio) return;

  const inMiniGame =
    Boolean(partyMusicGame) &&
    partyMusicGame !== 'pianorush';

  partyMusicAudio.volume = inMiniGame
    ? PARTY_MUSIC_GAME_VOLUME
    : PARTY_MUSIC_NORMAL_VOLUME;
}

let partyMusicCountdownTimer = null;
let partyMusicCountingDown = false;

function partyMusicSetup() {
  if (partyMusicAudio) return;

  partyMusicAudio = new Audio('/audio/background-music.wav');
  partyMusicAudio.loop = true;
  partyMusicAudio.preload = 'auto';
  partyMusicApplyVolume();

  partyMusicAudio.addEventListener('error', () => {
    console.warn('Could not load FaceOffParty background music.');
  });
}

function partyMusicUpdateButton() {
  const button = document.querySelector('#partyMusicToggle');
  if (!button) return;

  button.textContent = partyMusicEnabled
    ? '🎵 Music ON'
    : '🔇 Music OFF';
}

async function partyMusicStart() {

  if (
    document.hidden ||
    !partyMusicEnabled ||
    partyMusicGame === 'pianorush' ||
    partyMusicCountingDown
  ) {
    return;
  }

  try {
    partyMusicSetup();

    if (!partyMusicAudio) return;

    partyMusicApplyVolume();

    if (partyMusicAudio.paused) {
      await partyMusicAudio.play();
    }
  } catch (error) {
    // Playback may be blocked until the next user interaction.
    if (error.name !== 'NotAllowedError') {
      console.warn('Background music playback failed:', error);
    }
  }
}



function partyMusicPauseForCountdown() {
  partyMusicCountingDown = true;

  if (partyMusicCountdownTimer) {
    clearTimeout(partyMusicCountdownTimer);
    partyMusicCountdownTimer = null;
  }

  if (partyMusicTimer) {
    clearInterval(partyMusicTimer);
    partyMusicTimer = null;
  }

  // Pause the actual HTML audio element.
  if (partyMusicAudio) {
    partyMusicAudio.pause();
  }

  // Resume after the countdown only when music is enabled.
  partyMusicCountdownTimer = setTimeout(() => {
    partyMusicCountdownTimer = null;
    partyMusicCountingDown = false;

    if (
      partyMusicEnabled &&
      partyMusicGame !== 'pianorush'
    ) {
      partyMusicStart();
    }
  }, 1300);
}

function partyMusicStop() {
  if (partyMusicCountdownTimer) {
    clearTimeout(partyMusicCountdownTimer);
    partyMusicCountdownTimer = null;
  }

  partyMusicCountingDown = false;

  if (partyMusicTimer) {
    clearInterval(partyMusicTimer);
    partyMusicTimer = null;
  }

  // No AudioContext is used by the background music.
  if (partyMusicAudio) {
    partyMusicAudio.pause();
  }
}


function partyMusicSetGame(game = '') {
  partyMusicGame = game;
  partyMusicApplyVolume();

  if (
    game === 'pianorush' ||
    !partyMusicEnabled
  ) {
    partyMusicStop();
  } else {
    partyMusicStart();
  }
}

function partyMusicToggle() {
  partyMusicEnabled = !partyMusicEnabled;

  localStorage.setItem(
    'faceoffparty.music',
    partyMusicEnabled ? 'on' : 'off'
  );

  partyMusicUpdateButton();

  if (partyMusicEnabled) {
    partyMusicStart();
  } else {
    partyMusicStop();
  }
}

function partyMusicInit() {
  partyMusicSetup();

  const button = document.createElement('button');

  button.id = 'partyMusicToggle';
  button.type = 'button';
  button.onclick = partyMusicToggle;

  Object.assign(button.style, {
    position: 'fixed',
    right: '14px',
    bottom: '14px',
    zIndex: '9999',
    border: '2px solid rgba(255,255,255,.7)',
    borderRadius: '22px',
    padding: '10px 15px',
    background: '#ff8fba',
    color: 'white',
    fontFamily: 'Fredoka, sans-serif',
    fontSize: '14px',
    fontWeight: '700',
    boxShadow: '0 4px 0 #d85d91',
    cursor: 'pointer'
  });

  document.body.appendChild(button);
  partyMusicUpdateButton();

  // Start audio after the browser receives a user interaction.
  document.addEventListener('pointerdown', () => {
    if (
      partyMusicEnabled &&
      partyMusicGame !== 'pianorush'
    ) {
      partyMusicStart();
    }
  });

  document.addEventListener('keydown', () => {
    if (
      partyMusicEnabled &&
      partyMusicGame !== 'pianorush'
    ) {
      partyMusicStart();
    }
  });

  // Soft jelly click sound for all enabled buttons.
  document.addEventListener('click', event => {
    const button = event.target.closest('button');

    if (!button || button.disabled) return;

    partySfx('tap');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      partyAudioWasPlayingWhenHidden =
        !!partyMusicAudio &&
        !partyMusicAudio.paused &&
        partyMusicEnabled &&
        partyMusicGame !== 'pianorush';
  
      if (partyMusicAudio) {
        partyMusicAudio.pause();
      }
  
      if (partySfxContext?.state === 'running') {
        partySfxContext.suspend().catch(() => {});
      }
  
      return;
    }
  
    if (partyAudioWasPlayingWhenHidden) {
      partyMusicStart();
    }
  
    partyAudioWasPlayingWhenHidden = false;
  });
}

// ===================================
// Define Game
// ===================================

const GAMES={quickdraw:'Quick Draw',tapfrenzy:'Tap Frenzy',perfectfive:'Perfect Five',tab7:'Tab 7',fakeartist:'Fake Artist',balloonblast:'Balloon Blast',redlightrun:'Red Light Run',mastermind:'Master Mind',colorpanic:'Color Panic',pianorush:'Piano Rush',};
const GAME_ICONS={quickdraw:'⚡',tapfrenzy:'👆',perfectfive:'🎯',tab7:'👏',fakeartist:'🎨',balloonblast:'🎈',redlightrun:'🚦',mastermind:'🧠',colorpanic:'🌈',pianorush:'🎹'};
const AV=['🦊','🐼','🐸','🦄','🐙','🐯','🦉','🐳','🐵','🦖','🐝','🐧'];
let selectedMode='online',socket=null,token='',uid='',playerName='',roomCode='',isHost=false;
const IDENTITY_KEY='faceoffparty.identity';
const ROOM_KEY='faceoffparty.room';
let isVisitor=false;
let visitorRegistrationPending=false;
let gameReadyPlayers=[];
let gameReadySubmitted=false;
let gameReadySubmitting=false;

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


let roomSnapshot=null,qrData='',currentGame='',tapCount=0,gameLocked=false,gameTimer=null,holdStarted=0,holdInterval=null,showingFinal=false,visitorNameDraft='',visitorNameError='';
let tab7State=null,tab7ClockTimer=null,tab7ClockOffset=0,tab7Notice='',tab7LastFoulId='',tab7SubmittedTurnId=null,tab7NoticeTimer=null,tab7AudioContext=null;
let tab7DemoNumber=6,tab7DemoTurn='alex';


function show(html){
  ui.classList.remove('lobby-screen','landing-screen');
  ui.innerHTML=html;
  ui.scrollTop=0;

  // Keep the home button available on every room/game screen.
  if (socket && roomCode && roomSnapshot) {
    const homeButton = document.createElement('button');

    homeButton.type = 'button';
    homeButton.className = 'room-home-button';
    homeButton.setAttribute('aria-label', 'Return to home');
    homeButton.setAttribute('title', 'Return to home');
    homeButton.textContent = '⌂';
    homeButton.onclick = returnHomeFromRoom;

    document.body.appendChild(homeButton);
  }

  document.querySelectorAll('.room-home-button').forEach((button, index) => {
    if (index > 0) button.remove();
  });
}



function toast(message){
  const el=$('#toast');
  if(el)el.textContent=message||'';
}

function jellyDialog(message, {
  title='Are you sure?',
  confirmText='Yes, continue',
  cancelText='Cancel',
  showCancel=true,
  danger=false
}={}){
  return new Promise(resolve=>{
    document.querySelector('.jelly-dialog-overlay')?.remove();

    const overlay=document.createElement('div');
    overlay.className='jelly-dialog-overlay';

    overlay.innerHTML=`
      <div class="jelly-dialog" role="dialog"
           aria-modal="true" aria-labelledby="jellyDialogTitle">
        <div class="jelly-dialog-icon">
          ${danger?'⚠️':'💗'}
        </div>
        <h2 id="jellyDialogTitle">${esc(title)}</h2>
        <p>${esc(message)}</p>
        <div class="jelly-dialog-actions">
          ${showCancel?`
            <button type="button"
              class="jelly-dialog-cancel">
              ${esc(cancelText)}
            </button>
          `:''}
          <button type="button"
            class="jelly-dialog-confirm ${danger?'danger':''}">
            ${esc(confirmText)}
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const finish=value=>{
      overlay.remove();
      resolve(value);
    };

    overlay.querySelector('.jelly-dialog-confirm')
      .addEventListener('click',()=>finish(true));

    overlay.querySelector('.jelly-dialog-cancel')
      ?.addEventListener('click',()=>finish(false));

    overlay.addEventListener('click',event=>{
      if(event.target===overlay)finish(false);
    });

    const onKeyDown=event=>{
      if(event.key==='Escape'){
        finish(false);
        document.removeEventListener('keydown',onKeyDown);
      }
    };

    document.addEventListener('keydown',onKeyDown);

    overlay.querySelector('.jelly-dialog-confirm').focus();
  });
}

function jellyConfirm(message,options={}){
  return jellyDialog(message,{
    ...options,
    showCancel:true
  });
}

function jellyAlert(message,title='Notice'){
  return jellyDialog(message,{
    title,
    confirmText:'Got it!',
    showCancel:false
  });
}



function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}


function jellyAvatar(player, rank=0, roster=null){
  const identity=String(player?.id||player?.name||'player');
  const players=roster||roomSnapshot?.players||[];

  // Assign colors by player position, not by a hash that can collide.
  let index=players.findIndex(
    p=>String(p.id)===String(player?.id)
  );

  // Fallback for players not present in the current roster.
  if(index<0){
    let hash=0;
    for(let i=0;i<identity.length;i++){
      hash=(hash*31+identity.charCodeAt(i))>>>0;
    }
    index=hash%360;
  }

  const hue=(18+index*137.508)%360;
  const safeRank=Math.max(0,Math.min(3,Number(rank)||0));

  return `
    <span
      class="jelly-avatar jelly-rank-${safeRank}"
      style="--jelly-hue:${hue}"
      role="img"
      aria-label="Jelly player">
      <span class="jelly-eyes">
        <i class="jelly-eye"></i>
        <i class="jelly-eye"></i>
      </span>
    </span>
  `;
}


async function api(url,options={}){
  const response=await fetch(url,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
  let data={};try{data=await response.json();}catch{}
  if(!response.ok)throw new Error(data.error||`Request failed (${response.status})`);
  return data;
}


async function restoreIdentity(){
  if(!token) throw new Error('No saved identity.');

  const restored=await api('/api/auth/restore',{
    method:'POST',
    body:JSON.stringify({
      token,
      name:playerName
    })
  });

  token=restored.token;
  uid=restored.uid;
  playerName=restored.name;

  saveIdentity();

  return restored;
}


async function guest(name){
  if(!name)throw new Error('Please enter your player name.');

  // Reuse the saved identity if the name is unchanged.
  if(token&&uid&&playerName===name){
    try{
      await restoreIdentity();
      return {token,uid,name:playerName};
    }catch(e){
      console.warn('Saved identity could not be restored.',e);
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
  if(typeof window.io!=='function'){
    throw new Error('The multiplayer connection library did not load. Please refresh the page.');
  }

  socket=io({
    auth:{token},
    transports:['websocket','polling'],
    reconnection:true,
    timeout:10000
  });

  socket.on('connect',()=>{
    toast('Connected');
    if(onConnected)onConnected();
  });

  socket.on('connect_error',err=>{
    toast('Connection error: '+(err.message||'Unable to connect'));
  });

  socket.on('disconnect',reason=>{
    if(roomSnapshot)toast('Disconnected. Reconnecting…');
  });
  
  
  socket.on('room:update',room=>{
    roomSnapshot=room;
    roomCode=room.code;

    isHost=!isVisitor&&room.hostId===uid;

    if(!isVisitor)saveRoomCode(room.code);

    if(showingFinal)return;

        // Reset the start lock as soon as the server returns to the lobby,
    // even while the final-results screen is still being displayed.
    if(room.state==='lobby'){
      startRequestPending = false;

      gameReadySubmitted = false;
      gameReadySubmitting = false;
      gameReadyPlayers = [];

      if(showingFinal)return;

      renderLobby();
      return;
    }

    if(showingFinal)return;

    if(room.state==='playing'){
      if(room.activeGame){
        // Fallback in case the game:intro event was missed.
        if(currentGame!==room.activeGame){
          gameIntro({game:room.activeGame});
        }
      }else if($('#ui')?.classList.contains('lobby-screen')){
        show(`
          <div class="big">🎮</div>
          <h2>Party started!</h2>
          <p>Waiting for the next game...</p>
        `);
      }
    }
  });


  socket.on('room:kicked',()=>{
    clearSavedRoom();
    roomSnapshot=null;
    roomCode='';
    landing('The host removed you from this room.');
  });

  socket.on('room:cancelled',()=>{
    goHome('The host cancelled this party.');
  });

  socket.on('session:choose-game',data=>{
    const games=Array.isArray(data?.games)?data.games:[];
    const round=Number(data?.round)||1;
    const total=Number(data?.total)||1;

    if(isHost){
      renderHostGameSelection(games,round,total);
    }else{
      show(`
        <div class="big">🎮</div>
        <h1>Choosing the next game</h1>
        <p>Game ${round} of ${total}</p>
        <p>The host is choosing. Please wait...</p>
      `);
    }
  });

  socket.on('session:game-selected',data=>{
    const game=data?.game;
    const name=GAMES[game]||'Next game';

    show(`
      <div class="big">${GAME_ICONS[game]||'🎮'}</div>
      <h1>${esc(name)} selected!</h1>
      <p>Game ${Number(data?.round)||1} of ${Number(data?.total)||1}</p>
      <p>Preparing the game...</p>
    `);
  });

  socket.on('game:intro',data=>gameIntro(data));

  socket.on('game:ready-check',data=>{
    if(data.game!==currentGame)return;

    gameReadyPlayers=(data.players||[]).map(p=>({
      ...p,
      online:true,
      ready:false,
      waiting:false
    }));

    renderGameReadyStatus();
  });

  socket.on('game:ready-update',data=>{
    if(data.game!==currentGame)return;

    gameReadyPlayers=data.players||[];
    renderGameReadyStatus();
  });
  
  socket.on('game:ready-start',data=>{
    if(data.game!==currentGame)return;

    gameLocked=true;

    // Remove the instruction/demo screen immediately.
    show(`
      <div class="big">${GAME_ICONS[currentGame]||'🎮'}</div>
      <h2>Everyone is ready!</h2>
      <p>Starting game...</p>
    `);
  });

  socket.on('game:countdown',data=>gameCountdown(data));
  socket.on('qd:wait',()=>quickDrawWait());
  socket.on('qd:go',()=>quickDrawGo());
  socket.on('qd:foul', () => {
    partySfx('foul');
    qdFouled = true;
    gameLocked = true;
  
    const pad = document.querySelector('#gamePad');
    const toast = document.querySelector('#toast');
  
    if (pad) {
      pad.classList.remove('qd-go', 'qd-recorded');
      pad.classList.add('qd-foul');
  
      pad.innerHTML = `
        <span class="qd-pad-icon">💥</span>
        <strong>FOUL!</strong>
        <small>False start!</small>
      `;
    }
  
    if (toast) {
      toast.textContent = 'You jumped the gun! No second attempt.';
    }
  });

  socket.on('tf:start',data=>tapFrenzyStart(data));
  socket.on('pf:start',data=>perfectFiveStart(data));
  socket.on('tab7:update',data=>tab7Update(data));
  socket.on('tab7:event',data=>tab7Event(data));
  socket.on('fakeartist:start',data=>fakeArtistStart(data));
  socket.on('fakeartist:role',data=>fakeArtistRole(data));
  socket.on('fakeartist:topic',data=>fakeArtistTopic(data));
  socket.on('fakeartist:topic-wait',data=>fakeArtistTopicWait(data));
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
  socket.on('fakeartist:guess-submitted', data => faGuessSubmitted(data));

  socket.on('balloonblast:start',balloonBlastStart);
  socket.on('balloonblast:update',balloonBlastUpdate);
  socket.on('balloonblast:guess-result',balloonBlastGuessResult);
  socket.on('balloonblast:pop',balloonBlastPop);
  socket.on('balloonblast:error', data => balloonBlastError(data));

  socket.on('redlightrun:start', redLightRunStart);
  socket.on('redlightrun:update', redLightRunUpdate);
  socket.on('redlightrun:caught', redLightRunCaught);
  socket.on('redlightrun:error', redLightRunError);

  socket.on('mastermind:start', mastermindStart);
  socket.on('mastermind:update', mastermindUpdate);
  socket.on('mastermind:reveal', mastermindReveal);
  socket.on('mastermind:error', mastermindError);
  socket.on('mastermind:secret', mastermindSecret);

  socket.on('colorpanic:countdown', data => colorPanicCountdown(data));
  socket.on('colorpanic:start', data => colorPanicStart(data));
  socket.on('colorpanic:question', data => colorPanicQuestion(data));
  socket.on('colorpanic:answer-result', data => colorPanicAnswerResult(data));

  socket.on('pianorush:countdown', data => pianoRushCountdown(data));
  socket.on('pianorush:start', data => pianoRushStart(data));
  socket.on('pianorush:note', data => pianoRushNote(data));
  socket.on('pianorush:hit', data => pianoRushHit(data));
  socket.on('pianorush:miss', data => pianoRushMiss(data));

  socket.on('game:result',data=>gameResult(data));
  socket.on('session:end',data=>sessionEnd(data));
}


function renderHostGameSelection(games,round,total){
  const available=games.filter(game=>GAMES[game]);

  show(`
    <div class="big">🎮</div>
    <h1>Choose the Next Game</h1>
    <p>Game ${round} of ${total}</p>
    <p>Select a game for everyone to play.</p>

    <div class="panel">
      ${available.map(game=>`
        <button
          class="big-button"
          onclick="chooseSessionGame('${game}')">
          ${GAME_ICONS[game]||'🎮'}
          ${esc(GAMES[game])}
        </button>
      `).join('')}
    </div>

    <p id="gameSelectionStatus" class="muted"></p>
  `);

  if(available.length===0){
    const status=$('#gameSelectionStatus');
    if(status)status.textContent='No games are currently available.';
  }
}


function chooseSessionGame(game){
  if(!socket?.connected||!isHost)return;

  const status=$('#gameSelectionStatus');
  if(status)status.textContent='Selecting game...';

  document.querySelectorAll('.panel button').forEach(button=>{
    button.disabled=true;
  });

  socket.emit('session:choose-game',game,result=>{
    if(!result?.ok){
      if(status){
        status.textContent=
          result?.error==='not_host'
            ?'Only the host can choose the game.'
            :'Could not select this game. Please try again.';
      }

      document.querySelectorAll('.panel button').forEach(button=>{
        button.disabled=false;
      });
    }
  });
}


async function createRoom(){
  const btn=$('#createBtn');
  const name=$('#createName')?.value.trim()||'';

  if(!name){
    toast('Please enter your name.');
    return;
  }

  const requestedCount=Number($('#gameCount')?.value||6);

  if(
    !Number.isInteger(requestedCount)||
    requestedCount<1||
    requestedCount>20
  ){
    toast('Choose between 1 and 20 games.');
    return;
  }

  const selectionChoice=
    $('input[name="gameSelectionMode"]:checked');

  const gameSelectionMode=
    selectionChoice?.value==='manual'
      ? 'manual'
      : 'random';

  const shareChoice = document.querySelector(
    'input[name="shareScreen"]:checked'
  );
  const shareScreen = shareChoice
    ? shareChoice.value === 'yes'
    : false;

  if(btn)btn.disabled=true;

  try{
    await guest(name);

    const created=await api('/api/rooms',{
      method:'POST',
      headers:{Authorization:'Bearer '+token},
      body:JSON.stringify({
        mode:'online',
        maxPlayers:12,
        shareScreen,
        gameCount:requestedCount,
        gameSelectionMode
      })
    });

    roomCode=created.code;
    saveRoomCode(roomCode);
    qrData=created.qr;
    isHost=true;
    roomSnapshot=null;
    showingFinal=false;

    history.replaceState({},'',`/?room=${roomCode}`);

    show(`
      <div class="big">🎉</div>
      <h1>Party created!</h1>
      <div class="code">${esc(roomCode)}</div>
      <p>Share this code with everyone joining.</p>
      ${qrData?`<img class="qr" src="${qrData}" alt="Room QR code">`:''}
      <div id="lobbyArea">
        <p>Connecting to your party…</p>
      </div>
      <p id="toast"></p>
    `);

    isVisitor=false;

    connectSocket(()=>{
      socket.emit('room:join',roomCode,result=>{
        if(!result?.ok){
          toast('Could not enter your party: '+roomError(result?.error));
          return;
        }

        roomSnapshot=result.room;
        isHost=true;
        renderLobby();
      });
    });

  }catch(e){
    console.error('Create party failed:',e);

    if(btn)btn.disabled=false;

    toast(
      'Could not create party: '+
      (e.message||'Unknown error')
    );
  }
}


async function joinRoom(inviteCode=''){
  const code=String(
    inviteCode||$('#joinCode')?.value||''
  ).trim().toUpperCase().replace(/[\s-]/g,'');

  if(!/^[A-HJ-NP-Z2-9]{5}$/.test(code)){
    toast('Enter a valid 5-character room code.');
    return;
  }

  try{
    roomCode=code;
    roomSnapshot=null;
    showingFinal=false;
    isHost=false;

    // Connect as a visitor, not as a registered player.
    const savedToken=token;
    token='';

    show(`
      <div class="big">🚪</div>
      <h1>Entering party lobby</h1>
      <div class="code">${esc(code)}</div>
      <p id="toast">Connecting…</p>
    `);

    isVisitor=true;

    connectSocket(()=>{
      socket.emit('room:visit',code,result=>{
        if(!result?.ok){
          socket.disconnect();
          socket=null;
          token=savedToken;
          roomCode='';
          landing(roomError(result?.error));
          return;
        }

        roomSnapshot=result.room;
        isHost=false;
        history.replaceState({},'',`/?room=${code}`);
        renderLobby();
      });
    });

    // Restore the saved token for later authenticated actions.
    token=savedToken;

  }catch(e){
    landing(e.message);
  }
}


function returnToVisitorLobby(message=''){
  if(socket){
    socket.disconnect();
    socket=null;
  }

  isVisitor=true;

  const savedToken=token;
  token='';

  connectSocket(()=>{
    socket.emit('room:visit',roomCode,result=>{
      if(!result?.ok){
        token=savedToken;
        landing(roomError(result?.error));
        return;
      }

      roomSnapshot=result.room;
      token=savedToken;
      renderLobby(message);
    });
  });

  token=savedToken;
}



let startRequestPending = false;

function startGame(){
  if(!socket || startRequestPending) return;

  startRequestPending = true;

  const btn = document.querySelector(
    '.lobby-main button[onclick="startGame()"]'
  );

  if(btn){
    btn.disabled = true;
    btn.textContent = 'Starting...';
  }

  socket.emit('room:start', result => {
    if(!result?.ok){
      startRequestPending = false;

      if(roomSnapshot?.state === 'lobby'){
        renderLobby();
      }

      toast(roomError(result?.error));
      return;
    }

    // Replace the old lobby screen immediately.
    show(`
      <div class="big">🎮</div>
      <h1>Starting Party!</h1>
      <p>Preparing the first game...</p>
      <p class="muted">Please wait.</p>
    `);
  });
}


function toggleReady(){
  if(!socket||!roomSnapshot)return;

  const me=roomSnapshot.players.find(p=>p.id===uid);
  if(!me)return;

  socket.emit('room:ready',!me.ready,result=>{
    if(!result?.ok){
      toast(roomError(result?.error));
    }
  });
}



async function kickPlayer(id){
  if(!socket||!isHost)return;

  const confirmed=await jellyConfirm(
    'Remove this player from the party?',
    {
      title:'Remove Player?',
      confirmText:'Remove Player',
      danger:true
    }
  );

  if(!confirmed)return;

  socket.emit('room:kick',id);
}


async function cancelRoom(){
  if(!socket||!isHost)return;

  const confirmed=await jellyConfirm(
    'Everyone will be removed from this party. This cannot be undone.',
    {
      title:'Cancel Party?',
      confirmText:'Yes, Cancel Party',
      danger:true
    }
  );

  if(!confirmed)return;

  socket.emit('room:cancel',result=>{
    if(!result?.ok){
      toast(roomError(result?.error));
    }

    if(result?.ok){
      goHome('Party cancelled.');
    }
  });
}

async function returnHomeFromRoom() {
  if (!socket) {
    goHome();
    return;
  }

  if (isHost) {
    const confirmed = await jellyConfirm(
      'The current game will stop and everyone will return home.',
      {
        title: 'Cancel this party?',
        confirmText: 'Cancel Party',
        danger: true
      }
    );

    if (!confirmed) return;

    socket.emit('room:cancel', result => {
      if (!result?.ok) {
        toast(roomError(result?.error));
        return;
      }

      goHome('Party cancelled.');
    });

    return;
  }

  const confirmed = await jellyConfirm(
    'You will leave this party. Your current game progress may be lost.',
    {
      title: 'Leave this party?',
      confirmText: 'Return Home',
      danger: true
    }
  );

  if (!confirmed) return;

  socket.emit('room:leave', result => {
    if (!result?.ok) {
      toast(roomError(result?.error));
      return;
    }

    goHome('You left the party.');
  });
}


function leaveRoom(){
  if(!socket)return;

  socket.emit('room:leave',result=>{
    if(!result?.ok){
      toast(roomError(result?.error));
      return;
    }

    clearSavedRoom();
    roomSnapshot=null;
    roomCode='';
    isHost=false;
    isVisitor=false;
    socket.disconnect();
    socket=null;
    landing('You left the party.');
  });
}


async function copyInviteLink(){
  const link=`${location.origin}/?room=${roomCode}`;

  try{
    await navigator.clipboard.writeText(link);
    toast('Invitation link copied!');
  }catch(e){
    const field=$('#inviteLink');
    if(field){
      field.focus();
      field.select();
      toast('Copy the selected invitation link.');
    }
  }
}


async function shareRoom(){
  const inviteLink=`${location.origin}/?room=${roomCode}`;

  if(navigator.share){
    try{
      await navigator.share({
        title:'Join my FaceOffParty!',
        text:`Join my party! Room code: ${roomCode}`,
        url:inviteLink
      });
    }catch(err){
      if(err.name!=='AbortError'){
        copyInviteLink();
      }
    }
  }else{
    copyInviteLink();
  }
}


function startVisitorRegistration(){
  const name=$('#visitorName')?.value.trim().replace(/\s+/g,' ')||'';

  if(!name){
    visitorNameError='Please enter your name.';
    renderLobby();
    return;
  }

  visitorNameDraft=name;
  visitorNameError='';
  joinAsPlayer();
}


async function joinAsPlayer(){
  const name=visitorNameDraft;

  if(!name)return;

  visitorRegistrationPending=true;
  renderLobby();

  try{
    await guest(name);

    // Replace the visitor socket with an authenticated socket.
    if(socket){
      socket.disconnect();
      socket=null;
    }

    isVisitor=false;

    connectSocket(()=>{
      socket.emit('room:join',roomCode,result=>{
        if(!result?.ok){
          if(result?.error==='duplicate_name'){
            return reconnectVisitor(
              'That name is already taken. Please choose another.'
            );
          }

          if(result?.error==='in_progress'){
            // Do not downgrade an authenticated returning player
            // to a visitor just because the room is playing.
            show(`
              <div class="big">🔄</div>
              <h2>Reconnecting to your game...</h2>
              <p>Your player identity could not be matched.</p>
            `);
            return;
          }

          return reconnectVisitor(roomError(result?.error));
        }

        visitorRegistrationPending=false;
        visitorNameError='';
        roomSnapshot=result.room;
        isHost=result.room.hostId===uid;
        saveRoomCode(roomCode);

        // A reconnect during gameplay must not replace the game screen.
        if(result.room.state==='lobby'){
          renderLobby();
        }else{
          requestGameResume();
        }
      });
    });


  }catch(e){
    visitorRegistrationPending=false;
    visitorNameError=e.message||'Unable to register your name.';
    renderLobby();
  }
}


function reconnectVisitor(message){
  visitorRegistrationPending=false;

  if(socket){
    socket.disconnect();
    socket=null;
  }

  visitorNameError=message;
  isVisitor=true;

  const savedToken=token;
  token='';

  connectSocket(()=>{
    socket.emit('room:visit',roomCode,result=>{
      token=savedToken;

      if(!result?.ok){
        landing(roomError(result?.error));
        return;
      }

      roomSnapshot=result.room;
      isHost=false;
      renderLobby();
    });
  });

  token=savedToken;
}


function renderLobby(){
  if(!roomSnapshot)return;

  const players=roomSnapshot.players||[];
  const me=players.find(p=>p.id===uid);
  const inviteLink=`${location.origin}/?room=${roomCode}`;

  show(`
    <div class="big">🎉</div>
    <h1>Party Lobby</h1>
    <div class="code">${esc(roomCode)}</div>

    <div class="lobby-mobile-share">
      <button onclick="shareRoom()">
        Share Party Invitation
      </button>
    </div>

    <div class="lobby-layout">
      <div class="lobby-main">

        ${isVisitor?`
          <div class="panel">
            ${visitorRegistrationPending?`
              <h2>Connecting...</h2>
            `:`
              <h2>Join the Party</h2>

              <input id="visitorName"
                maxlength="16"
                autocomplete="nickname"
                placeholder="Enter your name"
                value="${esc(visitorNameDraft)}"
                onkeydown="if(event.key==='Enter')startVisitorRegistration()">

              <button id="visitorReadyBtn"
                onclick="startVisitorRegistration()">
                Ready
              </button>

              <p id="nameError" class="error">
                ${esc(visitorNameError)}
              </p>
            `}
          </div>
        `:`
          <div class="panel">
            <h2>Your Status</h2>

            <p>
              ${me?.ready?'You are Ready ✓':'You are Not Ready'}
            </p>

            ${!isHost?`
              <button onclick="toggleReady()">
                ${me?.ready?'Not Ready':'Ready'}
              </button>
            `:''}
          </div>
        `}

        <h2>Players (${players.length})</h2>

        <div class="lobby-player-list">
          <div class="players">
            ${players.map(p=>`
              <div class="player">
                <div>
                  <strong class="jelly-player">
                    ${jellyAvatar(p)}
                    <span>${esc(p.name)}</span>
                  </strong>
                  <br>
                  <small>
                    ${p.reconnecting
                      ? 'Reconnecting…'
                      : p.online?'Connected':'Offline'}
                    · ${p.ready?'Ready':'Not Ready'}
                  </small>
                </div>

                ${isHost && p.id!==uid ? `
                  <button class="danger"
                    onclick="kickPlayer('${esc(p.id)}')">
                    Kick
                  </button>
                `:''}
              </div>
            `).join('')}
          </div>
        </div>

        ${isHost?`
          <div class="panel">
            <button onclick="startGame()"
              ${players.filter(p=>p.online&&p.ready&&!p.reconnecting).length<2?'disabled':''}>
              Start Game
            </button>

            <button class="danger" onclick="cancelRoom()">
              Cancel Party
            </button>
          </div>
        `:!isVisitor?`
          <button class="secondary" onclick="leaveRoom()">
            Leave Room
          </button>
        `:''}

        <p id="toast" class="error"></p>
      </div>

      <div class="lobby-invite">
        <h2>Invite Players</h2>

        ${qrData
          ? `<img class="qr" src="${qrData}" alt="Room QR code">`
          : ''
        }

        <input id="inviteLink" readonly
          value="${esc(inviteLink)}">

        <button onclick="copyInviteLink()">
          Copy Invitation Link
        </button>

        <p class="muted">
          Share the link or scan the QR code to join.
        </p>
      </div>
    </div>
  `);

  ui.classList.add('lobby-screen');
}


function restoreGameSnapshot(game,snapshot){
  if(!snapshot)return false;

  currentGame=game;
  showingFinal=false;
  gameLocked=false;

  clearInterval(gameTimer);
  clearInterval(holdInterval);
  clearInterval(tab7ClockTimer);

  switch(game){

    case 'quickdraw':
      if(snapshot.phase==='intro'){
        gameIntro({game});
      }else if(snapshot.phase==='countdown'){
        gameCountdown({
          game,
          n:snapshot.countdown
        });
      }else if(snapshot.phase==='wait'){
        quickDrawWait();
      }else if(snapshot.phase==='go'){
        quickDrawWait();
        quickDrawGo();
      }else{
        return false;
      }
      return true;

    case 'tapfrenzy':
      if(snapshot.phase==='playing'){
        tapFrenzyStart({
          ms:snapshot.remainingMs
        });
      }else if(snapshot.phase==='countdown'){
        gameCountdown({
          game,
          n:snapshot.countdown
        });
      }else if(snapshot.phase==='intro'){
        gameIntro({game});
      }else{
        return false;
      }
      return true;

    case 'perfectfive':
      if(snapshot.phase==='playing'){
        perfectFiveStart({
          ms:snapshot.remainingMs,
          target:snapshot.targetMs
        });
      }else if(snapshot.phase==='countdown'){
        gameCountdown({
          game,
          n:snapshot.countdown
        });
      }else if(snapshot.phase==='intro'){
        gameIntro({game});
      }else{
        return false;
      }
      return true;

    case 'tab7':
      tab7Update(snapshot);
      return true;

    case 'redlightrun':
      redLightRunStart(snapshot);
      return true;

    case 'balloonblast':
      balloonBlastStart(snapshot);
      return true;

    case 'mastermind':
      if (snapshot.phase === 'finished') {
        gameResult({
          game: 'mastermind',
          results: snapshot.results || [],
          totals: snapshot.totals || []
        });
      } else {
        mastermindStart(snapshot);
      }
      return true;

    case 'colorpanic':
      if (!snapshot) return false;
    
      colorPanicStart({
        ...snapshot,
        endsAt: Date.now() + Number(snapshot.remainingMs || 0)
      });
    
      return true;

    case 'pianorush':
      if (!snapshot) return false;
    
      pianoRushStart({
        ...snapshot,
        endsAt: Date.now() + Number(snapshot.remainingMs || 0)
      });
    
      pianoRushNote(snapshot);
    
      return true;

    case 'fakeartist':
      fakeArtistStart({
        players:snapshot.players||[],
        round:snapshot.round||1,
        totalRounds:3
      });

      fakeArtistRole({
        role:snapshot.role,
        word:snapshot.word,
        providerId:snapshot.providerId
      });

      fakeArtistUpdate(snapshot);

      if(snapshot.phase==='drawing'){
        fakeArtistTurn({
          activePlayerId:snapshot.activePlayerId,
          turnId:snapshot.turnId,
          turnEndsAt:snapshot.turnEndsAt,
          round:snapshot.round,
          tieBreak:snapshot.tieBreak
        });
      }else if(snapshot.phase==='voting'){
        fakeArtistVoting({
          players:snapshot.players,
          eligible:snapshot.eligible,
          tieBreak:snapshot.tieBreak
        });

        if(snapshot.hasVoted){
          const controls=$('#faControls');
          if(controls){
            controls.innerHTML='<p>Your vote has already been submitted. Waiting for everyone...</p>';
          }
        }
      
      }else if(snapshot.phase==='guessing'){
        fakeArtistGuess({
          fakeId:snapshot.role==='fake'?uid:null,
          providerId:snapshot.providerId
        });
      }else{
        return false;
      }

      // Restore all previous drawings after rebuilding the canvas.
      fakeArtistRestoreStrokes(snapshot.strokes||[]);

      return true;

    default:
      return false;
  }
}


function requestGameResume(){
  if(!socket?.connected)return;

  socket.emit('game:resume',result=>{

    if(!result?.ok){
      show(`
        <div class="big">⚠️</div>
        <h2>Unable to restore game</h2>
        <p>${esc(roomError(result?.error))}</p>
        <button onclick="requestGameResume()">Try Again</button>
      `);
      return;
    }

    if(result.state==='lobby'){
      showingFinal=false;
      renderLobby();
      return;
    }

    if(
      result.state==='playing' &&
      result.ready &&
      restoreGameSnapshot(result.game,result.snapshot)
    ){
      return;
    }

    // The room may be between two games or displaying results.
    // If room:update has already restored this game's intro or screen,
    // don't overwrite it with the generic transition message.
    if(result.game && currentGame===result.game){
      return;
    }

    show(`
      <div class="big">🔄</div>
      <h2>Reconnected!</h2>
      <p>The current round is transitioning. Waiting for the next game update...</p>
    `);
  });
}


function roomError(error){
  const messages={
    not_found:'Room not found. Please check the room code.',
    in_progress:'This party has already started.',
    room_full:'This party is full.',
    unauthorized:'Unable to join this party.',
    duplicate_name:'That name is already taken.',
    not_host:'Only the host can perform this action.',
    not_connected:'Please reconnect before changing your status.'
  };

  return messages[error]||'Unable to join the party. Please try again.';
}


function goHome(message=''){
  history.replaceState({},'', '/');

  if(socket){
    socket.disconnect();
    socket=null;
  }

  clearSavedRoom();
  roomCode='';
  roomSnapshot=null;
  isHost=false;
  isVisitor=false;
  qrData='';

  landing(message);
}


function landing(message=''){
  if(socket){socket.disconnect();socket=null;}

  show(`
    <div class="big">🎉</div>
    <h1>FaceOffParty</h1>
    <p>Fast party games. Everyone plays on their own device.</p>

    <div class="panel">
      <button class="big-button" onclick="showCreateSetup()">
        🎉 Create Party
      </button>
      <button class="big-button" onclick="showJoinSetup()">
        🚪 Join Party
      </button>
    </div>

    <p id="toast" class="error">${esc(message)}</p>
  `);

  ui.classList.add('landing-screen');
}



function showCreateSetup(){
  show(`
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap');

      .create-setup{
        font-family:'Fredoka',sans-serif;
        max-width:520px;
        margin:0 auto;
        padding:8px 4px 24px;
      }

      .create-setup h1{
        font-family:'Fredoka',sans-serif;
        font-size:clamp(30px,7vw,42px);
        font-weight:700;
        color:#ff70a6;
        text-shadow:2px 3px 0 rgba(180,70,120,.18);
        margin:12px 0 22px;
      }

      .create-setup .setup-panel{
        padding:22px 18px;
        border-radius:25px;
        background:var(--panel,rgba(128,128,128,.10));
        border:2px solid rgba(255,130,180,.22);
        box-shadow:0 7px 0 rgba(180,90,140,.10);
      }

      .create-setup .setup-heading{
        display:block;
        font-size:21px;
        font-weight:700;
        margin:8px 0 10px;
        color:var(--text);
      }

      .create-setup .setup-help{
        font-size:14px;
        font-weight:500;
        opacity:.75;
        margin:4px 0 14px;
      }

      .create-setup .setup-input{
        width:100%;
        box-sizing:border-box;
        border:3px solid #ffc0d8;
        border-radius:17px;
        padding:14px 16px;
        font-family:'Fredoka',sans-serif;
        font-size:19px;
        font-weight:600;
        outline:none;
        background:var(--bg,white);
        color:var(--text);
      }

      .create-setup .setup-input:focus{
        border-color:#ff70a6;
        box-shadow:0 0 0 4px rgba(255,112,166,.15);
      }

      .create-setup .setup-divider{
        border:0;
        border-top:2px dashed rgba(255,130,180,.3);
        margin:23px 0;
      }

      .create-setup .count-control{
        display:flex;
        align-items:center;
        justify-content:center;
        gap:18px;
        margin:16px 0 8px;
      }

      .create-setup .count-arrow{
        width:54px;
        height:54px;
        border:0;
        border-radius:17px;
        background:#ff9bc1;
        color:white;
        font-family:'Fredoka',sans-serif;
        font-size:29px;
        font-weight:700;
        box-shadow:0 5px 0 #df709d;
        cursor:pointer;
        transition:transform .12s,opacity .12s;
      }

      .create-setup .count-arrow:active{
        transform:translateY(4px);
        box-shadow:0 1px 0 #df709d;
      }

      .create-setup .count-arrow:disabled{
        opacity:.35;
        cursor:not-allowed;
      }

      .create-setup .count-display{
        width:105px;
        text-align:center;
      }

      .create-setup .count-display input{
        width:100%;
        box-sizing:border-box;
        text-align:center;
        border:3px solid #ffc0d8;
        border-radius:18px;
        padding:8px 4px;
        font-family:'Fredoka',sans-serif;
        font-size:37px;
        font-weight:700;
        color:#f06c9f;
        background:var(--bg,white);
        outline:none;
      }

      .create-setup .count-caption{
        font-size:14px;
        font-weight:600;
        color:var(--text);
        opacity:.7;
        margin-top:5px;
      }

      .create-setup .choice-grid{
        display:grid;
        grid-template-columns:1fr 1fr;
        gap:12px;
        margin:14px 0 4px;
      }

      .create-setup .choice{
        position:relative;
        display:flex;
        align-items:center;
        justify-content:center;
        flex-direction:column;
        gap:5px;
        min-height:76px;
        padding:12px 8px;
        border:3px solid #dedee5;
        border-radius:19px;
        background:#e8e8ed;
        color:#858590;
        cursor:pointer;
        font-family:'Fredoka',sans-serif;
        font-size:17px;
        font-weight:700;
        text-align:center;
        transition:background .18s,border-color .18s,transform .18s;
        user-select:none;
      }

      .create-setup .choice input{
        position:absolute;
        opacity:0;
        pointer-events:none;
      }

      .create-setup .choice .choice-icon{
        font-size:25px;
      }

      .create-setup .choice.selected{
        background:#ffacd0;
        border-color:#ff70a6;
        color:#793451;
        box-shadow:0 5px 0 #e783ad;
        transform:translateY(-2px);
      }

      .create-setup .choice:active{
        transform:translateY(2px);
      }

      .create-setup .choice.selected .choice-subtitle{
        color:#793451;
      }

      .create-setup .choice-subtitle{
        font-size:11px;
        font-weight:500;
        opacity:.8;
      }

      .create-setup .setup-main-button{
        width:100%;
        margin-top:22px;
        border:0;
        border-radius:19px;
        padding:16px;
        background:#ff70a6;
        color:white;
        font-family:'Fredoka',sans-serif;
        font-size:21px;
        font-weight:700;
        box-shadow:0 6px 0 #d94f88;
        cursor:pointer;
      }

      .create-setup .setup-main-button:active{
        transform:translateY(4px);
        box-shadow:0 2px 0 #d94f88;
      }

      .create-setup .setup-back-button{
        width:100%;
        margin-top:14px;
        border-radius:17px;
        font-family:'Fredoka',sans-serif;
        font-weight:600;
      }

      @media(max-width:380px){
        .create-setup .choice{
          font-size:15px;
          min-height:70px;
        }
        .create-setup .count-control{
          gap:12px;
        }
      }
    </style>

    <div class="create-setup">
      <div class="big">🎉</div>
      <h1>Create Your Party!</h1>

      <div class="setup-panel">
        <label class="setup-heading" for="createName">
          YOUR NAME ✨
        </label>

        <input
          id="createName"
          class="setup-input"
          maxlength="16"
          autocomplete="nickname"
          placeholder="Enter your name"
        >

        <hr class="setup-divider">

        <label class="setup-heading">
          NUMBER OF GAMES 🎮
        </label>

        <p class="setup-help">
          How many games do you want to play?
        </p>

        <div class="count-control">
          <button
            type="button"
            id="gameCountMinus"
            class="count-arrow"
            onclick="adjustGameCount(-1)"
            aria-label="Decrease number of games">
            −
          </button>

          <div class="count-display">
            <input
              id="gameCount"
              type="number"
              min="1"
              max="20"
              value="6"
              inputmode="numeric"
              aria-label="Number of games"
              oninput="updateGameCountButtons()"
              onchange="normalizeGameCount()"
            >
            <div class="count-caption">GAMES</div>
          </div>

          <button
            type="button"
            id="gameCountPlus"
            class="count-arrow"
            onclick="adjustGameCount(1)"
            aria-label="Increase number of games">
            +
          </button>
        </div>

        <hr class="setup-divider">

        <label class="setup-heading">
          GAME SELECTION 🎲
        </label>

        <p class="setup-help">
          Who gets to pick the games?
        </p>

        <div class="choice-grid">
          <label class="choice selected" id="randomChoice">
            <input
              type="radio"
              name="gameSelectionMode"
              value="random"
              checked
              onchange="updateSetupChoices()"
            >
            <span class="choice-icon">🎲</span>
            <span>RANDOM</span>
            <span class="choice-subtitle">Surprise me!</span>
          </label>

          <label class="choice" id="manualChoice">
            <input
              type="radio"
              name="gameSelectionMode"
              value="manual"
              onchange="updateSetupChoices()"
            >
            <span class="choice-icon">🎮</span>
            <span>MANUAL</span>
            <span class="choice-subtitle">I choose!</span>
          </label>
        </div>

        <hr class="setup-divider">

        <label class="setup-heading">
          SHARED SCREEN? 📺
        </label>

        <div class="choice-grid">
          <label class="choice selected" id="shareNoChoice">
            <input
              type="radio"
              name="shareScreen"
              value="no"
              checked
              onchange="updateSetupChoices()"
            >
            <span class="choice-icon">📱</span>
            <span>NO</span>
          </label>

          <label class="choice" id="shareYesChoice">
            <input
              type="radio"
              name="shareScreen"
              value="yes"
              onchange="updateSetupChoices()"
            >
            <span class="choice-icon">📺</span>
            <span>YES</span>
          </label>
        </div>

        <button
          id="createBtn"
          class="setup-main-button"
          onclick="createRoom()">
          🎉 CREATE PARTY!
        </button>

        <button
          class="setup-main-button"
          onclick="landing()">
          Back
        </button>
      </div>

      <p id="toast" class="error"></p>
    </div>
  `);

  updateSetupChoices();
  updateGameCountButtons();
}

function updateSetupChoices(){
  const groups=[
    {
      name:'gameSelectionMode',
      choices:[
        ['randomChoice','random'],
        ['manualChoice','manual']
      ]
    },
    {
      name:'shareScreen',
      choices:[
        ['shareNoChoice','no'],
        ['shareYesChoice','yes']
      ]
    }
  ];

  groups.forEach(group=>{
    const selected=$(
      `input[name="${group.name}"]:checked`
    )?.value;

    group.choices.forEach(([id,value])=>{
      const element=$('#'+id);
      if(element){
        element.classList.toggle(
          'selected',
          selected===value
        );
      }
    });
  });
}

function adjustGameCount(change){
  const input=$('#gameCount');
  if(!input)return;

  const current=Number(input.value)||6;
  input.value=Math.max(
    1,
    Math.min(20,current+change)
  );

  updateGameCountButtons();
}


function updateGameCountButtons(){
  const input=$('#gameCount');
  if(!input)return;

  const count=Number(input.value);
  const minus=$('#gameCountMinus');
  const plus=$('#gameCountPlus');

  if(minus)minus.disabled=count<=1;
  if(plus)plus.disabled=count>=20;
}


function normalizeGameCount(){
  const input=$('#gameCount');
  if(!input)return;

  const count=Number(input.value);
  input.value=Number.isFinite(count)
    ?Math.max(1,Math.min(20,Math.round(count)))
    :6;

  updateGameCountButtons();
}


function showJoinSetup(code=''){
  show(`
    <div class="big">🚪</div>
    <h1>Join Party</h1>

    <div class="panel">
      <label>Room code</label>
      <input id="joinCode" maxlength="5"
        autocapitalize="characters"
        placeholder="Enter 5-character code"
        value="${esc(code)}">

      <button onclick="joinRoom()">Continue</button>
      <button class="secondary" onclick="goHome()">
        Back
      </button>
    </div>

    <p id="toast" class="error"></p>
  `);
}


function tab7DemoNeedsClap(n){
  return n%7===0||String(n).includes('7');
}


function renderTab7Demo(){
  const container=$('#tab7DemoPlay');
  if(!container)return;

  const needsClap=tab7DemoNeedsClap(tab7DemoNumber);
  const alexTurn=tab7DemoTurn==='alex';

  container.innerHTML=`
    <div class="demo-tab7-number">
      ${tab7DemoNumber}
    </div>

    <h3>
      ${alexTurn?"Alex's turn":'🎯 YOUR TURN!'}
    </h3>

    ${alexTurn?`
      <p>Watch Alex take a turn.</p>
      <button onclick="tab7DemoAction('call')">
        Alex calls ${tab7DemoNumber}
      </button>
    `:`
      <p>${needsClap
        ?'This number needs a CLAP!'
        :'Say the number out loud!'}</p>

      <div class="tab7-actions">
        <button
          ${needsClap?'disabled':''}
          onclick="tab7DemoAction('call')">
          CALL NUMBER
        </button>

        <button class="clap"
          ${!needsClap?'disabled':''}
          onclick="tab7DemoAction('clap')">
          👏 CLAP
        </button>
      </div>
    `}
  `;
}


function tab7DemoAction(action){
  if(tab7DemoTurn==='alex'){
    if(action!=='call'||tab7DemoNeedsClap(tab7DemoNumber))return;
    tab7DemoTurn='you';
  }else{
    const needsClap=tab7DemoNeedsClap(tab7DemoNumber);
    if((action==='clap')!==needsClap)return;
    tab7DemoTurn='alex';
  }

  tab7DemoNumber++;
  renderTab7Demo();
}


function gameIntro(data){
  currentGame=data?.game||'';
  partyMusicSetGame(currentGame);
  gameLocked=true;

  gameReadyPlayers=[];
  gameReadySubmitted=false;
  gameReadySubmitting=false;

  const demos={
    quickdraw:{
      instruction:'Wait for the GO signal! As soon as you see GO, tap the screen as quickly as possible.',
      visual:`<div class="demo-quickdraw">
        <div class="demo-light">WAIT</div>
        <div class="demo-light go">TAP!</div>
        <div class="demo-finger">👆</div>
      </div>`
    },
    tapfrenzy:{
      instruction:'Tap the button as many times as you can before the timer runs out!',
      visual:`<div class="demo-tap">
        <div class="demo-tap-button">TAP!</div>
        <div class="demo-finger">👆</div>
        <div class="demo-tap-count">+1　+1　+1</div>
      </div>`
    },
    perfectfive:{
      instruction:'Press and hold the button. Release when you think exactly 5 seconds have passed!',
      visual:`<div class="demo-perfect">
        <div class="demo-clock">5.00</div>
        <div class="demo-hold">HOLD</div>
        <div class="demo-finger">👆</div>
      </div>`
    },
    
    tab7:{
      instruction:'Take turns counting. When the number contains 7 or is a multiple of 7, clap instead of saying the number!',
      visual:'<div id="tab7DemoPlay"></div>'
    },

    fakeartist:{
      instruction:'Everyone draws the secret word, except the Fake Artist, who must blend in without knowing the word. Then vote to find the Fake Artist!',
      visual:`<div class="demo-fake">
        <div class="demo-paper">🎨 🖍️</div>
        <div class="demo-artist">🎨　🤫　🗳️</div>
      </div>`
    },
    balloonblast:{
      instruction:'Take turns guessing the secret number within the current range. Guess the secret number and your balloon pops!',
      visual:`<div class="demo-balloon">
        <div class="demo-balloon-icon">🎈</div>
        <div class="demo-balloon-guess">Guess: 42</div>
        <div class="demo-balloon-pop">💥</div>
      </div>`
    },
    redlightrun:{
      instruction:
        'Tap LEFT and RIGHT alternately when the catcher faces away. Stop immediately when the catcher turns around! If caught moving, you return to the starting line. Reach the catcher before the two-minute timer expires.',
      visual:`
        <div class="rlr-demo">
          <div>🟢 GREEN LIGHT</div>
          <div>👟 LEFT　👟 RIGHT</div>
          <div>🔴 RED LIGHT — STOP!</div>
        </div>
      `
    },
    mastermind: {
      instruction:
        'Everyone receives a secret number from 1 to 100 that only they can see. Your goal is to find the correct seat in ascending order: Seat #1 is for the lowest number, and the last seat is for the highest number. Choose an empty seat or request a swap with another player. Once you are happy with your position, confirm your seat before the 2-minute timer runs out. When time is up, everyone’s numbers will be revealed one by one. Get your exact rank right to earn 1 point!',
      visual: `
        <div style="
          display:flex;
          align-items:center;
          justify-content:center;
          gap:12px;
          font-size:28px;
          flex-wrap:wrap;
        ">
          <span>🔢</span>
          <span>🪑</span>
          <span>🔄</span>
          <span>🎉</span>
        </div>
        <div style="font-size:18px;margin-top:12px">
          Know your number · Find your seat · Reveal!
        </div>
      `
    },
    colorpanic: {
      instruction:
        'Look at the WORD, but ignore what it says! Choose the actual FONT COLOUR. Answer as many questions correctly as you can in 60 seconds.',
      visual: `
        <div style="
          display:flex;
          flex-direction:column;
          align-items:center;
          gap:12px;
          font-family:'Fredoka',sans-serif;
        ">
          <div style="font-size:46px;font-weight:800;color:#ef4444">
            GREEN
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
            <span style="padding:12px 20px;border-radius:14px;background:#a88bff;color:white">
              GREEN
            </span>
            <span style="padding:12px 20px;border-radius:14px;background:#ff9cc8;color:white">
              RED
            </span>
          </div>
          <div style="font-size:15px">Choose RED — the font colour!</div>
        </div>
      `
    },
    pianorush: {
      instruction:
        'Four lanes, four keys! Use A, S, D and F on your keyboard, or tap the matching buttons. Hit the correct lane when a tile reaches the bottom. Wrong keys do not skip the tile. Score as many correct hits as possible in 60 seconds!',
      visual: `
        <div style="
          display:flex;
          justify-content:center;
          gap:7px;
          height:150px;
          max-width:300px;
          margin:auto;
        ">
          <div style="flex:1;background:#4f9df8;border-radius:10px;display:flex;align-items:center;justify-content:center;color:white;font-size:26px">♪</div>
          <div style="flex:1;background:#a77af5;border-radius:10px;display:flex;align-items:center;justify-content:center;color:white;font-size:26px">♪</div>
          <div style="flex:1;background:#36c99a;border-radius:10px;display:flex;align-items:center;justify-content:center;color:white;font-size:26px">♪</div>
          <div style="flex:1;background:#ffb34f;border-radius:10px;display:flex;align-items:center;justify-content:center;color:white;font-size:26px">♪</div>
        </div>
        <div style="display:flex;justify-content:center;gap:8px;margin-top:12px">
          <b>A</b><b>S</b><b>D</b><b>F</b>
        </div>
      `
    },
  };

  const demo=demos[currentGame]||{
    instruction:'Get ready to play!',
    visual:'<div class="big">🎮</div>'
  };

  show(`
    <style>
      .demo-card{
        max-width:520px;margin:20px auto;padding:20px;
        border-radius:18px;
        background:var(--panel,rgba(128,128,128,.12));
        text-align:center;overflow:hidden;
      }
      .demo-scene{
        min-height:150px;display:flex;
        align-items:center;justify-content:center;
        position:relative;overflow:hidden;
      }
      .demo-quickdraw,.demo-tap,.demo-perfect,
      .demo-tab7,.demo-fake,.demo-balloon{
        position:relative;display:flex;
        align-items:center;justify-content:center;
        gap:12px;min-height:130px;font-size:26px;
      }
      .demo-light{
        padding:15px;border-radius:12px;
        background:#777;color:white;font-weight:bold;
        animation:demo-wait 2.4s infinite;
      }
      .demo-light.go{
        background:#16a34a;
        animation:demo-go 2.4s infinite;
      }
      .demo-finger{
        font-size:38px;
        animation:demo-tap-motion .8s infinite alternate;
      }
      .demo-tap-button,.demo-hold{
        padding:20px 28px;border-radius:14px;
        background:var(--ac);color:white;font-weight:bold;
      }
      .demo-tap-button{
        animation:demo-pulse .6s infinite alternate;
      }
      .demo-tap-count{
        position:absolute;bottom:0;font-size:16px;
        animation:demo-count 1.2s infinite;
      }
      .demo-perfect{flex-direction:column;gap:8px}
      .demo-clock{
        font-size:38px;font-weight:bold;
        animation:demo-clock 2s infinite;
      }
      .demo-hold{
        padding:10px 25px;
        animation:demo-pulse 1s infinite alternate;
      }
      .demo-tab7 span,.demo-tab7 strong{
        padding:12px;border-radius:10px;
        background:var(--ac);color:white;
      }
      .demo-tab7 strong{
        background:#16a34a;
        animation:demo-clap .7s infinite alternate;
      }
      .demo-paper{
        padding:20px;border-radius:12px;
        background:white;color:#333;
      }
      .demo-artist{
        position:absolute;bottom:0;font-size:22px;
      }
      .demo-balloon{flex-direction:column}
      .demo-balloon-icon{
        font-size:65px;
        animation:demo-balloon 1.2s infinite;
      }
      .demo-balloon-guess{font-size:16px}
      .demo-balloon-pop{
        position:absolute;font-size:48px;opacity:0;
        animation:demo-pop 1.2s infinite;
      }
      .demo-ready-list{
        text-align:left;margin:16px auto;
        max-width:360px;
      }
      .demo-ready-player{
        display:flex;justify-content:space-between;
        padding:8px 10px;border-bottom:1px solid var(--border,rgba(128,128,128,.2));
      }
      @keyframes demo-wait{
        0%,65%{opacity:1}70%,100%{opacity:.35}
      }
      @keyframes demo-go{
        0%,65%{opacity:.3}70%,100%{opacity:1}
      }
      @keyframes demo-tap-motion{
        from{transform:translateY(-12px)}
        to{transform:translateY(8px)}
      }
      @keyframes demo-pulse{
        from{transform:scale(1)}to{transform:scale(.92)}
      }
      @keyframes demo-count{
        0%{opacity:0;transform:translateY(8px)}
        40%,80%{opacity:1;transform:translateY(0)}
        100%{opacity:0}
      }
      @keyframes demo-clock{
        0%,100%{transform:scale(1)}
        50%{transform:scale(1.15)}
      }
      @keyframes demo-clap{
        from{transform:scale(1)}to{transform:scale(1.2)}
      }
      @keyframes demo-balloon{
        0%,70%{transform:translateY(0) scale(1);opacity:1}
        85%,100%{transform:translateY(-15px) scale(.2);opacity:0}
      }
      @keyframes demo-pop{
        0%,70%{opacity:0;transform:scale(.3)}
        85%,100%{opacity:1;transform:scale(1.2)}
      }
      @media(prefers-reduced-motion:reduce){
        .demo-card *{animation:none!important}
      }
    </style>

    <div class="big">${GAME_ICONS[currentGame]||'🎮'}</div>
    <h1>${esc(GAMES[currentGame]||'Get ready')}</h1>

    <div class="demo-card">
      <h2>How to Play</h2>
      <div class="demo-scene">${demo.visual}</div>
      <p>${esc(demo.instruction)}</p>

      <div id="gameReadyStatus">
        <p>Waiting for player list...</p>
      </div>

      <button
        id="gameReadyBtn"
        onclick="confirmGameReady()">
        I'm Ready!
      </button>
    </div>
  `);

  if(currentGame==='tab7'){
    tab7DemoNumber=6;
    tab7DemoTurn='alex';
    renderTab7Demo();
  }
}



function renderGameReadyStatus(){
  const container=$('#gameReadyStatus');
  const button=$('#gameReadyBtn');

  if(!container)return;

  container.innerHTML=`
    <div class="demo-ready-list">
      ${gameReadyPlayers.map(p=>`
        <div class="demo-ready-player">
          <span class="jelly-player">
            ${jellyAvatar(p)}
            <span>${esc(p.name)}</span>
          </span>
          <strong>
            ${p.ready?'✓ Ready':!p.online?'Offline':p.waiting?'Reconnecting…':'Reviewing'}
          </strong>
        </div>
      `).join('')}
    </div>
  `;

  if(button){
    button.disabled=gameReadySubmitted||gameReadySubmitting;
    button.textContent=gameReadySubmitted
      ?'Ready ✓'
      :gameReadySubmitting
        ?'Submitting...'
        :'I’m Ready!';
  }
}

function confirmGameReady(){
  if(gameReadySubmitted||gameReadySubmitting)return;

  gameReadySubmitting=true;
  renderGameReadyStatus();

  socket.emit('game:ready',currentGame,result=>{
    gameReadySubmitting=false;

    if(result?.ok){
      gameReadySubmitted=true;
    }else{
      const message=result?.error==='not_connected'
        ?'Connection lost. Please reconnect.'
        :'Could not submit Ready. Please try again.';

      const container=$('#gameReadyStatus');
      if(container){
        const error=document.createElement('p');
        error.className='error';
        error.textContent=message;
        container.appendChild(error);
      }
    }

    renderGameReadyStatus();
  });
}




function gameCountdown(data = {}) {
  const game = data.game || currentGame;
  const seconds = Number(data.n) || 3;

  partyMusicPauseForCountdown();
  partySfx('countdown');

  const instructions = {
    quickdraw: 'Stay focused... wait for GO!',
    tapfrenzy: 'Get ready to tap as fast as you can!',
    perfectfive: 'Get ready to stop at exactly 5 seconds!',
    tab7: 'Watch the numbers and follow the sequence!',
    fakeartist: 'Get ready to draw, guess and find the fake artist!',
    balloonblast: 'Get ready to solve the mystery!',
    redlightrun: 'Move on green. Stop on red!',
    mastermind: 'Get ready to crack the secret code!',
    colorpanic: 'Identify the FONT COLOUR!',
    pianorush: 'Get ready to hit the matching keys!'
  };

  let number = document.querySelector('#sharedCountdownNumber');

  // Create the countdown screen only once.
  if (!number) {
    show(`
      <div class="shared-countdown-screen">
        <div class="shared-countdown-icon">
          ${GAME_ICONS[game] || '🎮'}
        </div>

        <h1>${esc(GAMES[game] || 'Get Ready!')}</h1>

        <div
          id="sharedCountdownNumber"
          class="shared-countdown-number">
          ${seconds}
        </div>

        <p class="shared-countdown-instruction">
          ${esc(instructions[game] || 'Get ready to play!')}
        </p>
      </div>
    `);
    return;
  }

  // Update the number without rebuilding the screen.
  number.textContent = seconds;

  number.classList.remove('tick');
  void number.offsetWidth;
  number.classList.add('tick');
}



function gameResult(data){
  clearInterval(tab7ClockTimer);
  clearInterval(gameTimer);clearInterval(holdInterval);gameLocked=true;

  const rows=data?.results||[];
  const totals=data?.totals||[];
  const game=data?.game;
  partyMusicSetGame('');

  if(game==='colorpanic'){
    colorPanicStop();
  }

  if(game==='pianorush'){
    pianoRushStop();
  }
  
  if(game==='fakeartist'){fakeArtistResultScreen(data);return;}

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
        <tr class="ranking-row">
          <td>
            <div class="ranking-player">
              ${jellyAvatar(x,Number(x.rank))}
              <div>
                <strong>#${Number(x.rank)} ${esc(x.name)}</strong>
                <div class="muted">${performance(x)}</div>
              </div>
            </div>
          <td>${game==='tab7'
            ? `#${Number(x.rank)} · +${Number(x.points)} pts`
            : game==='redlightrun' || game==='mastermind'
              ? `+${Number(x.points)} pts`
              : `${Number(x.score)} (+${Number(x.points)})`
          }</td>
        </tr>
      `).join('')}
    </table>

    <h2>Overall standings</h2>
    <table>
      ${totals.slice().sort((a,b)=>b.total-a.total).map((x,index)=>`
        <tr class="ranking-row">
          <td>
            <div class="ranking-player">
              ${jellyAvatar(x,index+1)}
              <strong>#${index+1} ${esc(x.name)}</strong>
            </div>
          </td>
          <td>${Number(x.total)} pts</td>
        </tr>
      `).join('')}
    </table>

    <p class="muted">Next round starting soon…</p>`);
}


function sessionEnd(data){
  partyMusicSetGame('');
  clearInterval(tab7ClockTimer);
  showingFinal=true;clearInterval(gameTimer);clearInterval(holdInterval);gameLocked=true;
  const champ=data?.champion||{},totals=data?.totals||[];
  show(`
    <div class="big">THE WINNER!</div>
    <h1>Champion!</h1>
  
    <div style="display:flex;flex-direction:column;align-items:center;gap:12px;margin:24px 0">
      ${jellyAvatar(champ,1)}
      <h2>${esc(champ.name||'Winner')}</h2>
      <p>Congratulations!</p>
    </div>
  
    <h2>Final standings</h2>
    <table>
      ${totals.slice().sort((a,b)=>b.total-a.total).map((x,index)=>`
        <tr class="ranking-row">
          <td>
            <div class="ranking-player">
              ${jellyAvatar(x,index+1)}
              <strong>#${index+1} ${esc(x.name)}</strong>
            </div>
          </td>
          <td>${Number(x.total)} pts</td>
        </tr>
      `).join('')}
    </table>
  
    <p class="muted">The host can start another party from the lobby.</p>
    <button onclick="returnToLobby()">Back to lobby</button>
  `);

  redLightRunStop();
  pianoRushStop();
}


function returnToLobby(){
  showingFinal = false;
  startRequestPending = false;

  gameReadySubmitted = false;
  gameReadySubmitting = false;
  gameReadyPlayers = [];

  if(roomSnapshot) {
    renderLobby();
  } else {
    landing();
  }
}



function initBackdrop(){
  // Disable the WebGL background on mobile.
  // It can cause black-screen rendering glitches during scrolling.
  if(window.matchMedia('(max-width: 700px)').matches){
    const canvas=$('#c');
    if(canvas)canvas.style.display='none';
    return;
  }

  try{
    const canvas=$('#c');
    const scene=new THREE.Scene();
    const cam=new THREE.PerspectiveCamera(
      60,innerWidth/innerHeight,.1,100
    );
    cam.position.z=9;

    const renderer=new THREE.WebGLRenderer({
      canvas,
      alpha:true,
      antialias:true
    });

    renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    renderer.setSize(innerWidth,innerHeight);

    const geo=[
      new THREE.TorusKnotGeometry(.7,.25,64,12),
      new THREE.IcosahedronGeometry(.9),
      new THREE.OctahedronGeometry(.9),
      new THREE.TorusGeometry(.8,.3,12,32)
    ];

    const objs=[];

    for(let i=0;i<14;i++){
      const m=new THREE.Mesh(
        geo[i%4],
        new THREE.MeshNormalMaterial()
      );

      m.position.set(
        (Math.random()-.5)*18,
        (Math.random()-.5)*11,
        -Math.random()*6
      );

      m.userData.s=.2+Math.random()*.6;
      scene.add(m);
      objs.push(m);
    }

    addEventListener('resize',()=>{
      renderer.setSize(innerWidth,innerHeight);
      cam.aspect=innerWidth/innerHeight;
      cam.updateProjectionMatrix();
    });

    (function animate(){
      requestAnimationFrame(animate);

      objs.forEach(o=>{
        o.rotation.x+=.005*o.userData.s;
        o.rotation.y+=.008*o.userData.s;
        o.position.y+=Math.sin(
          Date.now()/1000*o.userData.s+o.id
        )*.004;
      });

      renderer.render(scene,cam);
    })();

  }catch(e){
    console.warn('3D background unavailable',e);
  }
}


initBackdrop();
loadIdentity();
partyMusicInit();


const inviteCode = new URLSearchParams(location.search).get('room');
const savedRoom = localStorage.getItem(ROOM_KEY);

landing();


(async () => {
  if(inviteCode){
    const code=String(inviteCode)
      .trim()
      .toUpperCase()
      .replace(/[\s-]/g,'');

    if(!/^[A-HJ-NP-Z2-9]{5}$/.test(code)){
      showJoinSetup(code);
      toast('This invitation has an invalid room code.');
      return;
    }

    // If this is a refresh of the player's saved room,
    // reconnect using their existing authenticated identity.
    const returningPlayer=
      token&&uid&&playerName&&
      savedRoom?.toUpperCase()===code;

    if(returningPlayer){
      try{
        await restoreIdentity();

        roomCode=code;
        showingFinal=false;
        isVisitor=false;

        show(`
          <div class="big">🔄</div>
          <h1>Rejoining party...</h1>
          <div class="code">${esc(roomCode)}</div>
          <p>Restoring your player identity...</p>
        `);

        connectSocket(()=>{
          socket.emit('room:join',roomCode,result=>{
            if(!result?.ok){
              landing(roomError(result?.error));
              return;
            }

            roomSnapshot=result.room;
            isHost=result.room.hostId===uid;

            if(result.room.state==='lobby'){
              renderLobby();
            }else{
              requestGameResume();
            }
          });
        });

        return;
      }catch(e){
        console.warn('Could not restore returning player:',e);
      }
    }

    // A genuinely new visitor still enters through the lobby.
    showJoinSetup(code);
    await joinRoom();
    return;
  }

  // Restore identity before reconnecting to a saved room.
  if(token&&uid&&playerName){
    try{
      await restoreIdentity();
    }catch(e){
      console.warn('Could not restore saved identity:',e);
      token='';
      uid='';
    }
  }

  if(token&&uid&&playerName&&savedRoom){
    roomCode=savedRoom.toUpperCase();
    showingFinal=false;
    isVisitor=false;

    show(`
      <div class="big">🔄</div>
      <h1>Rejoining room</h1>
      <div class="code">${esc(roomCode)}</div>
      <p>Restoring your player identity...</p>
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

        if(result.room.state==='lobby'){
          renderLobby();
        }else{
          requestGameResume();
        }
      });
    });
  }else{
    landing();
  }
})();
