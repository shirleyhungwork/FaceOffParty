'use strict';

function perfectFiveStart(data){
  gameLocked=false;holdStarted=0;const duration=Number(data?.ms)||12000;const end=Date.now()+duration;
  show(`<h2>Perfect Five</h2><p>Hold the button, then release at exactly 5.00 seconds. The timer hides after 1.5 seconds!</p><div class="pad" id="gamePad" style="background:var(--ac);touch-action:none">HOLD</div><h1 id="holdTimer">0.00</h1><p id="toast">Press and hold, then release.</p>`);
  const pad=$('#gamePad');
  pad.onpointerdown=e=>{if(gameLocked||holdStarted)return;holdStarted=performance.now();pad.setPointerCapture?.(e.pointerId);socket.emit('input',{type:'down'});holdInterval=setInterval(()=>{const t=(performance.now()-holdStarted)/1000;$('#holdTimer').textContent=t<1.5?t.toFixed(2):'?.??';},30);};
  const release=()=>{if(!holdStarted||gameLocked)return;gameLocked=true;clearInterval(holdInterval);socket.emit('input',{type:'up'});pad.textContent='Released!';$('#holdTimer').textContent='';};
  pad.onpointerup=release;pad.onpointercancel=release;
  clearInterval(gameTimer);gameTimer=setInterval(()=>{if(Date.now()>=end){clearInterval(gameTimer);if(!gameLocked){gameLocked=true;$('#gamePad').textContent='Time!';}}},100);
}

