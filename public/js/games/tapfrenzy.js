
'use strict';

function tapFrenzyStart(data){
  gameLocked=false;
  tapCount=0;

  const duration=Number(data?.ms)||10000;
  const end=Date.now()+duration;

  show(`
    <style>
      #gamePad{
        position:relative;
        overflow:hidden;
        touch-action:none;
        user-select:none;
        -webkit-user-select:none;
        -webkit-touch-callout:none;
        transition:transform .08s ease,filter .08s ease;
      }

      #gamePad.tf-pressed{
        transform:scale(.96);
        filter:brightness(.85);
      }

      .tf-float{
        position:absolute;
        z-index:2;
        pointer-events:none;
        font-size:26px;
        font-weight:950;
        color:#fff;
        text-shadow:0 2px 5px #0005;
        animation:tf-float-up .65s ease-out forwards;
      }

      @keyframes tf-float-up{
        0%{
          opacity:1;
          transform:translate(-50%,0) scale(.8);
        }
        30%{
          transform:translate(-50%,-15px) scale(1.2);
        }
        100%{
          opacity:0;
          transform:translate(-50%,-65px) scale(1);
        }
      }
    </style>

    <h2>Tap Frenzy</h2>
    <p>Tap as many times as you can!</p>

    <div class="big" id="tapClock">
      ${(duration/1000).toFixed(1)}s
    </div>

    <div class="pad" id="gamePad"
      style="background:var(--ac)">
      TAP!
    </div>

    <p id="toast">Go!</p>
  `);

  const pad=$('#gamePad');

  pad.onpointerdown=(event)=>{
    event.preventDefault();

    if(gameLocked)return;

    tapCount++;
    socket.emit('input',{type:'tap'});

    // Button press animation.
    pad.classList.add('tf-pressed');

    clearTimeout(pad.pressTimer);

    pad.pressTimer=setTimeout(()=>{
      pad.classList.remove('tf-pressed');
    },90);

    // Floating +1 animation.
    const rect=pad.getBoundingClientRect();
    const float=document.createElement('span');

    float.className='tf-float';
    float.textContent='+1';

    float.style.left=
      `${event.clientX-rect.left}px`;

    float.style.top=
      `${event.clientY-rect.top}px`;

    pad.appendChild(float);

    float.addEventListener('animationend',()=>{
      float.remove();
    },{once:true});
  };

  clearInterval(gameTimer);

  gameTimer=setInterval(()=>{
    const left=end-Date.now();

    if(left<=0){
      gameLocked=true;
      clearInterval(gameTimer);

      $('#tapClock').textContent='0.0s';
      pad.textContent='Time!';
      pad.onpointerdown=null;
    }else{
      $('#tapClock').textContent=
        (left/1000).toFixed(1)+'s';
    }
  },50);
}
