'use strict';

function quickDrawWait(){
  gameLocked = false;

  show(`
    <h2>Quick Draw</h2>
    <p>Wait for green. An early tap is a FOUL!</p>
    <div class="pad" id="gamePad" style="background:var(--ac2)">
      WAIT…
    </div>
    <p id="toast">Don't tap yet!</p>
  `);

  $('#gamePad').onpointerdown = () => {
    if(gameLocked) return;

    gameLocked = true;
    socket.emit('input', {type:'tap'});

    $('#gamePad').textContent = 'FOUL!';
    $('#gamePad').style.background = 'var(--bad)';
    $('#toast').textContent = 'False start! You are disqualified this round.';
  };
}

function quickDrawGo(){
  const pad = $('#gamePad');
  if(!pad) return;

  // Do not unlock a player who already committed a false start.
  if(gameLocked) return;

  pad.style.background = 'var(--ok)';
  pad.textContent = 'TAP NOW!';

  $('#toast').textContent = 'Tap as quickly as you can!';

  pad.onpointerdown = () => {
    if(gameLocked) return;

    gameLocked = true;
    socket.emit('input', {type:'tap'});
    pad.textContent = 'RECORDED!';
  };
}
