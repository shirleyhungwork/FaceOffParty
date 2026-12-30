
'use strict';

let rlrState = null;
let rlrTimer = null;
let rlrMessage = '';

function redLightRunStart(data) {
  rlrState = data;
  rlrMessage = 'Green light! Move towards the catcher!';
  partySfx(
    data?.phase === 'yellow' ? 'yellow' :
    data?.phase === 'red' ? 'red' : 'green'
  );

  clearInterval(rlrTimer);

  document.removeEventListener('keydown', redLightRunKeydown);
  document.addEventListener('keydown', redLightRunKeydown);

  rlrTimer = setInterval(redLightRunRenderClock, 250);

  redLightRunRender();
}


function redLightRunUpdate(data) {
  if (!rlrState) {
    redLightRunStart(data);
    return;
  }

  const previousPhase = rlrState.phase;
  const nextPhase = data?.phase;

  if (nextPhase && nextPhase !== previousPhase) {
    if (nextPhase === 'green') partySfx('green');
    else if (nextPhase === 'yellow') partySfx('yellow');
    else if (nextPhase === 'red') partySfx('red');
  }

  const previouslyFinished = new Set(
    rlrState.players
      .filter(p => p.finished)
      .map(p => String(p.id))
  );

  data.players = data.players.map(p => ({
    ...p,
    justFinished:
      p.finished && !previouslyFinished.has(String(p.id))
  }));

  rlrState = data;
  redLightRunRender();
}


function redLightRunCaught(data) {
  partySfx('caught');
  if (String(data?.playerId) === String(uid)) {
    rlrMessage = '🚨 Caught! You have been sent back!';
  } else {
    rlrMessage = `${data?.name || 'A player'} was caught!`;
  }

  redLightRunRender();
}

function redLightRunError(data) {
  rlrMessage = data?.message || 'Alternate your feet!';
  redLightRunRender();
}


function redLightRunStep(foot, event) {
  event?.preventDefault();

  if (!rlrState || !socket?.connected) return;

  // Immediate visual feedback; the server remains authoritative.
  document.querySelectorAll('.rlr-foot').forEach(button => {
    const selected = button.getAttribute('aria-label') ===
      (foot === 'left' ? 'Left foot' : 'Right foot');

    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });

  socket.emit('input', {
    type: 'redlightrun:step',
    foot,
  });
}
  

/* Laptop keyboard support:
   Left arrow = left foot
   Right arrow = right foot
*/
function redLightRunKeydown(event) {
  if (!rlrState || rlrState.phase === 'red') return;

  if (
    event.target instanceof HTMLElement &&
    (
      event.target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)
    )
  ) {
    return;
  }

  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    redLightRunStep('left');
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    redLightRunStep('right');
  }
}

function redLightRunRenderClock() {
  const timer = document.querySelector('#rlrTimer');
  if (!timer || !rlrState) return;

  const seconds = Math.max(
    0,
    Math.ceil((rlrState.endsAt - Date.now()) / 1000)
  );

  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  timer.textContent =
    `${minutes}:${String(remainder).padStart(2, '0')}`;
}

/*
 * Circular arena:
 * - Catcher remains in the centre.
 * - Players start around the outside.
 * - Progress moves players towards the centre.
 * - Finished players stay close to the catcher.
 */
function redLightRunRenderArena(players, phase) {
  const isRed = phase === 'red';
  const isYellow = phase === 'yellow';
  const count = players.length;

  const markers = players.map((p, index) => {
    const angle = (-90 + (360 / Math.max(count, 1)) * index)
      * Math.PI / 180;

    const progress = Math.max(
      0,
      Math.min(100, Number(p.progress) || 0)
    );

    const radius = 39 - (progress * 0.29);
    const left = 50 + Math.cos(angle) * radius;
    const top = 50 + Math.sin(angle) * radius;

    const isMe = String(p.id) === String(uid);
    const isOffline = p.missed || p.online === false;

    const avatar = typeof jellyAvatar === 'function'
      ? jellyAvatar(p, 0, players)
      : '<span class="rlr-avatar-fallback">🫧</span>';

    return `
      <div class="rlr-player-marker
        ${isMe ? 'mine' : ''}
        ${p.finished ? 'finished' : ''}
        ${p.justFinished ? 'just-finished' : ''}
        ${isOffline ? 'offline' : ''}"
        style="left:${left}%;top:${top}%;--rlr-player-index:${index};"
        aria-label="${esc(p.name || 'Player')}">

        <div class="rlr-player-avatar">${avatar}</div>

        <span class="rlr-player-name">
          ${esc(p.name || 'Player')}
        </span>

        ${p.finished
          ? `<span class="rlr-player-status">🏆 #${p.finishOrder || ''}</span>`
          : isOffline
            ? '<span class="rlr-player-status">Offline</span>'
            : ''
        }
      </div>
    `;
  }).join('');

  const catcherFace = isRed ? '👀' : isYellow ? '😮' : '🙈';
  const catcherText = isRed
    ? 'I SEE YOU!'
    : isYellow
      ? 'GET READY!'
      : 'CATCHER';

  return `
    <div class="rlr-arena ${
      isRed ? 'watching' : isYellow ? 'warning' : 'running'
    }">

      <div class="rlr-field-decoration rlr-decoration-one">✦</div>
      <div class="rlr-field-decoration rlr-decoration-two">✿</div>
      <div class="rlr-field-decoration rlr-decoration-three">✦</div>
      <div class="rlr-field-decoration rlr-decoration-four">✿</div>

      <div class="rlr-catcher ${players.some(p => p.justFinished) ? 'celebrating' : ''}">
        <span class="rlr-catcher-eyes">${catcherFace}</span>
        <strong>${catcherText}</strong>
      </div>

      <div class="rlr-player-layer">${markers}</div>

      <div class="rlr-arena-caption">
        ${
          isRed
            ? '🛑 STOP MOVING!'
            : isYellow
              ? '⚠️ GET READY TO STOP!'
              : '🏃 REACH THE CATCHER!'
        }
      </div>
    </div>
  `;
}

function redLightRunRender() {
  if (!rlrState || !Array.isArray(rlrState.players)) return;

  const me = rlrState.players.find(
    p => String(p.id) === String(uid)
  );

  const canMove =
    !!me &&
    me.online !== false &&
    !me.missed &&
    !me.finished;

  const phase = rlrState.phase;
  const lastFoot = me?.lastFoot || null;

  const isRed = phase === 'red';
  const isYellow = phase === 'yellow';

  const phaseLabel = isRed
    ? '🔴 RED LIGHT!'
    : isYellow
      ? '🟡 YELLOW LIGHT!'
      : '🟢 GREEN LIGHT!';

  const phaseDescription = isRed
    ? 'STOP! The catcher is watching!'
    : isYellow
      ? '⚠️ WARNING! The catcher is about to turn!'
      : 'The catcher is facing away. Run!';

  ui.classList.remove('lobby-screen');

  ui.innerHTML = `
    <div class="rlr-shell">

      <div class="rlr-title">
        <div class="big">🚦</div>
        <h1>Red Light Run</h1>
      </div>

      <div class="rlr-topbar">
        <div class="rlr-timer-box">
          <span>TIME LEFT</span>
          <strong id="rlrTimer">2:00</strong>
        </div>

        <div class="rlr-phase ${
          isRed ? 'red' : isYellow ? 'yellow' : 'green'
        }">
          <strong>${phaseLabel}</strong>
          <span>${phaseDescription}</span>
        </div>
      </div>

      ${redLightRunRenderArena(rlrState.players, phase)}

      <p class="rlr-message">${esc(rlrMessage)}</p>

      <div class="rlr-controls">
        <button
          class="rlr-foot ${lastFoot === 'left' ? 'stepped' : ''}"
          aria-label="Left foot"
          onpointerdown="redLightRunStep('left', event)"
          onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();redLightRunStep('left')}"
          ${canMove ? '' : 'disabled'}>
          ◀
        </button>

        <button
          class="rlr-foot ${lastFoot === 'right' ? 'stepped' : ''}"
          aria-label="Right foot"
          onpointerdown="redLightRunStep('right', event)"
          onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();redLightRunStep('right')}"
          ${canMove ? '' : 'disabled'}>
          ▶
        </button>
      </div>

      <p class="rlr-hint">
        Tap ◀ and ▶ alternately, or use your keyboard arrow keys.
        Stop when the catcher turns red!
      </p>

    </div>
  `;

  redLightRunRenderClock();
}

function redLightRunStop() {
  clearInterval(rlrTimer);
  document.removeEventListener('keydown', redLightRunKeydown);

  rlrTimer = null;
  rlrState = null;
  rlrMessage = '';
}
