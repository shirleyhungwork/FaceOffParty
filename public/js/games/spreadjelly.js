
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
    const now=Date.now();
  
    ctx.clearRect(0,0,w,h);
  
    const me=(snapshot?.players||[]).find(p=>p.id===uid);
    const cx=w/2;
    const cy=h/2;
    const size=Math.min(w,h)*.42;
  
    const coverage=Math.max(0,Math.min(1,me?.spread||0));
    const hue=me?.hue??35;
  
    ctx.save();
    ctx.translate(cx,cy);
  
    // Pan shadow
    ctx.fillStyle='rgba(20,35,60,.25)';
    ctx.beginPath();
    ctx.ellipse(0,18,size*1.09,size*.84,0,0,Math.PI*2);
    ctx.fill();
  
    // Raised pan outer rim
    const rim=ctx.createLinearGradient(0,-size,0,size);
    rim.addColorStop(0,'#8095ad');
    rim.addColorStop(.35,'#263a55');
    rim.addColorStop(1,'#101d32');
  
    ctx.fillStyle=rim;
    ctx.beginPath();
    ctx.ellipse(0,0,size*1.08,size*.83,0,0,Math.PI*2);
    ctx.fill();
  
    // Pan interior
    const inside=ctx.createRadialGradient(
      -size*.35,-size*.4,5,0,0,size
    );
    inside.addColorStop(0,'#ffffff');
    inside.addColorStop(.7,'#dceaf5');
    inside.addColorStop(1,'#9eb6cc');
  
    ctx.fillStyle=inside;
    ctx.beginPath();
    ctx.ellipse(0,-5,size*.94,size*.69,0,0,Math.PI*2);
    ctx.fill();
  
    // Keep jelly inside the pan.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0,-5,size*.91,size*.66,0,0,Math.PI*2);
    ctx.clip();
  
    // Persistent coverage trail.
    const covered=me?.coverage||[];
    const cellW=(size*1.82)/12;
    const cellH=(size*1.32)/8;
  
    for(let i=0;i<covered.length;i++){
      if(!covered[i])continue;
  
      const col=i%12;
      const row=Math.floor(i/12);
      const x=-size*.91+col*cellW;
      const y=-size*.66+row*cellH-5;
  
      ctx.fillStyle=`hsla(${hue},85%,58%,.78)`;
      ctx.fillRect(
        x+1,
        y+1,
        cellW-2,
        cellH-2
      );
  
      ctx.fillStyle=`hsla(${hue},95%,88%,.22)`;
      ctx.fillRect(
        x+2,
        y+2,
        cellW-4,
        Math.max(2,cellH*.18)
      );
    }
  
    // Fully melted jelly layer.
    if(coverage>=1){
      const melted=ctx.createRadialGradient(
        -size*.25,-size*.3,5,0,0,size
      );
      melted.addColorStop(0,`hsla(${hue},95%,78%,.9)`);
      melted.addColorStop(.7,`hsla(${hue},90%,55%,.88)`);
      melted.addColorStop(1,`hsla(${hue},90%,42%,.92)`);
  
      ctx.fillStyle=melted;
      ctx.beginPath();
      ctx.ellipse(0,-5,size*.91,size*.66,0,0,Math.PI*2);
      ctx.fill();
  
      // Glossy melted surface
      ctx.fillStyle='rgba(255,255,255,.25)';
      ctx.beginPath();
      ctx.ellipse(
        -size*.22,-size*.28,
        size*.35,size*.10,-.2,0,Math.PI*2
      );
      ctx.fill();
    }
  
    // Moving jelly character.
    if(me && coverage<1){
      const px=me.x*size*.75;
      const py=me.y*size*.52;
  
      const melt=Math.min(1,coverage/.85);
      const wobble=Math.sin(now/115)*.045;
      const squish=Math.sin(now/170)*.07;
  
      const radius=size*(.13+.08*melt);
      const rx=radius*(1+.9*melt+squish);
      const ry=radius*(1-.55*melt+wobble);
  
      // Character shadow
      ctx.fillStyle='rgba(35,40,60,.23)';
      ctx.beginPath();
      ctx.ellipse(
        px,py+ry*.72,
        rx*.95,Math.max(3,ry*.28),
        0,0,Math.PI*2
      );
      ctx.fill();
  
      // 3D jelly body
      const body=ctx.createRadialGradient(
        px-rx*.35,py-ry*.48,2,
        px,py,rx*1.2
      );
      body.addColorStop(0,`hsl(${hue},100%,94%)`);
      body.addColorStop(.22,`hsl(${hue},100%,77%)`);
      body.addColorStop(.65,`hsl(${hue},88%,56%)`);
      body.addColorStop(1,`hsl(${hue},85%,34%)`);
  
      ctx.fillStyle=body;
      ctx.beginPath();
      ctx.ellipse(
        px,py,rx,ry,
        Math.sin(now/300)*.08,
        0,Math.PI*2
      );
      ctx.fill();
  
      // Glossy highlight
      ctx.fillStyle='rgba(255,255,255,.48)';
      ctx.beginPath();
      ctx.ellipse(
        px-rx*.25,py-ry*.48,
        rx*.38,ry*.16,-.25,0,Math.PI*2
      );
      ctx.fill();
  
      // Eyes roll in the direction of movement.
      const eyeY=py-ry*.12;
      const eyeOffset=rx*.24;
      const lookX=Math.max(-3,Math.min(3,(me.x||0)*3));
      const lookY=Math.max(-2,Math.min(2,(me.y||0)*2));
  
      const blink=(now%4300)>4050;
      const eyeRadius=Math.max(3,Math.min(8,rx*.17));
  
      for(const side of [-1,1]){
        const ex=px+side*eyeOffset;
  
        ctx.fillStyle='#fff';
        ctx.beginPath();
  
        if(blink){
          ctx.ellipse(ex,eyeY,eyeRadius,1.5,0,0,Math.PI*2);
        }else{
          ctx.ellipse(
            ex,eyeY,
            eyeRadius,eyeRadius*1.18,
            0,0,Math.PI*2
          );
        }
        ctx.fill();
  
        if(!blink){
          ctx.fillStyle='#23324a';
          ctx.beginPath();
          ctx.arc(
            ex+lookX,
            eyeY+lookY,
            eyeRadius*.48,
            0,Math.PI*2
          );
          ctx.fill();
  
          ctx.fillStyle='white';
          ctx.beginPath();
          ctx.arc(
            ex+lookX-1.5,
            eyeY+lookY-1.5,
            Math.max(1.2,eyeRadius*.17),
            0,Math.PI*2
          );
          ctx.fill();
        }
      }
    }
  
    ctx.restore();
  
    // Pan rim highlight
    ctx.strokeStyle='rgba(255,255,255,.55)';
    ctx.lineWidth=5;
    ctx.beginPath();
    ctx.ellipse(0,0,size*1.03,size*.79,0,Math.PI*1.05,Math.PI*1.9);
    ctx.stroke();
  
    ctx.restore();
  
    // Coverage display
    const score=$('#sjScore');
    if(score){
      score.textContent=`Coverage: ${Math.round(coverage*100)}%`;
    }
  
    const fill=$('#sjCoverageFill');
    if(fill){
      fill.style.width=`${coverage*100}%`;
    }
  
    const timer=$('#sjTimer');
    if(timer){
      timer.textContent=
        `${Math.ceil((snapshot?.remainingMs||0)/1000)}s`;
    }
}

function sjAnimate(){
    if(!sjState)return;
  
    sjRender(sjState);
    sjAnimation=requestAnimationFrame(sjAnimate);
}
  

function spreadJellyStart(data){
  sjStop();
  gameLocked=false;

  sjState={
    ...data,
    remainingMs:data.remainingMs??data.durationMs??30000,
    players:(data.players||[]).map(p=>({
      ...p,
      x:p.x??0,
      y:p.y??0,
      spread:p.spread??0,
      coverage:p.coverage||[],
      hue:p.hue??35
    }))
  };

  show(`
    <div class="sj-game">
      <h1>Spread Jelly!</h1>
      <p>Move your mouse or tilt your phone to spread your jelly!</p>

    <div class="sj-hud">
        <strong id="sjTimer">30s</strong>
        <strong id="sjScore">Coverage: 0%</strong>
    </div>

    <div class="sj-coverage-track">
        <div id="sjCoverageFill" class="sj-coverage-fill"></div>
    </div>

      <canvas id="sjCanvas" width="600" height="440"></canvas>

      <p id="sjControlHint">Tilt your device or move your mouse.</p>
    </div>
  `);
  document.body.classList.add('sj-active');
  $('#ui')?.classList.add('sj-practice-screen');

  sjRender(sjState);
  sjStartControls();
  sjAnimation=requestAnimationFrame(sjAnimate);
}

function spreadJellyUpdate(data){
  if(!sjState||gameLocked)return;
  sjState=data;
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
        
        const x=Math.max(-1,Math.min(1,e.gamma/30));
        const y=Math.max(-1,Math.min(1,e.beta/30));
        
        if(sjPracticeActive){
            sjPracticeSetTilt(x,y);
        }else{
            sjSendTilt(x,y);
        }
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

  document.body.classList.remove('sj-active');
}

function spreadJellyFinished(){
  sjStop();
}


let sjPracticeActive=false;
let sjPracticeX=0;
let sjPracticeY=0;
let sjPracticeCanvas=null;
let sjPracticePointer=null;

function sjPracticeDraw(){
  const canvas=$('#sjPracticeCanvas');
  if(!canvas)return;

  const ctx=canvas.getContext('2d');
  const w=canvas.width;
  const h=canvas.height;

  ctx.clearRect(0,0,w,h);

  ctx.save();
  ctx.translate(w/2,h/2);
  ctx.rotate(sjPracticeX*.22);

  // Pan
  ctx.fillStyle='#34465f';
  ctx.beginPath();
  ctx.ellipse(0,0,145,105,0,0,Math.PI*2);
  ctx.fill();

  ctx.fillStyle='#dcecf8';
  ctx.beginPath();
  ctx.ellipse(0,-5,130,90,0,0,Math.PI*2);
  ctx.fill();

  // Jelly moves opposite the tilt.
  const x=-sjPracticeX*85;
  const y=-sjPracticeY*48;

  const scale=1+Math.min(
    .45,
    Math.hypot(sjPracticeX,sjPracticeY)*.2
  );

  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,1/scale);

  const jelly=ctx.createRadialGradient(
    -15,-15,5,0,0,48
  );
  jelly.addColorStop(0,'#fff4b1');
  jelly.addColorStop(.55,'#f5bd42');
  jelly.addColorStop(1,'#d98623');

  ctx.fillStyle=jelly;
  ctx.beginPath();
  ctx.ellipse(0,0,48,38,0,0,Math.PI*2);
  ctx.fill();

  // Eyes
  ctx.fillStyle='white';
  ctx.beginPath();
  ctx.arc(-13,-7,7,0,Math.PI*2);
  ctx.arc(13,-7,7,0,Math.PI*2);
  ctx.fill();

  ctx.fillStyle='#263653';
  ctx.beginPath();
  ctx.arc(-13,-7,3,0,Math.PI*2);
  ctx.arc(13,-7,3,0,Math.PI*2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

function sjPracticeSetTilt(x,y){
  if(!sjPracticeActive)return;

  sjPracticeX=Math.max(-1,Math.min(1,x));
  sjPracticeY=Math.max(-1,Math.min(1,y));

  sjPracticeDraw();
}


function sjPracticeStart(){
    document.body.classList.add('sj-active');

    $('#ui')?.classList.add('sj-practice-screen');
  
    sjPracticeActive=true;
    if(
        window.DeviceOrientationEvent &&
        typeof window.DeviceOrientationEvent.requestPermission!=='function'
    ){
        sjEnableMotion();
    }
    sjPracticeCanvas=$('#sjPracticeCanvas');
  
    if(!sjPracticeCanvas)return;
  
    const canvas=sjPracticeCanvas;
  
    function movePan(e){
      if(!sjPracticeActive)return;
  
      const rect=canvas.getBoundingClientRect();
  
      const x=((e.clientX-rect.left)/rect.width-.5)*2;
      const y=((e.clientY-rect.top)/rect.height-.5)*2;
  
      sjPracticeSetTilt(x,y);
    }
  
    canvas.addEventListener('pointerdown',e=>{
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      movePan(e);
    });
  
    canvas.addEventListener('pointermove',e=>{
      if(e.pointerType==='mouse' || canvas.hasPointerCapture(e.pointerId)){
        movePan(e);
      }
    });
  
    canvas.addEventListener('pointerup',e=>{
      if(canvas.hasPointerCapture(e.pointerId)){
        canvas.releasePointerCapture(e.pointerId);
      }
    });
  
    sjPracticeDraw();
  }


function sjPracticeStop(){
  sjPracticeActive=false;

  if(sjPracticeCanvas&&sjPracticePointer){
    sjPracticeCanvas.removeEventListener(
      'pointermove',
      sjPracticePointer
    );
  }

  sjPracticeCanvas=null;
  sjPracticePointer=null;
  $('#ui')?.classList.remove('sj-practice-screen');
}


function sjMotionButtonHtml(){
    if(typeof window.DeviceOrientationEvent?.requestPermission==='function'){
      return `
        <button type="button" class="secondary"
          onclick="sjEnableMotion()">
          Enable Phone Tilt
        </button>
      `;
    }
    return '';
}