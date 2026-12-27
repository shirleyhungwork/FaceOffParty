
'use strict';

let mmState = null;
let mmClock = null;
let mmMessage = '';
let mmSecretNumber = null;

let mmPrivacyStage = 'visible';

function mmPrivacyEnabled() {
  return isHost && roomSnapshot?.shareScreen === true;
}

function mmPrivacyContinue() {
  mmPrivacyStage = 'viewing';
  mastermindRender();
}

function mmPrivacyReady() {
  mmPrivacyStage = 'hidden';
  mastermindRender();
}

function mmPrivacyLookAgain() {
  mmPrivacyStage = 'viewing';
  mastermindRender();
}


function mastermindStart(data) {
    mmState = data;
  
    // Preserve the private number if it arrived before the start event.
    if (data?.secretNumber !== undefined && data?.secretNumber !== null) {
      mmSecretNumber = data.secretNumber;
    }
  
    // Only the host who selected screen sharing gets the privacy warning.
    if (isHost && roomSnapshot?.shareScreen === true) {
      mmPrivacyStage = 'warning';
    } else {
      mmPrivacyStage = 'visible';
    }
  
    mmMessage = '';
    clearInterval(mmClock);
  
    mastermindRender();
  
    mmClock = setInterval(() => {
      if (!mmState || mmState.phase !== 'seating') {
        clearInterval(mmClock);
        return;
      }
  
      const timer = document.querySelector('#mmTimer');
  
      if (timer) {
        const seconds = Math.max(
          0,
          Math.ceil((mmState.deadline - Date.now()) / 1000)
        );
  
        timer.textContent =
          `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      }
    }, 250);
}
  

function mastermindUpdate(data) {
  mmState = data;
  mastermindRender();
}

function mastermindSecret(data) {
    mmSecretNumber = data?.number ?? null;
    mmPrivacyStage = mmPrivacyEnabled() ? 'warning' : 'visible';
    mastermindRender();
}

function mmPrivacyContinue() {
    mmPrivacyStage = 'viewing';
    mastermindRender();
}

function mmPrivacyReady() {
    mmPrivacyStage = 'masked';
    mastermindRender();
}

function mmPrivacyLookAgain() {
    mmPrivacyStage = 'viewing';
    mastermindRender();
}

function mastermindReveal(data) {
  if (!mmState) return;

  const player = mmState.players.find(p => p.id === data.playerId);
  if (player) {
    player.number = data.number;
    player.revealed = true;
  }

  mmState.revealedCount = (mmState.revealedCount || 0) + 1;
  mmState.phase = 'revealing';

  mmMessage = `${player?.name || 'A player'} revealed number ${data.number}!`;
  mastermindRender(data.playerId);
}

function mastermindError(data) {
  mmMessage = data?.message || 'That action was not accepted.';
  mastermindRender();
}

function mmSend(action, data = {}) {
  if (!socket?.connected) {
    mmMessage = 'Connection lost. Please reconnect.';
    mastermindRender();
    return;
  }

  socket.emit('input', {
    type: `mastermind:${action}`,
    ...data,
  });
}

function mmRequestSwap(targetId) {
  mmSend('swap-request', { targetId });
}

function mmRespondSwap(requestId, accept) {
  mmSend('swap-response', { requestId, accept });
}

function mmChooseSeat(seat) {
  mmSend('seat', { seat });
}

function mmConfirmSeat() {
  mmSend('confirm');
}



function mastermindRender(animatedPlayerId = '') {
    if (!mmState) return;
  
    const me = mmState.players.find(p => p.id === uid);
    const mySeat = me?.seat ?? null;
    const confirmed = !!me?.confirmed;
    const seating = mmState.phase === 'seating';
    const pending = mmState.pendingRequests || [];
  
    const incoming = pending.filter(request => request.toId === uid);
    const outgoing = pending.some(request => request.fromId === uid);
  
    const busy = pending.some(
      request => request.fromId === uid || request.toId === uid
    );
  
    const playersBySeat = new Map(
      mmState.players
        .filter(p => p.seat !== null)
        .map(p => [p.seat, p])
    );
  
    const seats = Array.from(
      { length: mmState.playerCount },
      (_, index) => index + 1
    ).map(seat => {
      const player = playersBySeat.get(seat);
      const isMine = player?.id === uid;
      const canChoose = seating && !player && !confirmed;
      const canRequest = seating &&
        player &&
        !isMine &&
        mySeat !== null &&
        !busy;
  
      return `
        <div class="mm-seat ${
          isMine ? 'mine' : ''
        } ${
          player?.confirmed ? 'confirmed' : ''
        } ${
          player?.id === animatedPlayerId ? 'mm-reveal' : ''
        }">
          <div class="mm-seat-number">#${seat}</div>
          ${
            player
              ? `
                <div class="mm-player">
                  ${jellyAvatar(player, 0, mmState.players)}
                  <strong>${esc(player.name)}</strong>
                </div>
                <div class="mm-seat-status">
                  ${
                    player.revealed
                      ? `<span class="mm-secret-number">${player.number}</span>`
                      : player.confirmed
                        ? '✓ Confirmed'
                        : 'Choosing...'
                  }
                </div>
                ${
                  canRequest
                    ? `<button class="secondary mm-small"
                        onclick="mmRequestSwap('${esc(player.id)}')">
                        Request swap
                      </button>`
                    : ''
                }
              `
              : `
                <div class="mm-empty">Open seat</div>
                ${
                  canChoose
                    ? `<button class="mm-small"
                        onclick="mmChooseSeat(${seat})">
                        Sit here
                      </button>`
                    : ''
                }
              `
          }
        </div>
      `;
    }).join('');
  
    const incomingHtml = incoming.map(request => {
      const sender = mmState.players.find(p => p.id === request.fromId);
  
      return `
        <div class="mm-request">
          <strong>${esc(sender?.name || 'Player')}</strong>
          wants to swap seats with you.
          <div class="mm-request-actions">
            <button onclick="mmRespondSwap('${request.id}', true)">
              Accept swap
            </button>
            <button class="secondary"
              onclick="mmRespondSwap('${request.id}', false)">
              Decline
            </button>
          </div>
        </div>
      `;
    }).join('');
  
    const myStatus = !me
      ? 'You are not part of this game.'
      : mySeat === null
        ? 'Choose an open seat on the shared board.'
        : confirmed
          ? `You are confirmed in seat #${mySeat}.`
          : `You are sitting in seat #${mySeat}. Confirm when ready.`;
  
    const timer = Math.max(
      0,
      Math.ceil((mmState.deadline - Date.now()) / 1000)
    );
  
    const timerText =
      `${Math.floor(timer / 60)}:${String(timer % 60).padStart(2, '0')}`;
  
    const privacyEnabled =
      isHost && roomSnapshot?.shareScreen === true;
  
    let secretCard = '';
  
    if (mmSecretNumber !== null && seating) {
      if (!privacyEnabled) {
        secretCard = `
          <div class="mm-secret-card">
            <span>Your secret number</span>
            <strong>${mmSecretNumber}</strong>
            <small>Keep it secret! Don't show other players.</small>
          </div>
        `;
      } else if (mmPrivacyStage === 'warning') {
        secretCard = `
          <div class="mm-secret-card mm-privacy-card">
            <strong>🔒 Stop screen sharing first</strong>
            <p>
              Please stop sharing your screen before viewing your secret number.
            </p>
            <button onclick="mmPrivacyContinue()">
              Continue — show my number
            </button>
          </div>
        `;
      } else if (mmPrivacyStage === 'viewing') {
        secretCard = `
          <div class="mm-secret-card mm-privacy-card">
            <span>Your secret number</span>
            <strong>${mmSecretNumber}</strong>
            <small>Keep it secret!</small>
            <button onclick="mmPrivacyReady()">
              Ready — hide my number
            </button>
          </div>
        `;
      } else {
        // Do not render the number anywhere in the hidden state.
        secretCard = `
          <div class="mm-secret-card mm-privacy-card">
            <strong>Your number is hidden.</strong>
            <button class="secondary" onclick="mmPrivacyLookAgain()">
              Take a look again
            </button>
          </div>
        `;
      }
    }
  
    show(`
      <div class="mm-shell">
        <div class="big">🧠</div>
        <h1>Master Mind</h1>
  
        <p class="mm-subtitle">
          Guess your position from lowest to highest.
          Everyone has a unique secret number.
        </p>
  
        <div class="mm-timer-panel">
          <span>
            ${seating ? 'Time to choose your seat' : 'Revealing numbers'}
          </span>
          <strong id="mmTimer">${seating ? timerText : '—'}</strong>
        </div>
  
        <p class="mm-message">${esc(mmMessage || myStatus)}</p>
  
        ${secretCard}
  
        ${incomingHtml}
  
        <div class="mm-board">
          ${seats}
        </div>
  
        ${
          seating && mySeat !== null && !confirmed
            ? `<button class="mm-confirm"
                onclick="mmConfirmSeat()">
                Confirm my seat ✓
              </button>`
            : ''
        }
  
        ${
          seating && confirmed
            ? `<p class="mm-confirmed-note">
                Your seat is locked. An accepted swap will unlock both seats.
              </p>`
            : ''
        }
  
        ${
          seating && outgoing
            ? '<p class="muted">Your swap request is waiting for a response.</p>'
            : ''
        }
  
        ${
          mmState.phase === 'revealing'
            ? `<p class="mm-reveal-status">
                Revealed ${mmState.revealedCount || 0}
                of ${mmState.playerCount} numbers
              </p>`
            : ''
        }
  
        ${
          mmState.phase === 'finished'
            ? '<p>All numbers have been revealed!</p>'
            : ''
        }
  
        <p class="muted">
          Correct seat = 1 point. Incorrect seat = 0 points.
        </p>
      </div>
    `);
  }
  