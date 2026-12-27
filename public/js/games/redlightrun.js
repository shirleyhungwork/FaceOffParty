
'use strict';

let rlrState = null;
let rlrTimer = null;
let rlrMessage = '';

function redLightRunStart(data) {
  rlrState = data;
  rlrMessage = 'Green light! Start running!';

  clearInterval(rlrTimer);
  rlrTimer = setInterval(redLightRunRenderClock, 250);

  redLightRunRender();
}

function redLightRunUpdate(data) {
  if (!rlrState) {
    redLightRunStart(data);
    return;
  }

  rlrState = data;
  redLightRunRender();
}

function redLightRunCaught(data) {
  if (String(data?.playerId) === String(uid)) {
    rlrMessage = '🚨 Caught! Back to the starting line!';
  } else {
    rlrMessage = `${data?.name || 'A player'} was caught!`;
  }

  redLightRunRender();
}

function redLightRunError(data) {
  rlrMessage = data?.message || 'Movement was not accepted.';
  redLightRunRender();
}

function redLightRunStep(foot) {
  if (
    !rlrState ||
    rlrState.phase !== 'green' ||
    !socket?.connected
  ) {
    return;
  }

  socket.emit('input', {
    type: 'redlightrun:step',
    foot,
  });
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
 * Render every player inside one shared arena.
 * Progress determines horizontal position:
 * 0% = starting area
 * 100% = finish line
 */
function redLightRunRenderArena(players, isRed) {
  const rowHeight = 66;
  const arenaHeight = Math.max(
    230,
    110 + players.length * rowHeight
  );

  const runnerMarkers = players.map((p, index) => {
    const progress = Math.max(
      0,
      Math.min(100, Number(p.progress) || 0)
    );

    // Keep players inside the field, between the catcher
    // and the finish line.
    const left = 12 + progress * 0.76;
    const top = 55 + index * rowHeight;

    const isMe = String(p.id) === String(uid);

    const avatar = typeof jellyAvatar === 'function'
      ? jellyAvatar(p, 0, players)
      : `<span class="rlr-avatar-fallback">🫧</span>`;

    let status = '';

    if (p.finished) {
      status = `🏁 #${p.finishOrder || ''}`;
    } else if (p.missed || p.online === false) {
      status = 'Offline';
    } else {
      status = `${Math.round(progress)}%`;
    }

    return `
      <div
        class="rlr-player-marker
          ${isMe ? 'mine' : ''}
          ${p.finished ? 'finished' : ''}
          ${p.missed || p.online === false ? 'offline' : ''}"
        style="
          left:${left}%;
          top:${top}px;
          --rlr-player-index:${index};
        "
        aria-label="${esc(p.name)} ${status}">

        <div class="rlr-player-avatar">
          ${p.finished
            ? '<span class="rlr-finished-avatar">🏁</span>'
            : avatar}
        </div>

        <span class="rlr-player-name">
          ${esc(p.name || 'Player')}
        </span>

        <span class="rlr-player-status">
          ${status}
        </span>
      </div>
    `;
  }).join('');

  return `
    <div
      class="rlr-arena ${isRed ? 'watching' : 'running'}"
      style="--rlr-arena-height:${arenaHeight}px">

      <div class="rlr-field-decoration rlr-decoration-one"></div>
      <div class="rlr-field-decoration rlr-decoration-two"></div>
      <div class="rlr-field-decoration rlr-decoration-three"></div>

      <div class="rlr-catcher">
        <span class="rlr-catcher-eyes">
          ${isRed ? '👀' : '🙈'}
        </span>
        <strong>${isRed ? 'I SEE YOU!' : 'CATCHER'}</strong>
      </div>

      <div class="rlr-finish-line">
        <span class="rlr-finish-stripe"></span>
        <strong>🏁 FINISH</strong>
      </div>

      <div class="rlr-start-line">
        START
      </div>

      <div class="rlr-player-layer">
        ${runnerMarkers}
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
    rlrState.phase === 'green' &&
    !!me &&
    me.online !== false &&
    !me.missed &&
    !me.finished;

  const isRed = rlrState.phase === 'red';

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

        <div class="rlr-phase ${isRed ? 'red' : 'green'}">
          <strong>
            ${isRed ? '🔴 RED LIGHT!' : '🟢 GREEN LIGHT!'}
          </strong>
          <span>
            ${isRed
              ? 'STOP! The catcher is watching!'
              : 'The catcher is facing away. Run!'}
          </span>
        </div>
      </div>

      ${redLightRunRenderArena(rlrState.players, isRed)}

      <p class="rlr-message">
        ${esc(rlrMessage)}
      </p>

      <div class="rlr-controls">
        <button
          class="rlr-foot"
          onclick="redLightRunStep('left')"
          ${canMove ? '' : 'disabled'}>
          ◀ LEFT FOOT
        </button>

        <button
          class="rlr-foot"
          onclick="redLightRunStep('right')"
          ${canMove ? '' : 'disabled'}>
          RIGHT FOOT ▶
        </button>
      </div>

      <p class="rlr-hint">
        Alternate left and right taps to run.
        Stop immediately when the light turns red!
      </p>

    </div>
  `;

  redLightRunRenderClock();
}

function redLightRunStop() {
  clearInterval(rlrTimer);

  rlrTimer = null;
  rlrState = null;
  rlrMessage = '';
}
