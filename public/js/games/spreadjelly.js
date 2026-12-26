
'use strict';

let sjState=null;
let sjAnimation=null;
let sjVisual = {x: null,y: null,vx: 0,vy: 0,lastFrame: 0 };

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
    const now=performance.now();
  
    ctx.clearRect(0,0,w,h);
  
    const me=(snapshot?.players||[]).find(p=>p.id===uid);
    const cx=w/2;
    const cy=h/2;
    const size=Math.min(w,h)*.42;
  
    const coverage=Math.max(0,Math.min(1,me?.spread||0));
    const hue=me?.hue??35;
  
    // Smooth the character's movement between server updates.
    let px=0;
    let py=0;
    let motionX=0;
    let motionY=0;
  
    if(me){
      const targetX=me.x*size*.75;
      const targetY=me.y*size*.52;
  
      if(sjVisual.x===null){
        sjVisual.x=targetX;
        sjVisual.y=targetY;
      }
  
      const dt=Math.min(50,Math.max(1,now-(sjVisual.lastFrame||now)));
      const oldX=sjVisual.x;
      const oldY=sjVisual.y;
      const blend=1-Math.exp(-dt/85);
  
      sjVisual.x+=(targetX-sjVisual.x)*blend;
      sjVisual.y+=(targetY-sjVisual.y)*blend;
  
      sjVisual.vx=(sjVisual.x-oldX)/dt;
      sjVisual.vy=(sjVisual.y-oldY)/dt;
      sjVisual.lastFrame=now;
  
      px=sjVisual.x;
      py=sjVisual.y;
  
      const speed=Math.hypot(sjVisual.vx,sjVisual.vy);
      if(speed>.005){
        motionX=sjVisual.vx/speed;
        motionY=sjVisual.vy/speed;
      }
    }
  
    ctx.save();
    ctx.translate(cx,cy);
  
    // Pan shadow and depth.
    ctx.fillStyle='rgba(15,30,55,.22)';
    ctx.beginPath();
    ctx.ellipse(0,19,size*1.1,size*.85,0,0,Math.PI*2);
    ctx.fill();
  
    const rim=ctx.createLinearGradient(0,-size,0,size);
    rim.addColorStop(0,'#a7bfd2');
    rim.addColorStop(.22,'#536b87');
    rim.addColorStop(.55,'#243b58');
    rim.addColorStop(1,'#101e35');
  
    ctx.fillStyle=rim;
    ctx.beginPath();
    ctx.ellipse(0,0,size*1.08,size*.83,0,0,Math.PI*2);
    ctx.fill();
  
    // Pan interior.
    const inside=ctx.createRadialGradient(
      -size*.35,-size*.42,5,
      0,0,size*1.1
    );
    inside.addColorStop(0,'#ffffff');
    inside.addColorStop(.65,'#e9f5fc');
    inside.addColorStop(1,'#b4cadb');
  
    ctx.fillStyle=inside;
    ctx.beginPath();
    ctx.ellipse(0,-5,size*.94,size*.69,0,0,Math.PI*2);
    ctx.fill();
  
    // Everything melted stays inside the pan.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0,-5,size*.91,size*.66,0,0,Math.PI*2);
    ctx.clip();
  
    // Draw persistent jelly coverage.
    const covered=me?.coverage||[];
    const cellW=(size*1.82)/12;
    const cellH=(size*1.32)/8;
  
    for(let i=0;i<covered.length;i++){
      if(!covered[i])continue;
  
      const col=i%12;
      const row=Math.floor(i/12);
      const x=-size*.91+col*cellW;
      const y=-size*.66+row*cellH-5;
  
      const tile=ctx.createLinearGradient(x,y,x,y+cellH);
      tile.addColorStop(0,`hsla(${hue},95%,76%,.94)`);
      tile.addColorStop(.48,`hsla(${hue},90%,58%,.91)`);
      tile.addColorStop(1,`hsla(${hue},88%,43%,.94)`);
  
      ctx.fillStyle=tile;
      ctx.fillRect(x+1,y+1,cellW-2,cellH-2);
  
      // Small glossy reflection on each covered section.
      ctx.fillStyle='rgba(255,255,255,.19)';
      ctx.fillRect(
        x+3,y+2,
        Math.max(1,cellW-6),
        Math.max(2,cellH*.14)
      );
    }
  
    // Gradually expanding melted puddle beneath the character.
    const melt=Math.min(1,coverage/.82);
    const fullyMelted=coverage>=.995;
  
    if(me && !fullyMelted && coverage>.04){
      const puddleW=size*(.12+.65*melt);
      const puddleH=size*(.10+.23*melt);
  
      const puddle=ctx.createRadialGradient(
        px-puddleW*.2,py-puddleH*.35,2,
        px,py,puddleW
      );
  
      puddle.addColorStop(0,`hsla(${hue},100%,82%,.58)`);
      puddle.addColorStop(.65,`hsla(${hue},90%,57%,.42)`);
      puddle.addColorStop(1,`hsla(${hue},85%,42%,.04)`);
  
      ctx.fillStyle=puddle;
      ctx.beginPath();
      ctx.ellipse(
        px,py,
        puddleW,puddleH,
        Math.atan2(motionY,motionX)*.12,
        0,Math.PI*2
      );
      ctx.fill();
    }
  
    // At full coverage, the whole pan becomes a glossy jelly surface.
    if(fullyMelted){
      const melted=ctx.createLinearGradient(
        -size,-size,size,size
      );
      melted.addColorStop(0,`hsla(${hue},100%,82%,.96)`);
      melted.addColorStop(.48,`hsla(${hue},92%,58%,.96)`);
      melted.addColorStop(1,`hsla(${hue},90%,42%,.98)`);
  
      ctx.fillStyle=melted;
      ctx.fillRect(-size,-size,size*2,size*2);
  
      // Broad soft highlights.
      ctx.fillStyle='rgba(255,255,255,.25)';
      ctx.beginPath();
      ctx.ellipse(
        -size*.28,-size*.28,
        size*.38,size*.12,-.25,0,Math.PI*2
      );
      ctx.fill();
  
      ctx.fillStyle='rgba(255,255,255,.13)';
      ctx.beginPath();
      ctx.ellipse(
        size*.38,size*.18,
        size*.25,size*.07,.2,0,Math.PI*2
      );
      ctx.fill();
    }
  
    // Living jelly character.
    if(me && !fullyMelted){
      const wobble=Math.sin(now/105)*.055;
      const bounce=Math.sin(now/190)*size*.012;
      const speed=Math.min(1,Math.hypot(sjVisual.vx,sjVisual.vy)*10);
  
      // As coverage rises, the body becomes flatter and wider.
      const baseRadius=size*(.13+.035*melt);
      const squash=1+Math.sin(now/145)*.07+speed*.08;
      const rx=baseRadius*(1+1.05*melt)*squash;
      const ry=baseRadius*(1-.68*melt)/squash;
  
      const bodyY=py+bounce;
  
      // Soft shadow beneath jelly.
      ctx.fillStyle='rgba(25,35,55,.25)';
      ctx.beginPath();
      ctx.ellipse(
        px,bodyY+ry*.65,
        rx*.95,Math.max(3,ry*.3),
        0,0,Math.PI*2
      );
      ctx.fill();
  
      // Soft body shape with a slightly wavy bottom.
      const body=ctx.createRadialGradient(
        px-rx*.35,bodyY-ry*.5,2,
        px,bodyY,rx*1.3
      );
      body.addColorStop(0,`hsl(${hue},100%,96%)`);
      body.addColorStop(.2,`hsl(${hue},100%,81%)`);
      body.addColorStop(.55,`hsl(${hue},91%,59%)`);
      body.addColorStop(.84,`hsl(${hue},88%,47%)`);
      body.addColorStop(1,`hsl(${hue},83%,32%)`);
  
      ctx.fillStyle=body;
      ctx.beginPath();
      ctx.moveTo(px-rx,bodyY);
  
      ctx.bezierCurveTo(
        px-rx*1.08,bodyY-ry*.65,
        px-rx*.55,bodyY-ry*1.12,
        px,bodyY-ry
      );
      ctx.bezierCurveTo(
        px+rx*.7,bodyY-ry*1.05,
        px+rx*1.12,bodyY-ry*.55,
        px+rx,bodyY+ry*.05
      );
      ctx.bezierCurveTo(
        px+rx*.9,bodyY+ry*.72,
        px+rx*.45,bodyY+ry*(1.05+wobble),
        px,bodyY+ry
      );
      ctx.bezierCurveTo(
        px-rx*.55,bodyY+ry*(1.04-wobble),
        px-rx*1.08,bodyY+ry*.65,
        px-rx,bodyY
      );
      ctx.closePath();
      ctx.fill();
  
      // Bright 3D shine.
      const shine=ctx.createRadialGradient(
        px-rx*.28,bodyY-ry*.52,1,
        px-rx*.18,bodyY-ry*.38,rx*.65
      );
      shine.addColorStop(0,'rgba(255,255,255,.72)');
      shine.addColorStop(.35,'rgba(255,255,255,.28)');
      shine.addColorStop(1,'rgba(255,255,255,0)');
  
      ctx.fillStyle=shine;
      ctx.beginPath();
      ctx.ellipse(
        px-rx*.16,bodyY-ry*.35,
        rx*.65,ry*.42,-.25,0,Math.PI*2
      );
      ctx.fill();
  
      // Eyes look in the direction the jelly is actually moving.
      const eyeY=bodyY-ry*.12;
      const eyeOffset=rx*.25;
      const eyeRadius=Math.max(3,Math.min(9,rx*.16));
      const lookX=motionX*eyeRadius*.55;
      const lookY=motionY*eyeRadius*.55;
  
      const blink=(now%4700)>4470;
  
      for(const side of [-1,1]){
        const ex=px+side*eyeOffset;
  
        ctx.fillStyle='rgba(30,35,50,.12)';
        ctx.beginPath();
        ctx.ellipse(
          ex,eyeY+1,
          eyeRadius*1.1,eyeRadius*1.25,
          0,0,Math.PI*2
        );
        ctx.fill();
  
        ctx.fillStyle='#fff';
        ctx.beginPath();
  
        if(blink){
          ctx.ellipse(ex,eyeY,eyeRadius,1.8,0,0,Math.PI*2);
        }else{
          ctx.ellipse(
            ex,eyeY,
            eyeRadius,eyeRadius*1.22,
            0,0,Math.PI*2
          );
        }
        ctx.fill();
  
        if(!blink){
          ctx.fillStyle='#26334b';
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
            ex+lookX-eyeRadius*.15,
            eyeY+lookY-eyeRadius*.18,
            Math.max(1.3,eyeRadius*.18),
            0,Math.PI*2
          );
          ctx.fill();
        }
      }
  
      // Tiny cheek highlights.
      ctx.fillStyle='rgba(255,255,255,.22)';
      ctx.beginPath();
      ctx.ellipse(
        px-rx*.58,bodyY+ry*.16,
        rx*.12,ry*.09,0,0,Math.PI*2
      );
      ctx.ellipse(
        px+rx*.58,bodyY+ry*.16,
        rx*.12,ry*.09,0,0,Math.PI*2
      );
      ctx.fill();
    }
  
    ctx.restore();
  
    // Raised glossy pan rim.
    ctx.strokeStyle='rgba(255,255,255,.52)';
    ctx.lineWidth=5;
    ctx.beginPath();
    ctx.ellipse(
      0,0,size*1.03,size*.79,
      0,Math.PI*1.05,Math.PI*1.9
    );
    ctx.stroke();
  
    ctx.restore();
  
    // HUD.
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

  sjVisual={x:null,y:null,vx:0,vy:0,lastFrame:0};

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