
(function(){
'use strict';

let renderer=null;
let scene=null;
let camera=null;
let animationRoot=null;
let panGroup=null;
let liquidCanvas=null;
let liquidCtx=null;
let liquidTexture=null;
let liquidPlane=null;
let lastPaint=null;
let coverageMeshes=[];
let resizeObserver=null;
let latest=null;
let startTime=0;
let targetX=0;
let targetZ=0;
let currentX=0;
let currentZ=0;
let currentSpread=0;
let currentHue=35;
let destroyed=false;

const THREE=window.THREE;

function material(color,roughness=.3,metalness=0,extra={}){
return new THREE.MeshPhysicalMaterial({
color,
roughness,
metalness,
clearcoat:.85,
clearcoatRoughness:.12,
...extra
});
}


function create(container){
    if(!THREE || !container) return false;
  
    destroy();
  
    destroyed=false;
    latest=null;
    startTime=performance.now();
  
    // Scene and top-down camera.
    scene=new THREE.Scene();
    scene.background=new THREE.Color('#dcecf8');
  
    camera=new THREE.PerspectiveCamera(42,1,.1,100);
    camera.position.set(0,10,0.01);
    camera.up.set(0,0,-1);
    camera.lookAt(0,0,0);
  
    // Renderer.
    renderer=new THREE.WebGLRenderer({
      antialias:true,
      alpha:false,
      powerPreference:'high-performance'
    });
  
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio||1,1.5)
    );
  
    renderer.setSize(
      container.clientWidth||600,
      container.clientHeight||440,
      false
    );
  
    renderer.outputEncoding=THREE.sRGBEncoding;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.1;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  
    renderer.domElement.className='sj-webgl';
    container.appendChild(renderer.domElement);
  
    // Soft studio lighting.
    scene.add(
      new THREE.HemisphereLight(0xffffff,0x9aa6b5,2)
    );
  
    const key=new THREE.DirectionalLight(0xffffff,2.5);
    key.position.set(-3,9,4);
    key.castShadow=true;
    scene.add(key);
  
    const fill=new THREE.DirectionalLight(0xffffff,1.1);
    fill.position.set(4,6,-4);
    scene.add(fill);
  
    // Main game groups.
    animationRoot=new THREE.Group();
    scene.add(animationRoot);
  
    panGroup=new THREE.Group();
    animationRoot.add(panGroup);
  
    // White ceramic square plate base.
    const plateBase=new THREE.Mesh(
      new THREE.BoxGeometry(6.2,.3,6.2),
      material('#e8edf1',.2,.05)
    );
  
    plateBase.position.y=-.02;
    plateBase.receiveShadow=true;
    plateBase.castShadow=true;
    panGroup.add(plateBase);
  
    // Smooth glossy white plate surface.
    const plateSurface=new THREE.Mesh(
      new THREE.PlaneGeometry(6.05,6.05),
      material('#ffffff',.18,.02)
    );
  
    plateSurface.rotation.x=-Math.PI/2;
    plateSurface.position.y=.14;
    plateSurface.receiveShadow=true;
    panGroup.add(plateSurface);
  
    // Raised white ceramic edges.
    const edgeMaterial=material('#ffffff',.16,.04);
  
    for(const [x,z,w,d] of [
      [0,-3.04,6.2,.12],
      [0,3.04,6.2,.12],
      [-3.04,0,.12,6.2],
      [3.04,0,.12,6.2]
    ]){
      const edge=new THREE.Mesh(
        new THREE.BoxGeometry(w,.16,d),
        edgeMaterial
      );
  
      edge.position.set(x,.18,z);
      edge.castShadow=true;
      panGroup.add(edge);
    }
  
    // Transparent canvas for accumulated jelly trails.
    liquidCanvas=document.createElement('canvas');
    liquidCanvas.width=1024;
    liquidCanvas.height=1024;
  
    liquidCtx=liquidCanvas.getContext('2d');
  
    if(!liquidCtx){
      destroy();
      return false;
    }
  
    liquidCtx.clearRect(0,0,1024,1024);
  
    liquidTexture=new THREE.CanvasTexture(liquidCanvas);
    liquidTexture.encoding=THREE.sRGBEncoding;
  
    liquidPlane=new THREE.Mesh(
      new THREE.PlaneGeometry(5.9,5.9),
      new THREE.MeshBasicMaterial({
        map:liquidTexture,
        transparent:true,
        depthWrite:false,
        side:THREE.DoubleSide
      })
    );
  
    liquidPlane.rotation.x=-Math.PI/2;
    liquidPlane.position.y=.165;
    liquidPlane.renderOrder=5;
    panGroup.add(liquidPlane);
  
    lastPaint=null;
  
    // Automatically resize to the game container.
    resizeObserver=new ResizeObserver(resize);
    resizeObserver.observe(container);
  
    resize();
  
    return true;
}
  

function resize(){
if(!renderer||!camera)return;

const container=renderer.domElement.parentElement;
if(!container)return;

const width=Math.max(1,container.clientWidth);
const height=Math.max(1,container.clientHeight);

renderer.setSize(width,height,false);
camera.aspect=width/height;
camera.updateProjectionMatrix();
}

function update(snapshot,uid){
latest=snapshot;

const me=(snapshot?.players||[]).find(
player=>player.id===uid
);

if(!me)return;

targetX=THREE.MathUtils.clamp(me.x||0,-.82,.82)*2.35;
targetZ=THREE.MathUtils.clamp(me.y||0,-.82,.82)*1.7;
currentSpread=THREE.MathUtils.clamp(me.spread||0,0,1);
currentHue=me.hue??35;

const coverage=me.coverage||[];

for(let i=0;i<coverageMeshes.length;i++){
const tile=coverageMeshes[i];
const covered=!!coverage[i];

tile.material.opacity=covered ? 0.94 : 0;
tile.visible=false;

if(covered){
    tile.material.color.setHSL(
    currentHue/360,.88,.59
    );
}
}

const color=new THREE.Color();
color.setHSL(currentHue/360,.92,.59);

const score=document.querySelector('#sjScore');
if(score){
score.textContent=
    `Coverage: ${Math.round(currentSpread*100)}%`;
}

const fill=document.querySelector('#sjCoverageFill');
if(fill){
fill.style.width=`${currentSpread*100}%`;
}

const timer=document.querySelector('#sjTimer');
if(timer){
timer.textContent=
    `${Math.ceil((snapshot?.remainingMs||0)/1000)}s`;
}
}

function render(){
    if(!renderer||destroyed)return;
  
    const dx=targetX-currentX;
    const dz=targetZ-currentZ;
  
    currentX+=dx*.12;
    currentZ+=dz*.12;
  
    const speed=Math.hypot(dx,dz);
  
    panGroup.rotation.x=THREE.MathUtils.lerp(
      panGroup.rotation.x,-currentZ*.018,.08
    );
    panGroup.rotation.z=THREE.MathUtils.lerp(
      panGroup.rotation.z,currentX*.018,.08
    );
  
    // Convert the jelly's position to canvas coordinates.
    const size=liquidCanvas.width;
    const px=(currentX/2.8+.5)*size;
    const py=(.5-currentZ/2.8)*size;
  
    if(!lastPaint){
      lastPaint={x:px,y:py};
    }
  
    const distance=Math.hypot(
      px-lastPaint.x,
      py-lastPaint.y
    );
  
    // Paint only when the jelly actually moves.
    if(distance>1.5){
      const hue=currentHue;
      const brushWidth=48+currentSpread*24;
  
      liquidCtx.save();
      liquidCtx.lineCap='round';
      liquidCtx.lineJoin='round';
  
      // Darker, saturated outer edge.
      liquidCtx.beginPath();
      liquidCtx.moveTo(lastPaint.x,lastPaint.y);
      liquidCtx.lineTo(px,py);
      liquidCtx.lineWidth=brushWidth;
      liquidCtx.strokeStyle=`hsl(${hue},95%,39%)`;
      liquidCtx.shadowColor=`hsl(${hue},100%,35%)`;
      liquidCtx.shadowBlur=9;
      liquidCtx.stroke();
  
      // Rich, glossy centre.
      liquidCtx.shadowBlur=0;
      liquidCtx.beginPath();
      liquidCtx.moveTo(lastPaint.x,lastPaint.y);
      liquidCtx.lineTo(px,py);
      liquidCtx.lineWidth=brushWidth*.76;
      liquidCtx.strokeStyle=`hsl(${hue},100%,49%)`;
      liquidCtx.stroke();
  
      // Subtle wet highlight.
      liquidCtx.beginPath();
      liquidCtx.moveTo(lastPaint.x,lastPaint.y-5);
      liquidCtx.lineTo(px,py-5);
      liquidCtx.lineWidth=brushWidth*.12;
      liquidCtx.strokeStyle='rgba(255,255,255,.3)';
      liquidCtx.stroke();
  
      liquidCtx.restore();
  
      lastPaint={x:px,y:py};
      liquidTexture.needsUpdate=true;
    }
  
    renderer.render(scene,camera);
}

function destroy(){
    destroyed=true;

    if(resizeObserver){
    resizeObserver.disconnect();
    resizeObserver=null;
    }

    if(renderer){
    renderer.dispose();
    renderer.domElement.remove();
    renderer=null;
    }

    if(liquidTexture){
        liquidTexture.dispose();
    }

    if(scene){
    scene.traverse(object=>{
        if(object.geometry)object.geometry.dispose();

        if(object.material){
        if(Array.isArray(object.material)){
            object.material.forEach(m=>m.dispose());
        }else{
            object.material.dispose();
        }
        }
    });
    scene=null;
    }

    liquidCanvas=null;
    liquidCtx=null;
    liquidTexture=null;
    liquidPlane=null;
    lastPaint=null;
    camera=null;
    animationRoot=null;
    panGroup=null;
    coverageMeshes=[];
    latest=null;
}

window.SpreadJelly3D={
create,
update,
render,
destroy
};
})();
