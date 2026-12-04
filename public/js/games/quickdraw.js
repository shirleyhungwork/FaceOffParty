'use strict';

function quickDrawWait(){
  gameLocked=false;
  show(`<h2>Quick Draw</h2><p>Wait for green. Tap too early and you score zero.</p><div class="pad" id="gamePad" style="background:var(--ac2)">WAIT…</div><p id="toast">Don't tap yet!</p>`);
  $('#gamePad').onpointerdown=()=>{if(!gameLocked){gameLocked=true;socket.emit('input',{type:'tap'});$('#gamePad').textContent='Too soon!';}};
}
function quickDrawGo(){
  gameLocked=false;const pad=$('#gamePad');if(!pad)return;
  pad.style.background='var(--ok)';pad.textContent='TAP NOW!';
  $('#toast').textContent='Tap as quickly as you can!';
  pad.onpointerdown=()=>{if(gameLocked)return;gameLocked=true;socket.emit('input',{type:'tap'});pad.textContent='Recorded!';};
}

