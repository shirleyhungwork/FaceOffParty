
function perfectFiveStart(data) {
  gameLocked = false;
  holdStarted = 0;

  const duration = Number(data?.ms) || 12000;
  const end = Date.now() + duration;

  show(`
    <div class="pf-stage">
      <h2 class="pf-title">🎯 Perfect Five</h2>
      <p class="pf-instruction">
        Hold the button, then release at exactly 5.00 seconds!
      </p>

      <div class="pf-timer-wrap">
        <div class="pf-timer-label">YOUR TIME</div>
        <div class="pf-timer" id="holdTimer">0.00</div>
        <div class="pf-timer-unit">SECONDS</div>
      </div>

      <div class="pad pf-pad" id="gamePad">
        <span class="pf-pad-icon">👆</span>
        <strong>HOLD!</strong>
        <small>Press and keep holding</small>
      </div>

      <p id="toast" class="pf-message">
        Release as close to 5.00 seconds as possible!
      </p>
    </div>
  `);

  const pad = $('#gamePad');
  const timer = $('#holdTimer');

  pad.onpointerdown = e => {
    if (gameLocked || holdStarted) return;

    e.preventDefault();

    holdStarted = performance.now();
    pad.setPointerCapture?.(e.pointerId);

    pad.classList.remove('pf-released');
    pad.classList.add('pf-holding');

    pad.innerHTML = `
      <span class="pf-pad-icon">💪</span>
      <strong>HOLDING!</strong>
      <small>Keep holding...</small>
    `;

    socket.emit('input', { type: 'down' });

    holdInterval = setInterval(() => {
      const t = (performance.now() - holdStarted) / 1000;

      if (timer) {
        timer.textContent = t < 1.5 ? t.toFixed(2) : '?.??';
        timer.classList.toggle('pf-timer-hot', t >= 4.5 && t <= 5.5);
      }
    }, 30);
  };

  const release = () => {
    if (!holdStarted || gameLocked) return;

    gameLocked = true;
    clearInterval(holdInterval);

    socket.emit('input', { type: 'up' });

    pad.classList.remove('pf-holding');
    pad.classList.add('pf-released');

    pad.innerHTML = `
      <span class="pf-pad-icon">✨</span>
      <strong>RELEASED!</strong>
      <small>Let's see how close!</small>
    `;

    if (timer) {
      timer.textContent = '';
      timer.classList.remove('pf-timer-hot');
    }

    const toast = $('#toast');
    if (toast) {
      toast.textContent = 'Nice timing! 🎉';
    }
  };

  pad.onpointerup = release;
  pad.onpointercancel = release;

  clearInterval(gameTimer);

  gameTimer = setInterval(() => {
    if (Date.now() >= end) {
      clearInterval(gameTimer);

      if (!gameLocked) {
        gameLocked = true;
        clearInterval(holdInterval);

        pad.classList.remove('pf-holding');
        pad.classList.add('pf-timeup');
        pad.innerHTML = `
          <span class="pf-pad-icon">⏰</span>
          <strong>TIME UP!</strong>
          <small>Round finished</small>
        `;

        if ($('#toast')) {
          $('#toast').textContent = 'Time is up!';
        }
      }
    }
  }, 100);
}
