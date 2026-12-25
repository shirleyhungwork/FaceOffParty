
'use strict';

let sjState=null;
let sjAnimation=null;
let sjInputTimer=null;
let sjOrientationHandler=null;
let sjPointerHandler=null;
let sjLastInput=0;

function sjSendTilt(x,y){
  if(!socket?.connected||gameLocked)return;

  const now=Date.now();
  if(now-sjLastInput<50)return;
  sjLastInput=now;

  socket.emit('input',{
    type:'spreadjelly:tilt',
    x:Math.max(-1,Math.min(1,x)),
    y:Math.max(-1,Math.min(1,y))
  });
}

function sjRender(snapshot){
  const canvas=$('#sjCanvas');
  if(!canvas)return;

  const ctx=canvas.getContext('2d');
  const w=canvas.width;
  const h=canvas.height;

  ctx.clearRect(0,0,w,h);

  const cx=w/2;
  const cy=h/2;
  const size=Math.min(w,h)*.42;

  ctx.save();
  ctx.translate(cx,cy);

  // Pan shadow
  ctx.fillStyle='rgba(30,50,80,.18)';
  ctx.beginPath();
  ctx.ellipse(0,12,size*1.05,size*.8,0,0,Math.PI*2);
  ctx.fill();

  // Pan body
  ctx.fillStyle='#34465f';
  ctx.beginPath();
  ctx.ellipse(0,0,size*1.05,size*.8,0,0,Math.PI*2);
  ctx.fill();

  // Pan interior
  const gradient=ctx.createRadialGradient(
    -size*.3,-size*.3,5,0,0,size
  );
  gradient.addColorStop(0,'#f7fbff');
  gradient.addColorStop(1,'#a9c1d5');

  ctx.fillStyle=gradient;
  ctx.beginPath();
  ctx.ellipse(0,-5,size*.91,size*.68,0,0,Math.PI*2);
  ctx.fill();

  // Melted jelly spread
  for(const p of snapshot?.players||[]){
    if(p.id!==uid)continue;

    const px=p.x*size*.75;
    const py=p.y*size*.55;
    const radius=size*(.12+Math.min(.45,p.spread*.45));

    const jelly=ctx.createRadialGradient(
      px-radius*.3,py-radius*.4,2,
      px,py,radius
    );

    jelly.addColorStop(0,'#fff4b1');
    jelly.addColorStop(.5,'#f6bd43');
    jelly.addColorStop(1,'#d98623');

    ctx.fillStyle=jelly;
    ctx.beginPath();
    ctx.ellipse(
      px,py,
      radius*(1+Math.abs(p.x)*.3),
      radius*(.8+Math.abs(p.y)*.3),
      0,0,Math.PI*2
    );
    ctx.fill();

    // Jelly character eyes
    ctx.fillStyle='#fff';
    ctx.beginPath();
    ctx.arc(px-radius*.22,py-radius*.12,5,0,Math.PI*2);
    ctx.arc(px+radius*.22,py-radius*.12,5,0,Math.PI*2);
    ctx.fill();

    ctx.fillStyle='#263653';
    ctx.beginPath();
    ctx.arc(px-radius*.22,py-radius*.12,2.5,0,Math.PI*2);
    ctx.arc(px+radius*.22,py-radius*.12,2.5,0,Math.PI*2);
    ctx.fill();
  }

  ctx.restore();

  const score=$('#sjScore');
  const me=(snapshot?.players||[]).find(p=>p.id===uid);
  if(score&&me)score.textContent=`Spread: ${Math.round(me.score)}%`;

  const timer=$('#sjTimer');
  if(timer)timer.textContent=
    `${Math.ceil((snapshot?.remainingMs||0)/1000)}s`;
}

function spreadJellyStart(data){
  sjStop();
  gameLocked=false;

  sjState={players:data.players||[]};

  show(`
    <div class="sj-game">
      <h1>Spread Jelly!</h1>
      <p>Move your mouse or tilt your phone to spread your jelly!</p>

      <div class="sj-hud">
        <strong id="sjTimer">30s</strong>
        <strong id="sjScore">Spread: 0%</strong>
      </div>

      <canvas id="sjCanvas" width="600" height="440"></canvas>

      <p id="sjControlHint">Tilt your device or move your mouse.</p>
    </div>
  `);

  sjRender({players:[]});
  sjStartControls();
}

function spreadJellyUpdate(data){
  if(!sjState||gameLocked)return;
  sjState=data;
  sjRender(data);
}

function sjStartControls(){
  const canvas=$('#sjCanvas');
  if(!canvas)return;

  // Desktop: pointer position controls pan tilt.
  sjPointerHandler=e=>{
    const rect=canvas.getBoundingClientRect();
    const x=((e.clientX-rect.left)/rect.width-.5)*2;
    const y=((e.clientY-rect.top)/rect.height-.5)*2;
    sjSendTilt(x,y);
  };

  canvas.addEventListener('pointermove',sjPointerHandler);

  // Touch drag is the fallback if motion sensors are unavailable.
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch'){
      canvas.setPointerCapture(e.pointerId);
      sjPointerHandler(e);
    }
  });

  canvas.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch')sjPointerHandler(e);
  });

  const hint=$('#sjControlHint');

  // Mobile orientation is enabled after explicit permission
  // on the instruction screen.
  if(window.DeviceOrientationEvent){
    if(hint)hint.textContent='Phone tilt enabled when permission is granted.';
  }
}

async function sjEnableMotion(){
  if(!window.DeviceOrientationEvent){
    toast('Motion controls are unavailable. Use touch controls instead.');
    return;
  }

  try{
    if(typeof DeviceOrientationEvent.requestPermission==='function'){
      const permission=await DeviceOrientationEvent.requestPermission();
      if(permission!=='granted'){
        toast('Motion permission was not granted. Touch controls are available.');
        return;
      }
    }

    sjOrientationHandler=e=>{
      if(e.gamma===null||e.beta===null)return;

      sjSendTilt(
        Math.max(-1,Math.min(1,e.gamma/30)),
        Math.max(-1,Math.min(1,e.beta/30))
      );
    };

    window.addEventListener(
      'deviceorientation',
      sjOrientationHandler
    );

    const hint=$('#sjControlHint');
    if(hint)hint.textContent='Phone tilt controls enabled!';
  }catch(error){
    console.warn('Motion permission error:',error);
    toast('Could not enable motion controls. Use touch controls.');
  }
}

function sjStop(){
  gameLocked=true;

  if(sjAnimation)cancelAnimationFrame(sjAnimation);
  if(sjInputTimer)clearInterval(sjInputTimer);

  if(sjOrientationHandler){
    window.removeEventListener(
      'deviceorientation',
      sjOrientationHandler
    );
  }

  const canvas=$('#sjCanvas');
  if(canvas&&sjPointerHandler){
    canvas.removeEventListener('pointermove',sjPointerHandler);
  }

  sjState=null;
  sjAnimation=null;
  sjInputTimer=null;
  sjOrientationHandler=null;
  sjPointerHandler=null;
}

function spreadJellyFinished(){
  sjStop();
}
