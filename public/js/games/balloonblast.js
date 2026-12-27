
'use strict';

let bbState = null;
let bbMessage = '';
let bbSubmitting = false;

function balloonBlastStart(data) {
  bbState = data;
  bbMessage = 'Get ready...';
  bbSubmitting = false;
  bbRender();
}

function balloonBlastUpdate(data) {
  bbState = data;
  bbSubmitting = false;
  bbRender();
}

function balloonBlastGuessResult(data) {
  const name = bbState?.players?.find(
    p => p.id === data.playerId
  )?.name || 'Player';

  bbMessage = data.result === 'too-low'
    ? `${name} guessed ${data.guess}. Too low!`
    : `${name} guessed ${data.guess}. Too high!`;

  if (bbState) {
    bbState.minRange = data.minRange;
    bbState.maxRange = data.maxRange;
  }

  bbRender();
}

function balloonBlastPop(data) {
  const balloon = document.querySelector('.bb-balloon');

  bbMessage = `${
    bbState?.players?.find(p => p.id === data.playerId)?.name || 'A player'
  } guessed correctly! Balloon popped!`;

  const message = document.querySelector('#bbMessage');
  if (message) message.textContent = bbMessage;

  if (balloon) {
    balloon.classList.add('popping');
  }
}


function bbSubmitGuess() {
  if (!bbState || bbSubmitting || !socket?.connected) return;

  const input = document.querySelector('#bbGuess');
  const guess = Number(input?.value);

  // Explicitly close the mobile keyboard before updating the game screen.
  input?.blur();
  document.querySelector('#ui')?.classList.remove('bb-input-focused');

  if (
    !Number.isInteger(guess) ||
    guess < bbState.minRange ||
    guess > bbState.maxRange
  ) {
    bbMessage = `Enter a whole number from ${bbState.minRange} to ${bbState.maxRange}.`;
    bbRender();
    return;
  }

  bbSubmitting = true;

  const button = document.querySelector('#bbSubmit');
  if (button) {
    button.disabled = true;
    button.textContent = 'Submitting...';
  }

  socket.emit('input', {
    type: 'balloonblast:guess',
    guess,
  });
}


function bbSubmitGuess() {
  if (!bbState || bbSubmitting || !socket?.connected) return;

  const input = document.querySelector('#bbGuess');
  const guess = Number(input?.value);

  if (
    !Number.isInteger(guess) ||
    guess < bbState.minRange ||
    guess > bbState.maxRange
  ) {
    bbMessage = `Enter a whole number from ${bbState.minRange} to ${bbState.maxRange}.`;
    bbRender();
    return;
  }

  bbSubmitting = true;

  const button = document.querySelector('#bbSubmit');
  if (button) button.disabled = true;

  socket.emit('input', {
    type: 'balloonblast:guess',
    guess,
  });
}

function balloonBlastError(data) {
  bbSubmitting = false;
  bbMessage = data?.message || 'That guess was not accepted.';
  bbRender();
}

function bbRender() {
  if (!bbState) return;

  const me = bbState.activePlayerId === uid;
  const active = new Set(bbState.activePlayerIds || []);
  const eliminated = new Set(bbState.eliminatedPlayers || []);

  const players = (bbState.players || []).map(p => `
    <div class="bb-player ${
      eliminated.has(p.id) ? 'eliminated' : ''
    } ${p.id === bbState.activePlayerId ? 'active' : ''}">
      <span class="jelly-player">
        ${jellyAvatar(p,0,bbState.players)}
        <span>${esc(p.name)}</span>
      </span>
      <span>
        ${
          eliminated.has(p.id)
            ? '💥 Out'
            : active.has(p.id)
              ? (p.id === bbState.activePlayerId ? '🎯 Turn' : 'Playing')
              : 'Disconnected'
        }
      </span>
    </div>
  `).join('');

  show(`
    <div class="bb-shell">
      <div class="big">🎈</div>
      <h1>Balloon Blast</h1>
      <p>Guess the secret number. Don't pop your balloon!</p>

      <div class="bb-range">
        <span>Current range</span>
        <strong>${bbState.minRange} – ${bbState.maxRange}</strong>
      </div>

      <div class="bb-balloon-wrap">
        <div class="bb-balloon" id="bbBalloon">
          <span>🎈</span>
        </div>
      </div>

      
      <div class="bb-turn">
        ${
          me
            ? `<strong>It's your turn!</strong>`
            : (() => {
                const current=bbState.players?.find(
                  p=>p.id===bbState.activePlayerId
                );
                return current
                  ? `<span class="jelly-player">
                      ${jellyAvatar(current,0,bbState.players)}
                      <strong> ${esc(current.name)}'s turn</strong>
                    </span>`
                  : 'Waiting for the next player…';
              })()
        }
      </div>

      <p id="bbMessage">${esc(bbMessage)}</p>

      ${
        me
          ? `
            <div class="bb-input">
              <input
                id="bbGuess"
                type="number"
                inputmode="numeric"
                min="${bbState.minRange}"
                max="${bbState.maxRange}"
                placeholder="${bbState.minRange}–${bbState.maxRange}"
                ${bbSubmitting ? 'disabled' : ''}
              >
              <button
                id="bbSubmit"
                onclick="bbSubmitGuess()"
                ${bbSubmitting ? 'disabled' : ''}
              >Guess!</button>
            </div>
          `
          : '<p class="muted">Watch the balloon and wait for your turn.</p>'
      }

      <div class="bb-players">
        <h3>Players</h3>
        ${players}
      </div>
    </div>
  `);

  // Mobile keyboard: keep the input from causing layout zoom/scroll issues.
  const uiRoot = document.querySelector('#ui');
  const guessInput = document.querySelector('#bbGuess');

  uiRoot?.classList.remove('bb-input-focused');

  if (uiRoot && guessInput) {
    guessInput.addEventListener('focus', () => {
      uiRoot.classList.add('bb-input-focused');
    });

    guessInput.addEventListener('blur', () => {
      uiRoot.classList.remove('bb-input-focused');
    });
  }
}
