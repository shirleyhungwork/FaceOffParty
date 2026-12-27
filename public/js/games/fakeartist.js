'use strict';
let faState=null,faCanvas=null,faCtx=null,faDrawing=false,faTurnTimer=null,faMyRole=null,faWord=null,faTurnId=0,faLastPoint=null,faRevealData=null;
let faPrivacyStage = 'visible';
let faPendingSecret = null;
const FA_COLORS = [
  '#e53935', // Red
  '#1e88e5', // Blue
  '#43a047', // Green
  '#8e24aa', // Purple
  '#fb8c00', // Orange
  '#00897b', // Teal
  '#6d4c41', // Brown
  '#3949ab', // Indigo
  '#c2185b', // Pink
  '#7cb342', // Light green
  '#00838f', // Cyan
  '#5e35b1'  // Deep purple
];


function faPrivacyEnabled() {
  return isHost && roomSnapshot?.shareScreen === true;
}

function faPrivacyContinue() {
  faPrivacyStage = 'viewing';
  faRenderSecret();
}

function faPrivacyReady() {
  faPrivacyStage = 'hidden';
  faRenderSecret();
}

function faPrivacyLookAgain() {
  faPrivacyStage = 'viewing';
  faRenderSecret();
}

function faRenderSecret() {
  const el = document.querySelector('#faRole');
  if (!el) return;

  if (faPrivacyEnabled() && faPrivacyStage === 'warning') {
    el.innerHTML = `
      <strong>🔒 Stop screen sharing first</strong>
      <p>Continue only after your screen is no longer being shared.</p>
      <button onclick="faPrivacyContinue()">
        Continue — show my private information
      </button>
    `;
    faMessage('Your private information is ready. Please stop sharing your screen first.');
    return;
  }

  if (faPrivacyEnabled() && faPrivacyStage === 'hidden') {
    el.innerHTML = `
      <strong>Your role and secret word are hidden.</strong>
      <button class="secondary" onclick="faPrivacyLookAgain()">
        Take a look again
      </button>
    `;
    faMessage('Your private information is hidden.');
    return;
  }

  el.innerHTML = faMyRole === 'fake'
    ? '<strong>You are the Fake Artist!</strong><br>You do not know the secret word. Blend in!'
    : faMyRole === 'provider'
      ? `<strong>You are the Answer Provider.</strong><br>Secret word: <b>${esc(faWord)}</b>`
      : `<strong>You are a Real Artist!</strong><br>Secret word: <b>${esc(faWord)}</b>`;

  if (faPrivacyEnabled()) {
    el.insertAdjacentHTML('beforeend', `
      <button onclick="faPrivacyReady()">
        Ready — hide my private information
      </button>
    `);
  }

  faMessage('Your private role and word are shown above.');
}

function faPlayerColor(playerId) {
  const index = (faState?.players || [])
    .findIndex(p => String(p.id) === String(playerId));

  return FA_COLORS[(index < 0 ? 0 : index) % FA_COLORS.length];
}
function faSend(data){if(socket?.connected)socket.emit('input',data);}
function faMessage(html){const el=document.querySelector('#faMessage');if(el)el.innerHTML=html;}
function faCanvasPoint(e){const r=faCanvas.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};}
function faDraw(points, playerId) {
  if (!faCtx || !points?.length) return;

  faCtx.strokeStyle = faPlayerColor(playerId);
  faCtx.lineWidth = 5;
  faCtx.lineCap = 'round';
  faCtx.lineJoin = 'round';

  faCtx.beginPath();

  points.forEach((p, i) => {
    const x = p.x * faCanvas.width;
    const y = p.y * faCanvas.height;

    if (i === 0) faCtx.moveTo(x, y);
    else faCtx.lineTo(x, y);
  });

  faCtx.stroke();
}


function faRestoreStrokes(strokes){
  if(!faCtx||!faCanvas)return;

  // Start with a clean canvas.
  faCtx.clearRect(0,0,faCanvas.width,faCanvas.height);

  // Replay every stroke saved by the server.
  (strokes||[]).forEach(stroke=>{
    faDraw(stroke.points,stroke.playerId);
  });
}

function faStart(data){
  faState={phase:'drawing',round:1,totalRounds:3,activePlayerId:'',players:data.players||[],eligible:[],tieBreak:false};
  faMyRole=null;
  faWord=null;
  faPendingSecret = null;
  faPrivacyStage = 'visible';
  
  show(`<div class="fa-shell"><h1>🎨 Fake Artist</h1><div class="fa-status fa-top-note" id="faMessage">Your role is being assigned…</div><div id="faRole" class="fa-role">Please wait for your secret role.</div><div class="fa-board-wrap"><canvas id="faBoard" width="1200" height="780"></canvas></div><div id="faControls"></div><div id="faPlayers" class="fa-players"></div></div>`);faCanvas=document.querySelector('#faBoard');faCtx=faCanvas.getContext('2d');faCanvas.addEventListener('pointerdown',faPointerDown);faCanvas.addEventListener('pointermove',faPointerMove);faCanvas.addEventListener('pointerup',faPointerUp);faCanvas.addEventListener('pointercancel',faPointerUp);
}



function faRole(data) {
  faMyRole = data.role;
  faWord = data.word;

  // Store the private role and word for the privacy renderer.
  faPendingSecret = {
    role: data.role,
    word: data.word
  };

  // Only the host who selected screen sharing gets the warning.
  faPrivacyStage = faPrivacyEnabled() ? 'warning' : 'viewing';

  faRenderSecret();
}


function faPrivacyContinue() {
  faPrivacyStage = 'viewing';
  faRenderSecret();
}

function faPrivacyReady() {
  faPrivacyStage = 'masked';
  faRenderSecret();
}

function faPrivacyLookAgain() {
  faPrivacyStage = 'viewing';
  faRenderSecret();
}

function faRenderSecret() {
  const el = document.querySelector('#faRole');
  if (!el || !faPendingSecret) return;

  const { role, word } = faPendingSecret;

  const secretContent = role === 'fake'
    ? '<strong>You are the Fake Artist!</strong><br>You do not know the secret word. Blend in!'
    : role === 'provider'
      ? `<strong>You are the Answer Provider.</strong><br>Secret word: <b>${esc(word)}</b>`
      : `<strong>You are a Real Artist.</strong><br>Secret word: <b>${esc(word)}</b>`;

  if (faPrivacyStage === 'warning') {
    el.innerHTML = `
      <div class="fa-privacy">
        <h3>🔒 Protect your secret!</h3>
        <p>
          If you are sharing your screen, stop sharing before continuing.
          Other players must not see your role or secret word.
        </p>
        <button onclick="faPrivacyContinue()">
          Continue — show my secret
        </button>
      </div>
    `;
  } else if (faPrivacyStage === 'viewing') {
    el.innerHTML = `
      <div class="fa-private-content">
        ${secretContent}
        <button onclick="faPrivacyReady()">
          ✓ Ready — hide my secret
        </button>
      </div>
    `;
  } else {
    el.innerHTML = `
      <div class="fa-private-content">
        <strong>🔒 Your role and secret are hidden</strong>
        <button onclick="faPrivacyLookAgain()">
          👁 Take a look again
        </button>
      </div>
    `;
  }

  faMessage(
    role === 'fake'
      ? 'Your role: Fake Artist. Draw along without knowing the word.'
      : role === 'provider'
        ? 'Your role: Answer Provider. Draw one line to help set the example.'
        : 'Your role: Real Artist. Draw the secret word.'
  );
}


function faUpdate(data){faState={...(faState||{}),...data};if(data?.role&&(!faMyRole||faMyRole!==data.role))faRole({role:data.role,word:data.word});faRenderPlayers();}

function faRenderPlayers() {
  const el=document.querySelector('#faPlayers');
  if(!el||!faState)return;

  el.innerHTML=(faState.players||[]).map(p=>`
    <span class="fa-player ${p.id===faState.activePlayerId?'active':''}">
      ${jellyAvatar(p,0,faState.players)}
      ${esc(p.name)}
    </span>
  `).join('');
}


function faTurn(data){
  if(!faState)return;

  faDrawing=false;
  faState.activePlayerId=data.activePlayerId;
  faState.round=data.round;
  faState.tieBreak=!!data.tieBreak;
  faTurnId=data.turnId;
  faState.phase='drawing';

  faRenderPlayers();

  const me=data.activePlayerId===uid;

  
  const activePlayer=(faState.players||[]).find(
    p=>p.id===data.activePlayerId
  );

  faMessage(`
    ${jellyAvatar(activePlayer,0,faState.players)}
    ${faState.tieBreak?'Tie-break drawing':'Round '+data.round+' of 3'}
    · ${
      me
        ? 'Your turn — draw one continuous line!'
        : esc(activePlayer?.name||'A player')+' is drawing'
    }
  `);


  const controls=document.querySelector('#faControls');

  if(controls){
    controls.innerHTML=me
      ? '<p>Draw one continuous stroke. Lift your finger or mouse to finish.</p>'
      : '<p>Watch the shared drawing board.</p>';
  }

  clearInterval(faTurnTimer);

  faTurnTimer=setInterval(()=>{
    const left=Math.max(
      0,
      Math.ceil((data.turnEndsAt-Date.now())/1000)
    );

    const timer=document.querySelector('#faTimer');

    if(timer){
      timer.textContent=`${left}s`;
    }
  },250);

  if(controls){
    controls.insertAdjacentHTML(
      'beforeend',
      '<div id="faTimer" class="fa-timer">60s</div>'
    );
  }
}


function faPointerDown(e){if(!faState||faState.phase!=='drawing'||faState.activePlayerId!==uid||faDrawing)return;e.preventDefault();faDrawing=true;try{faCanvas.setPointerCapture(e.pointerId);}catch{}faLastPoint=faCanvasPoint(e);faSend({type:'fakeartist:stroke-start',turnId:faTurnId});faSend({type:'fakeartist:stroke-points',turnId:faTurnId,points:[faLastPoint]});}
function faPointerMove(e){if(!faDrawing)return;e.preventDefault();const p=faCanvasPoint(e);faSend({type:'fakeartist:stroke-points',turnId:faTurnId,points:[faLastPoint,p]});faLastPoint=p;}
function faPointerUp(e){if(!faDrawing)return;faDrawing=false;faSend({type:'fakeartist:stroke-end',turnId:faTurnId});faLastPoint=null;}
function faStrokeStart(){/* stroke chunks arrive immediately from server */}
function faStrokePoints(data) {
  if (data.turnId === faTurnId) {
    faDraw(data.points, data.playerId);
  }
}
function faTurnEnded(data){if(data.playerId===uid){faDrawing=false;faMessage(data.reason==='timeout'?'Time is up! Your turn was passed.':'Stroke complete!');}}
function fakeArtistError(data){faDrawing=false;faMessage('<b>Drawing notice:</b> '+esc(data?.message||'Your stroke was not accepted.'));}
function faRound(data) {
  // Keep all previous drawings visible.
  // The board is cleared only when a new game starts.
  faMessage(`Starting drawing round ${data.round} of ${data.total}…`);
}
function faVoting(data){faState.phase='voting';faState.eligible=data.eligible;clearInterval(faTurnTimer);faMessage('Who is the Fake Artist? Cast your vote.');const controls=document.querySelector('#faControls');if(!controls)return;controls.innerHTML=`<h3>${data.tieBreak?'Tie-break vote':'Vote for the Fake Artist'}</h3><div class="fa-votes">${(data.players||[])
  .map(p=>`<button class="secondary" onclick="faVote('${p.id}')">
            ${jellyAvatar(p,0,faState.players)}
            ${esc(p.name)}
          </button>`).join('')}</div>`;faRenderPlayers();}
function faVote(id){faSend({type:'fakeartist:vote',target:id});const c=document.querySelector('#faControls');if(c)c.innerHTML='<p>Your vote is in. Waiting for everyone…</p>';}
function faTieBreak(data){faMessage('Tie! Only the tied players will draw one more stroke.');}
function faGuess(data){faState.phase='guessing';const controls=document.querySelector('#faControls');if(uid===data.fakeId){faMessage('You were identified! Guess the secret word to steal the win.');if(controls)controls.innerHTML='<input id="faGuess" maxlength="60" placeholder="Your guess"><button onclick="faSubmitGuess()">Submit guess</button>';}
else if(uid===data.providerId){faMessage('The Fake Artist is guessing. You will judge their answer.');if(controls)controls.innerHTML='<p>Wait for the guess, then judge it.</p>';}}
function faSubmitGuess(){const word=document.querySelector('#faGuess')?.value.trim();if(word)faSend({type:'fakeartist:guess',word});const c=document.querySelector('#faControls');if(c)c.innerHTML='<p>Waiting for the answer provider…</p>';}
function faJudge(data) {
  if (uid !== faState?.providerId) return;

  const c = document.querySelector('#faControls');

  faMessage(
    `The Fake Artist guessed: <b>${esc(data.guess)}</b>. Is the answer correct?`
  );

  if (c) {
    c.innerHTML = `
      <button onclick="faJudgeAnswer(true)">Correct</button>
      <button class="secondary" onclick="faJudgeAnswer(false)">Incorrect</button>
    `;
  }
}

function faJudgeAnswer(correct) {
  faSend({
    type: 'fakeartist:judge',
    correct
  });

  const c = document.querySelector('#faControls');

  if (c) {
    c.innerHTML = '<p>Judgment submitted. Waiting for results…</p>';
  }
}
function faReveal(data){faRevealData=data;clearInterval(faTurnTimer);faState.phase='finished';faMessage(`The Fake Artist was <b>${esc((data.players||[]).find(p=>p.id===data.fakeId)?.name||'Unknown')}</b>. Secret word: <b>${esc(data.word)}</b><br>${esc(data.detail)}`);const c=document.querySelector('#faControls');if(c)c.innerHTML='';}

function fakeArtistTopic(data) {
  const controls = document.querySelector('#faControls');
  if (!controls) return;

  clearInterval(faTurnTimer);

  if (faPrivacyEnabled()) {
    faPrivacyStage = 'warning';
    document.querySelector('#faRole').innerHTML = `
      <strong>🔒 Stop screen sharing first</strong>
      <p>You will enter the secret word next.</p>
      <button onclick="faShowTopicInput(${Number(data.endsAt)})">
        Continue
      </button>
    `;
    faMessage('Please stop sharing your screen before entering the secret word.');
    controls.innerHTML = '';
    return;
  }

  faShowTopicInput(data.endsAt);
}

function faShowTopicInput(endsAt) {
  const controls = document.querySelector('#faControls');
  if (!controls) return;

  controls.innerHTML = `
    <h3>Choose the secret word</h3>
    <p>Enter a word for the Real Artists. The Fake Artist will not see it.</p>
    <input id="faTopicInput"
      maxlength="40"
      placeholder="Enter secret word"
      autocomplete="off">
    <button onclick="faSubmitTopic()">Submit word</button>
    <div id="faTopicTimer">60s</div>
  `;

  clearInterval(faTurnTimer);
  faTurnTimer = setInterval(() => {
    const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    const timer = document.querySelector('#faTopicTimer');
    if (timer) timer.textContent = `${left}s`;
  }, 250);
}

function fakeArtistTopicWait(data) {
  faMessage(
    `${esc(data.providerName)} is choosing the secret word. Please wait…`
  );

  const controls = document.querySelector('#faControls');

  if (controls) {
    controls.innerHTML = '<p>Waiting for the host to choose a word…</p>';
  }
}

function faSubmitTopic() {
  const input = document.querySelector('#faTopicInput');
  const word = input?.value.trim();

  if (!word) {
    faMessage('Please enter a secret word.');
    return;
  }

  faSend({
    type: 'fakeartist:topic',
    word
  });

  clearInterval(faTurnTimer);

  const controls = document.querySelector('#faControls');

  if (controls) {
    controls.innerHTML = '<p>Word submitted. The game is starting…</p>';
  }
}

function fakeArtistStart(data){
  faStart(data);
}

function fakeArtistRole(data){
  faRole(data);
}

function fakeArtistUpdate(data){
  faUpdate(data);
}

function fakeArtistTurn(data){
  faTurn(data);
}

function fakeArtistStrokeStart(data){
  faStrokeStart(data);
}

function fakeArtistStrokePoints(data){
  faStrokePoints(data);
}

function fakeArtistTurnEnded(data){
  faTurnEnded(data);
}

function fakeArtistRound(data){
  faRound(data);
}

function fakeArtistVoting(data){
  faVoting(data);
}

function fakeArtistTieBreak(data){
  faTieBreak(data);
}

function fakeArtistGuess(data){
  faGuess(data);
}

function fakeArtistJudge(data){
  faJudge(data);
}

function fakeArtistReveal(data){
  faReveal(data);
}

function fakeArtistResultScreen(data){const reveal=faRevealData||{};const rows=data?.results||[],totals=data?.totals||[];show(`<div class="fa-shell"><div class="big">🎨</div><h1>Fake Artist revealed!</h1><div class="fa-status">The Fake Artist was <b>${esc((reveal.players||[]).find(p=>p.id===reveal.fakeId)?.name||'Unknown')}</b>.<br>Secret word: <b>${esc(reveal.word||'')}</b><br>${esc(reveal.detail||'')}</div><h2>Game results</h2><table>${rows.map(x=>`<tr><td>${Number(x.rank)}. ${esc(x.avatar||'')} ${esc(x.name)}<div class="muted">${esc(x.detail||'')}</div></td><td>+${Number(x.points)} pts</td></tr>`).join('')}</table><h2>Overall standings</h2><table>${totals.slice().sort((a,b)=>b.total-a.total).map(x=>`<tr><td>${esc(x.avatar||'')} ${esc(x.name)}</td><td>${Number(x.total)} pts</td></tr>`).join('')}</table><p class="muted">Next game starting soon…</p></div>`);}
window.fakeArtistResultScreen=fakeArtistResultScreen;
window.fakeArtistError=fakeArtistError;window.fakeArtistStart=faStart;window.fakeArtistRole=faRole;window.fakeArtistUpdate=faUpdate;window.fakeArtistTurn=faTurn;window.fakeArtistStrokeStart=faStrokeStart;window.fakeArtistStrokePoints=faStrokePoints;window.fakeArtistTurnEnded=faTurnEnded;window.fakeArtistRound=faRound;window.fakeArtistVoting=faVoting;window.fakeArtistTieBreak=faTieBreak;window.fakeArtistGuess=faGuess;window.fakeArtistJudge=faJudge;window.fakeArtistReveal=faReveal;
