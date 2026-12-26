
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
    if(!window.SpreadJelly3D)return;
  
    SpreadJelly3D.update(snapshot,uid);
}
  

function sjAnimate(){
    if(!sjState || gameLocked)return;
  
    try {
      SpreadJelly3D.render();
    } catch(error) {
      console.error('Spread Jelly 3D rendering error:',error);
      cancelAnimationFrame(sjAnimation);
      return;
    }
  
    sjAnimation=requestAnimationFrame(sjAnimate);
}


function spreadJellyStart(data){
    // Preserve an already-authorized phone motion listener.
    const activeMotionHandler=sjOrientationHandler;
  
    if(activeMotionHandler){
      window.removeEventListener(
        'deviceorientation',
        activeMotionHandler
      );
    }
  
    sjOrientationHandler=null;
  
    // Leave the instruction/demo mode.
    sjPracticeStop();
    sjStop();
  
    // Restore phone motion control for the actual game.
    if(activeMotionHandler){
      sjOrientationHandler=activeMotionHandler;
      window.addEventListener(
        'deviceorientation',
        sjOrientationHandler
      );
    }
  
    gameLocked=false;
    sjVisual={
      x:null,
      y:null,
      vx:0,
      vy:0,
      lastFrame:0
    };
  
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
  
        <div id="sjCanvas" class="sj-stage"></div>
  
        <p id="sjControlHint">
          Tilt your device or move your mouse.
        </p>
      </div>
    `);
  
    document.body.classList.add('sj-active');
    $('#ui')?.classList.add('sj-practice-screen');
  
    const stage=$('#sjCanvas');
  
    if(!window.SpreadJelly3D || !SpreadJelly3D.create(stage)){
      toast('3D graphics could not start on this browser.');
      return;
    }
  
    sjRender(sjState);
    sjStartControls();
  
    sjAnimation=requestAnimationFrame(sjAnimate);
}

function spreadJellyUpdate(data){
  if(!sjState||gameLocked)return;
  sjState=data;
}

function sjStartControls(){
    const stage=$('#sjCanvas');
    if(!stage)return;
  
    // Mouse movement controls the pan on laptops.
    sjPointerHandler=e=>{
      if(gameLocked)return;
  
      const rect=stage.getBoundingClientRect();
  
      const x=((e.clientX-rect.left)/rect.width-.5)*2;
      const y=((e.clientY-rect.top)/rect.height-.5)*2;
  
      sjSendTilt(x,y);
    };
  
    stage.addEventListener(
      'pointermove',
      sjPointerHandler
    );
  
    // Touch dragging remains available as a mobile fallback.
    stage.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'){
        e.preventDefault();
  
        stage.setPointerCapture(e.pointerId);
        sjPointerHandler(e);
      }
    });
  
    stage.addEventListener('pointermove',e=>{
      if(e.pointerType==='touch' &&
         stage.hasPointerCapture(e.pointerId)){
        sjPointerHandler(e);
      }
    });
  
    stage.addEventListener('pointerup',e=>{
      if(stage.hasPointerCapture(e.pointerId)){
        stage.releasePointerCapture(e.pointerId);
      }
    });
  
    const hint=$('#sjControlHint');
  
    if(hint){
      hint.textContent=
        'Laptop: move your mouse over the pan. Phone: tilt your device or drag the pan.';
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

  if(window.SpreadJelly3D){
    SpreadJelly3D.destroy();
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