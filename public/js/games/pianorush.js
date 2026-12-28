
'use strict';

let prState = null;
let prClock = null;
let prAudioContext = null;
let prKeyHandler = null;
let prStarted = false;

const PR_LANES = [
  { key: 'A', color: '#4f9df8', name: 'Blue' },
  { key: 'S', color: '#a77af5', name: 'Purple' },
  { key: 'D', color: '#36c99a', name: 'Green' },
  { key: 'F', color: '#ffb34f', name: 'Orange' }
];

function pianoRushPrepareAudio() {
  if (!prAudioContext) {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return;

    prAudioContext = new AudioContextClass();
  }

  if (prAudioContext.state === 'suspended') {
    prAudioContext.resume().catch(() => {});
  }
}

function pianoRushPlayNote(lane) {
  if (!prAudioContext || lane < 0 || lane > 3) return;

  const frequencies = [
    261.63, // Do — C4
    293.66, // Re — D4
    329.63, // Mi — E4
    349.23  // Fa — F4
  ];

  const now = prAudioContext.currentTime;
  const oscillator = prAudioContext.createOscillator();
  const gain = prAudioContext.createGain();

  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(
    frequencies[lane],
    now
  );

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.22, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

  oscillator.connect(gain);
  gain.connect(prAudioContext.destination);

  oscillator.start(now);
  oscillator.stop(now + 0.43);
}

function pianoRushCountdown(data = {}) {
  const seconds = Number(data.seconds) || 3;
  let countdown = document.querySelector('#prCountdown');

  if (!countdown) {
    pianoRushStop();

    show(`
      <div class="pr-countdown-screen">
        <div class="pr-logo">🎹</div>
        <h1>Piano Rush!</h1>
        <div id="prCountdown" class="pr-countdown">${seconds}</div>
        <p>Get ready to hit the matching keys!</p>
        <div class="pr-key-preview">
          ${PR_LANES.map(lane => `
            <span style="background:${lane.color}">${lane.key}</span>
          `).join('')}
        </div>
      </div>
    `);
    return;
  }

  countdown.textContent = seconds;
}

function pianoRushStart(data = {}) {
  pianoRushStop();

  prState = {
    score: Number(data.score) || 0,
    endsAt: Number(data.endsAt) || Date.now() + 60000,
    durationMs: Number(data.durationMs) || 60000,
    lane: null,
    noteId: null,
    notes: [],
    noteDurationMs: 1800,
    locked: false
  };

  prStarted = true;

  show(`
    <div class="pr-screen">
      <div class="pr-header">
        <div class="pr-stat">
          <span>⏱️ TIME</span>
          <strong id="prTimer">60s</strong>
        </div>
        <div class="pr-stat">
          <span>⭐ SCORE</span>
          <strong id="prScore">0</strong>
        </div>
      </div>

      <div class="pr-progress">
        <div id="prProgressFill"></div>
      </div>

      <h1>🎹 Piano Rush</h1>
      <p class="pr-instruction">
        Hit the matching lane before the tile reaches the bottom!
      </p>

      <div class="pr-board">
        <div class="pr-lane" data-lane="0">
            <div class="pr-lane-key">A</div>
            <div class="pr-notes" id="prNotes0"></div>
        </div>
        <div class="pr-lane" data-lane="1">
            <div class="pr-lane-key">S</div>
            <div class="pr-notes" id="prNotes1"></div>
        </div>
        <div class="pr-lane" data-lane="2">
            <div class="pr-lane-key">D</div>
            <div class="pr-notes" id="prNotes2"></div>
        </div>
        <div class="pr-lane" data-lane="3">
            <div class="pr-lane-key">F</div>
            <div class="pr-notes" id="prNotes3"></div>
        </div>
      </div>

      <div class="pr-hit-line">
        <span>HIT HERE</span>
      </div>

      <div class="pr-controls">
        ${PR_LANES.map((lane, index) => `
          <button
            type="button"
            class="pr-control"
            data-pr-lane="${index}"
            style="--lane-color:${lane.color}"
            onclick="pianoRushTap(${index})">
            <strong>${lane.key}</strong>
            <span>${lane.name}</span>
          </button>
        `).join('')}
      </div>

      <div id="prFeedback" class="pr-feedback">
        Get ready!
      </div>
      <p class="pr-hint">
        Keyboard: A · S · D · F
      </p>
    </div>
  `);

  pianoRushStartClock();
  pianoRushInstallKeyboard();
}

function pianoRushNote(data = {}) {
    if (!prStarted || !prState) return;
  
    const notes = Array.isArray(data.notes) ? data.notes : [];
  
    if (!notes.length) return;
  
    const firstNote = notes[0];
    const noteId = Number(firstNote.noteId);
  
    if (
      !Number.isInteger(noteId) ||
      !Number.isInteger(Number(firstNote.lane)) ||
      Number(firstNote.lane) < 0 ||
      Number(firstNote.lane) > 3
    ) {
      return;
    }
  
    // Ignore stale queue updates.
    if (prState.noteId !== null && noteId < prState.noteId) {
      return;
    }
  
    prState.notes = notes;
    prState.lane = Number(firstNote.lane);
    prState.noteId = noteId;
    prState.score = Number(data.score ?? prState.score);
    prState.locked = false;
  
    const score = document.querySelector('#prScore');
    if (score) score.textContent = prState.score;
  
    // Render all five queued tiles across the four lanes.
    for (let lane = 0; lane < 4; lane++) {
      const container = document.querySelector(`#prNotes${lane}`);
      if (!container) continue;
  
      const laneNotes = notes
        .map((note, index) => ({ ...note, queueIndex: index }))
        .filter(note => Number(note.lane) === lane);
  
      container.innerHTML = laneNotes.map(note => `
        <div
          class="pr-note ${note.queueIndex === 0 ? 'pr-note-target' : ''}"
          data-note-id="${Number(note.noteId)}"
          style="--queue-index:${note.queueIndex}">
          ♪
        </div>
      `).join('');
    }
  
    document.querySelectorAll('.pr-lane').forEach(el => {
      el.classList.remove('target');
    });
  
    document.querySelector(
      `.pr-lane[data-lane="${prState.lane}"]`
    )?.classList.add('target');
  
    document.querySelectorAll('.pr-control').forEach(button => {
      button.disabled = false;
    });
  
    const feedback = document.querySelector('#prFeedback');
    if (feedback) {
      feedback.textContent = 'Hit the front tile!';
      feedback.className = 'pr-feedback';
    }
  }

function pianoRushTap(lane) {
    if (
        !socket?.connected ||
        !prStarted ||
        !prState ||
        prState.locked ||
        prState.noteId === null
    ) {
        return;
    }

    if (!Number.isInteger(Number(lane)) || lane < 0 || lane > 3) {
        return;
    }

    pianoRushPrepareAudio();

    socket.emit('input', {
        type: 'pianorush:tap',
        lane: Number(lane),
        noteId: prState.noteId
    });
}

function pianoRushHit(data = {}) {
  if (!prState) return;

  pianoRushPlayNote(Number(data.lane));

  prState.score = Number(data.score) || 0;

  const score = document.querySelector('#prScore');
  if (score) score.textContent = prState.score;

  const feedback = document.querySelector('#prFeedback');
  if (feedback) {
    feedback.textContent = 'Perfect! 🎵 +1';
    feedback.className = 'pr-feedback hit';
  }

  const lane = Number(data.lane);
  const laneElement = document.querySelector(
    `.pr-lane[data-lane="${lane}"]`
  );

  if (laneElement) {
    laneElement.classList.remove('hit');
    void laneElement.offsetWidth;
    laneElement.classList.add('hit');
  }
}

function pianoRushMiss(data = {}) {
    if (!prState) return;
  
    // The queue is not changed on a wrong key.
    const feedback = document.querySelector('#prFeedback');
  
    if (feedback) {
      feedback.textContent = 'Wrong key! Hit the front tile correctly.';
      feedback.className = 'pr-feedback miss';
    }
  
    const lane = Number(data.correctLane);
  
    document.querySelectorAll('.pr-lane').forEach(el => {
      el.classList.remove('target');
    });
  
    document.querySelector(
      `.pr-lane[data-lane="${lane}"]`
    )?.classList.add('target');
  }

function pianoRushStartClock() {
  clearInterval(prClock);

  function update() {
    if (!prState) {
      clearInterval(prClock);
      prClock = null;
      return;
    }

    const remaining = Math.max(
      0,
      prState.endsAt - Date.now()
    );

    const timer = document.querySelector('#prTimer');
    const progress = document.querySelector('#prProgressFill');

    if (timer) {
      timer.textContent = `${Math.ceil(remaining / 1000)}s`;
      timer.classList.toggle('urgent', remaining <= 10000);
    }

    if (progress) {
      progress.style.width =
        `${Math.max(0, Math.min(100,
          remaining / prState.durationMs * 100
        ))}%`;
    }

    if (remaining <= 0) {
      document.querySelectorAll('.pr-control').forEach(button => {
        button.disabled = true;
      });
    }
  }

  update();
  prClock = setInterval(update, 100);
}

function pianoRushInstallKeyboard() {
  pianoRushRemoveKeyboard();

  const keys = {
    a: 0,
    s: 1,
    d: 2,
    f: 3
  };

  prKeyHandler = event => {
    if (
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return;
    }

    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (
        target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      )
    ) {
      return;
    }

    const lane = keys[event.key.toLowerCase()];
    if (lane === undefined) return;

    event.preventDefault();
    pianoRushTap(lane);
  };

  window.addEventListener('keydown', prKeyHandler);
}

function pianoRushRemoveKeyboard() {
  if (prKeyHandler) {
    window.removeEventListener('keydown', prKeyHandler);
    prKeyHandler = null;
  }
}

function pianoRushStop() {
  clearInterval(prClock);
  prClock = null;

  pianoRushRemoveKeyboard();

  prState = null;
  prStarted = false;
}
