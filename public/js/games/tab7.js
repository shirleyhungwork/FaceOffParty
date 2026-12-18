'use strict';

function tab7Update(data){
  tab7State=data;
  tab7ClockOffset=(Number(data.serverNow)||Date.now())-Date.now();

  if(tab7SubmittedTurnId!==data.turnId){
    tab7SubmittedTurnId=null;
  }

  renderTab7();
}

function tab7Sound(kind){
  try{
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;
    if(!AudioContextClass)return;

    if(!tab7AudioContext){
      tab7AudioContext=new AudioContextClass();
    }

    if(tab7AudioContext.state==='suspended'){
      tab7AudioContext.resume();
    }

    const ctx=tab7AudioContext;
    const oscillator=ctx.createOscillator();
    const gain=ctx.createGain();
    const foul=kind==='foul';

    oscillator.type='sine';
    oscillator.frequency.value=foul?150:660;

    gain.gain.setValueAtTime(.0001,ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(.12,ctx.currentTime+.02);
    gain.gain.exponentialRampToValueAtTime(
      .0001,
      ctx.currentTime+(foul?.35:.18)
    );

    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime+(foul?.35:.18));
  }catch(e){
    console.warn('Tab 7 audio unavailable',e);
  }
}

function tab7Event(data){
  if(data?.type==='correct'){
    tab7Notice=`✓ ${data.name} correctly ${
      data.action==='clap'?'CLAPPED':'called '+data.number
    }`;

    tab7Sound('correct');
  }

  if(data?.type==='foul'){
    tab7LastFoulId=data.playerId;
    tab7Notice=`FOUL! ${data.name} eliminated — ${data.reason}`;

    tab7Sound('foul');
  }

  const notice=$('#tab7Notice');
  if(notice)notice.textContent=tab7Notice;

  clearTimeout(tab7NoticeTimer);
  tab7NoticeTimer=setTimeout(()=>{
    tab7Notice='';
    tab7LastFoulId='';

    const el=$('#tab7Notice');
    if(el)el.textContent='';
  },1600);
}


function renderTab7(){
  const s=tab7State;
  if(!s)return;

  const players=s.players||[];
  const current=players.find(p=>p.id===s.activePlayerId);
  const myTurn=s.activePlayerId===uid;
  const submitted=tab7SubmittedTurnId===s.turnId;

  const count=Number(s.number)||1;
  const masked=count>17;
  const numberOpacity=Math.max(
    0.2,
    1-((Math.min(count,17)-1)/16)*0.8
  );

  show(`
    <h2>👏 Tab 7</h2>
    <p class="muted">
      Count in order. Multiples of 7 or numbers containing 7 require CLAP!
    </p>

    <div class="tab7-grid">
      ${players.map(p=>`
        <div class="tab7-tile
          ${p.id===s.activePlayerId?'turn':''}
          ${p.eliminated?'eliminated':''}
          ${p.id===tab7LastFoulId?'foul':''}">
          <span class="tab7-avatar">${esc(p.avatar||'')}</span>
          <span class="tab7-name">${esc(p.name)}</span>
          <small class="muted">
            ${p.eliminated?'ELIMINATED':
              p.id===s.activePlayerId?'YOUR TURN':
              p.online?'IN GAME':'OFFLINE'}
          </small>
        </div>
      `).join('')}
    </div>

    <h2>
      ${myTurn?'🎯 YOUR TURN!':
        current?`${esc(current.avatar)} ${esc(current.name)}'s turn`:
        'Round restarting…'}
    </h2>

    <div class="big" id="tab7Clock">
      ${s.activePlayerId?'5.0s':'—'}
    </div>
    <p class="muted">Time remaining</p>

    <div class="tab7-actions">
      <button id="tab7Call"
		style="touch-action:manipulation"
		onpointerdown="tab7Action('call',event)"
        ${!myTurn||submitted?'disabled':''}>
        CALL NUMBER
      </button>

      <button id="tab7Clap"
		class="clap"
		style="touch-action:manipulation"
		onpointerdown="tab7Action('clap',event)"
        ${!myTurn||submitted?'disabled':''}>
        👏 CLAP
      </button>
    </div>

    <div class="panel" style="margin-top:12px">
      <div class="muted">ROUND ${Number(s.round)||1}</div>
      <div class="tab7-count"
        style="opacity:${masked?0:numberOpacity};
        transition:opacity .4s ease">
        ${masked?'?':count}
      </div>
      <div class="muted">CURRENT NUMBER</div>
      ${masked?'<p class="muted">Keep counting! The number is hidden.</p>':''}
    </div>

    <div class="tab7-notice" id="tab7Notice">
      ${esc(tab7Notice)}
    </div>

    <p class="muted">
      Eliminated players cannot rejoin this game.
    </p>
  `);

  clearInterval(tab7ClockTimer);

  tab7ClockTimer=setInterval(()=>{
    const el=$('#tab7Clock');
    if(!el||!tab7State)return;

    if(!tab7State.activePlayerId){
      el.textContent='—';
      return;
    }

    const left=Math.max(
      0,
      tab7State.turnEndsAt-(Date.now()+tab7ClockOffset)
    );

    el.textContent=(left/1000).toFixed(1)+'s';
  },100);
}


function tab7Action(action, event) {
  if (event) {
    event.preventDefault();
  }

  const s = tab7State;

  if (!socket || !s) return;
  if (s.activePlayerId !== uid) return;
  if (tab7SubmittedTurnId === s.turnId) return;

  tab7SubmittedTurnId = s.turnId;

  const call = $('#tab7Call');
  const clap = $('#tab7Clap');

  if (call) call.disabled = true;
  if (clap) clap.disabled = true;

  socket.emit('input', {
    type: action === 'call'
      ? 'tab7:call'
      : 'tab7:clap',
    turnId: s.turnId
  });
}


function showTab7Reveal(data,index=0){
  const eliminated=(data.results||[])
    .filter(x=>Number(x.rank)>1)
    .sort((a,b)=>Number(a.rank)-Number(b.rank));

  if(index>=eliminated.length){
    gameResult({...data,tab7RevealDone:true});
    return;
  }

  const player=eliminated[index];
  const match=String(player.detail||'').match(/round\s+(\d+)/i);
  const round=match?match[1]:'?';

  show(`
    <div class="big">❌</div>
    <h2>${esc(player.avatar||'')} ${esc(player.name)}</h2>
    <p class="muted">ELIMINATED IN ROUND</p>
    <div class="tab7-count">${esc(round)}</div>
    <p class="muted">THE NUMBER WAS</p>
    <div class="tab7-count">${player.number??'?'}</div>
    <p class="muted">Revealing results...</p>
  `);

  setTimeout(()=>showTab7Reveal(data,index+1),2500);
}


