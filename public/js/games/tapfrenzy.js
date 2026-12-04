'use strict';

function tapFrenzyStart(data){
  gameLocked=false;
  tapCount=0;
  const duration=Number(data?.ms)||10000;
  const end=Date.now()+duration;
  show(`<h2>Tap Frenzy</h2>
    <p>Tap as many times as you can!</p>
    <div class="big" id="tapClock">${(duration/1000).toFixed(1)}s</div>
    <div class="pad" id="gamePad" style="background:var(--ac)">TAP!</div>
    <p id="toast">Go!</p>`);
  $('#gamePad').onpointerdown=()=>{
    if(gameLocked)return;
    tapCount++;
    socket.emit('input',{type:'tap'});
  };
  clearInterval(gameTimer);
  gameTimer=setInterval(()=>{
    const left=end-Date.now();
    if(left<=0){
      gameLocked=true;
      clearInterval(gameTimer);
      $('#tapClock').textContent='0.0s';
      $('#gamePad').textContent='Time!';
    }else{
      $('#tapClock').textContent=(left/1000).toFixed(1)+'s';
    }
  },50);
}
