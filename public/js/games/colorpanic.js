
'use strict';

let cpState = null;
let cpClock = null;
let cpFeedback = '';
let cpLocked = false;

function colorPanicStart(data = {}) {
    cpState = {
      ...cpState,
      ...data,
      endsAt: Number(data.endsAt) || cpState?.endsAt || 0,
      score: Number(data.score ?? cpState?.score ?? 0)
    };
  
    cpLocked = false;
    cpFeedback = '';
  
    clearInterval(cpClock);
    colorPanicRender();
    colorPanicStartClock();
}

function colorPanicQuestion(data) {
  cpState = {
    ...cpState,
    ...data,
    score: Number(data.score ?? cpState?.score ?? 0)
  };

  cpLocked = false;
  cpFeedback = '';
  colorPanicRender();
  colorPanicStartClock();
}

function colorPanicStartClock() {
  clearInterval(cpClock);

  cpClock = setInterval(() => {
    if (!cpState) {
      clearInterval(cpClock);
      return;
    }

    const remaining = Math.max(
      0,
      Number(cpState.endsAt || 0) - Date.now()
    );

    const timer = document.querySelector('#cpTimer');

    if (timer) {
      timer.textContent = `${Math.ceil(remaining / 1000)}s`;
      timer.classList.toggle('urgent', remaining <= 10000);
    }

    if (remaining <= 0) {
      clearInterval(cpClock);
      cpLocked = true;

      document.querySelectorAll('.cp-answer')
        .forEach(button => button.disabled = true);
    }
  }, 100);
}

function colorPanicCountdown(data) {
  cpState = {
    score: 0,
    endsAt: 0,
    ...cpState
  };

  show(`
    <div class="cp-screen">
      <div class="cp-logo">🌈</div>
      <h1>Color Panic!</h1>
      <div class="cp-countdown">${Number(data?.seconds) || 3}</div>
      <p>Get ready to identify the FONT COLOUR!</p>
    </div>
  `);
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
          <strong id="cpTimer">60s</strong>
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
