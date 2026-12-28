
'use strict';

let cpState = null;
let cpClock = null;
let cpFeedback = '';
let cpLocked = false;

function colorPanicStartClock() {
    clearInterval(cpClock);
  
    function updateClock() {
      if (!cpState) {
        clearInterval(cpClock);
        cpClock = null;
        return;
      }
  
      const remaining = Math.max(
        0,
        Number(cpState.endsAt || 0) - Date.now()
      );
  
      const duration = Number(cpState.durationMs) || 60000;
      const timer = document.querySelector('#cpTimer');
      const progress = document.querySelector('.cp-progress-fill');
  
      if (timer) {
        timer.textContent = `${Math.ceil(remaining / 1000)}s`;
        timer.classList.toggle('urgent', remaining <= 10000);
      }
  
      if (progress) {
        progress.style.width =
          `${Math.max(0, Math.min(100, remaining / duration * 100))}%`;
      }
  
      if (remaining <= 0 && cpState.endsAt > 0) {
        clearInterval(cpClock);
        cpClock = null;
        cpLocked = true;
  
        document.querySelectorAll('.cp-answer').forEach(button => {
          button.disabled = true;
        });
      }
    }
  
    // Update immediately, not one interval later. This prevents the
    // timer from briefly showing the hard-coded 60s on each question.
    updateClock();
    cpClock = setInterval(updateClock, 100);
  }

function colorPanicQuestion(data) {
    cpState = {
      ...cpState,
      ...data,
      score: Number(data.score ?? cpState?.score ?? 0)
    };
  
    cpLocked = false;
  
    // Keep the previous answer feedback visible on the next question.
    // It will be replaced when the player submits another answer.
    colorPanicRender();
}

function colorPanicStart(data = {}) {
    cpState = {
      ...cpState,
      ...data,
      endsAt: Number(data.endsAt) || cpState?.endsAt || 0,
      durationMs: Number(data.durationMs) || cpState?.durationMs || 60000,
      score: Number(data.score ?? cpState?.score ?? 0)
    };
  
    cpLocked = false;
  
    clearInterval(cpClock);
    colorPanicRender();
}

function colorPanicCountdown(data) {
    const seconds = Number(data?.seconds) || 3;
    let countdown = document.querySelector('#cpCountdown');
  
    // Build the countdown screen only once. Later ticks update the
    // number in place instead of rebuilding the page and moving scroll.
    if (!countdown) {
      show(`
        <div class="cp-screen">
          <div class="cp-logo">🌈</div>
          <h1>Color Panic!</h1>
          <div id="cpCountdown" class="cp-countdown">${seconds}</div>
          <p>Get ready to identify the FONT COLOUR!</p>
        </div>
      `);
      return;
    }
  
    countdown.textContent = seconds;
}

function colorPanicAnswer(answer) {
  if (!socket?.connected || cpLocked || !cpState?.word) return;

  cpLocked = true;

  document.querySelectorAll('.cp-answer').forEach(button => {
    button.disabled = true;
  });

  socket.emit('input', {
    type: 'colorpanic:answer',
    answer
  });
}

function colorPanicAnswerResult(data) {
  if (!cpState) return;

  cpState.score = Number(data?.score) || 0;
  cpFeedback = data?.correct ? 'Correct! 🎉' : 'Not quite!';

  const score = document.querySelector('#cpScore');
  if (score) score.textContent = cpState.score;

  const feedback = document.querySelector('#cpFeedback');
  if (feedback) {
    feedback.textContent = cpFeedback;
    feedback.className = data?.correct
      ? 'cp-feedback correct'
      : 'cp-feedback wrong';
  }
}

function colorPanicRender() {
  if (!cpState?.word) return;

  const choices = Array.isArray(cpState.choices)
    ? cpState.choices
    : [];

  show(`
    <div class="cp-screen">
      <div class="cp-header">
        <div class="cp-stat">
          <span>⏱️ TIME</span>
          <strong id="cpTimer">--s</strong>
        </div>
        <div class="cp-stat">
          <span>⭐ SCORE</span>
          <strong id="cpScore">${Number(cpState.score) || 0}</strong>
        </div>
      </div>

      <div class="cp-progress">
        <div class="cp-progress-fill"></div>
      </div>

      <h1>Color Panic!</h1>
      <p class="cp-instruction">
        What COLOUR is the text?
      </p>

      <div class="cp-question-card">
        <div class="cp-word"
          style="color:${esc(cpState.color)}">
          ${esc(cpState.word)}
        </div>
      </div>

      <div id="cpFeedback" class="cp-feedback">
        ${esc(cpFeedback)}
      </div>

      <div class="cp-answers">
        ${choices.map(choice => `
          <button
            class="cp-answer"
            onclick="colorPanicAnswer('${esc(choice)}')"
            ${cpLocked ? 'disabled' : ''}>
            ${esc(choice)}
          </button>
        `).join('')}
      </div>

      <p class="cp-hint">
        Ignore the word. Identify its font colour!
      </p>
    </div>
  `);

  colorPanicStartClock();
}

function colorPanicStop() {
  clearInterval(cpClock);
  cpClock = null;
  cpState = null;
  cpFeedback = '';
  cpLocked = true;
}
