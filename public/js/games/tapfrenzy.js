
'use strict';

function tapFrenzyCountUpdate(data) {
  const count = Number(data?.count);

  if (!Number.isFinite(count)) return;

  tapCount = count;

  const score = $('#tfScore');
  if (score) {
    score.textContent = String(count);
  }
}

function tapFrenzyStart(data) {
  gameLocked = false;
  tapCount = 0;

  socket.off('tf:count', tapFrenzyCountUpdate);
  socket.on('tf:count', tapFrenzyCountUpdate);

  const duration = Number(data?.ms) || 10000;
  const end = Date.now() + duration;

  show(`
    <div class="tf-stage">
      <h2 class="tf-title">👆 Tap Frenzy</h2>
      <p class="tf-instruction">Tap as many times as you can!</p>

      <div class="tf-score-card">
        <small>YOUR TAPS</small>
        <strong id="tfScore">0</strong>
      </div>

      <div class="tf-clock" id="tapClock">
        ${(duration / 1000).toFixed(1)}s
      </div>

      <div class="pad tf-pad" id="gamePad">
        <span class="tf-pad-icon">👆</span>
        <strong>TAP!</strong>
        <small>Go crazy!</small>
      </div>

      <p id="toast" class="tf-message">Ready, set, tap! ✨</p>
    </div>
  `);

  const pad = $('#gamePad');

  // Prevent mobile browser zoom and gesture interference.
  pad.style.touchAction = 'none';
  pad.style.userSelect = 'none';
  pad.style.webkitUserSelect = 'none';
  pad.style.webkitTouchCallout = 'none';

  pad.onpointerdown = event => {
    event.preventDefault();

    if (gameLocked) return;

    tapCount++;
    partySfx('tap');
    socket.emit('input', { type: 'tap' });

    const score = $('#tfScore');
    if (score) {
      score.textContent = tapCount;
      score.classList.remove('tf-score-pop');
      void score.offsetWidth;
      score.classList.add('tf-score-pop');
    }

    pad.classList.remove('tf-pressed');
    void pad.offsetWidth;
    pad.classList.add('tf-pressed');

    clearTimeout(pad.pressTimer);
    pad.pressTimer = setTimeout(() => {
      pad.classList.remove('tf-pressed');
    }, 110);

    const rect = pad.getBoundingClientRect();
    const float = document.createElement('span');

    float.className = 'tf-float';
    float.textContent = '+1';
    float.style.left = `${event.clientX - rect.left}px`;
    float.style.top = `${event.clientY - rect.top}px`;

    pad.appendChild(float);

    float.addEventListener('animationend', () => {
      float.remove();
    }, { once: true });

    if ($('#toast')) {
      $('#toast').textContent = 'Keep going! 💖';
    }
  };

  clearInterval(gameTimer);

  gameTimer = setInterval(() => {
    const left = end - Date.now();

    if (left <= 0) {
      gameLocked = true;
      clearInterval(gameTimer);

      $('#tapClock').textContent = '0.0s';
      pad.onpointerdown = null;

      pad.classList.remove('tf-pressed');
      pad.classList.add('tf-timeup');

      pad.innerHTML = `
        <span class="tf-pad-icon">🏆</span>
        <strong>TIME UP!</strong>
        <small>${tapCount} taps!</small>
      `;

      if ($('#toast')) {
        $('#toast').textContent = 'Amazing tapping! 🎉';
      }
    } else {
      $('#tapClock').textContent = (left / 1000).toFixed(1) + 's';

      if (left <= 3000) {
        $('#tapClock').classList.add('tf-clock-urgent');
      }
    }
  }, 50);
}

