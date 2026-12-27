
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
  if (data?.playerId === uid) {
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

function redLightRunRender() {
  if (!rlrState) return;

  const me = rlrState.players.find(p => p.id === uid);
  const canMove =
    rlrState.phase === 'green' &&
    !!me &&
    me.online &&
    !me.missed &&
    !me.finished;

  const isRed = rlrState.phase === 'red';

  const players = [...rlrState.players].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.progress - a.progress;
  });

  const lanes = players.map(p => `
    <div class="rlr-runner ${p.id === uid ? 'mine' : ''}">
      <div class="rlr-runner-info">
        <span class="jelly-player">
          ${jellyAvatar(p, 0, rlrState.players)}
          <strong>${esc(p.name)}</strong>
        </span>
        <span class="rlr-progress-label">
          ${p.finished
            ? `🏁 Finished #${p.finishOrder}`
            : p.missed
              ? 'Disconnected'
              : `${Math.round(p.progress)}%`}
        </span>
      </div>

      <div class="rlr-track">
        <div
          class="rlr-fill"
          style="width:${Math.max(0, Math.min(100, p.progress))}%">
        </div>
        <span class="rlr-runner-marker"
          style="left:${Math.max(0, Math.min(100, p.progress))}%">
          ${p.finished ? '🏁' : p.avatar}
        </span>
      </div>
    </div>
  `).join('');

  ui.classList.remove('lobby-screen');

  ui.innerHTML = `
    <div class="rlr-shell">
      <div class="big">🚦</div>
      <h1>Red Light Run</h1>

      <div class="rlr-topbar">
        <div class="rlr-timer-box">
          <span>TIME LEFT</span>
          <strong id="rlrTimer">2:00</strong>
        </div>

        <div class="rlr-phase ${isRed ? 'red' : 'green'}">
          <strong>${isRed ? '🔴 RED LIGHT!' : '🟢 GREEN LIGHT!'}</strong>
          <span>
            ${isRed
              ? 'STOP! The catcher is watching!'
              : 'The catcher is facing away. Run!'}
          </span>
        </div>
      </div>

      <div class="rlr-arena ${isRed ? 'watching' : 'running'}">
        <div class="rlr-catcher">
          <span>${isRed ? '👀' : '🧍‍♀️'}</span>
          <strong>${isRed ? 'I SEE YOU!' : 'CATCHER'}</strong>
        </div>

        <div class="rlr-finish-line">
          🏁 FINISH
        </div>
      </div>

      <p class="rlr-message">${esc(rlrMessage)}</p>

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

      <div class="rlr-roster">
        <h3>Race progress</h3>
        ${lanes}
      </div>
    </div>
  `;

  renderJellyPlayerArena();
  redLightRunRenderClock();
}

function redLightRunStop() {
  clearInterval(rlrTimer);
  rlrTimer = null;
  rlrState = null;
  rlrMessage = '';
}
