
'use strict';
let qdFouled = false;

function quickDrawWait() {
  qdFouled = false;
  gameLocked = false;

  show(`
    <div class="qd-stage">
      <div class="qd-title">⚡ Quick Draw</div>
      <div class="qd-subtitle">Stay focused... wait for GO!</div>

      <div class="qd-arena qd-wait" id="qdArena">
        <div class="qd-sparkle">✦</div>
        <div class="qd-sparkle">✧</div>
        <div class="qd-sparkle">✦</div>

        <div class="pad qd-pad" id="gamePad">
          <span class="qd-pad-icon">🤫</span>
          <strong>WAIT...</strong>
          <small>Don't tap yet!</small>
        </div>
      </div>

      <p id="toast" class="qd-message">Ready... steady... 🎯</p>
    </div>
  `);

  $('#gamePad').onpointerdown = () => {
    if (gameLocked) return;

    gameLocked = true;

    socket.emit('input', { type: 'tap' });

    const pad = $('#gamePad');
    const arena = $('#qdArena');

    pad.classList.remove('qd-waiting');
    pad.classList.add('qd-foul');
    pad.innerHTML = `
      <span class="qd-pad-icon">💥</span>
      <strong>TOO SOON!</strong>
      <small>False start!</small>
    `;

    arena?.classList.add('qd-foul-arena');

    const toast = $('#toast');
    if (toast) {
      toast.textContent = 'Oops! You jumped the gun!';
    }
  };
}

function quickDrawGo() {
  // A player who false-started must remain disqualified.
  // Do not unlock their pad or install another tap handler.
  if (qdFouled) {
    gameLocked = true;

    const pad = $('#gamePad');
    const toast = $('#toast');

    if (pad) {
      pad.classList.remove('qd-waiting', 'qd-go', 'qd-recorded');
      pad.classList.add('qd-foul');
      pad.innerHTML = `
        <span class="qd-pad-icon">💥</span>
        <strong>FOUL!</strong>
        <small>False start — round over for you</small>
      `;
    }

    if (toast) {
      toast.textContent = 'You jumped the gun! No second attempt.';
    }

    return;
  }

  gameLocked = false;
  partySfx('go');

  const pad = $('#gamePad');
  if (!pad) return;

  const arena = $('#qdArena');

  pad.classList.remove('qd-waiting', 'qd-foul');
  pad.classList.add('qd-go');

  arena?.classList.remove('qd-foul-arena');
  arena?.classList.add('qd-go-arena');

  pad.innerHTML = `
    <span class="qd-pad-icon">⚡</span>
    <strong>GO!</strong>
    <small>TAP NOW!</small>
  `;

  const toast = $('#toast');
  if (toast) {
    toast.textContent = 'QUICK! QUICK! QUICK!';
  }

  pad.onpointerdown = () => {
    if (gameLocked || qdFouled) return;

    gameLocked = true;
    partySfx('success');
    socket.emit('input', { type: 'tap' });

    pad.classList.remove('qd-go');
    pad.classList.add('qd-recorded');

    pad.innerHTML = `
      <span class="qd-pad-icon">🎉</span>
      <strong>RECORDED!</strong>
      <small>Nice reaction!</small>
    `;

    if (toast) {
      toast.textContent = 'Great reflexes! ✨';
    }
  };
}