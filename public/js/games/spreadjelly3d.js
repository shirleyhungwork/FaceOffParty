
(function(){
    'use strict';
  
    let renderer=null;
    let scene=null;
    let camera=null;
    let animationRoot=null;
    let panGroup=null;
    let jellyGroup=null;
    let jellyBody=null;
    let eyesGroup=null;
    let pupils=[];
    let puddle=null;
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
      if(!THREE || !container)return false;
  
      destroy();
  
      destroyed=false;
      latest=null;
      startTime=performance.now();
  
      scene=new THREE.Scene();
      scene.background=new THREE.Color('#30221e');
  
      camera=new THREE.PerspectiveCamera(
        34,
        600/440,
        .1,
        100
      );
      camera.position.set(0,7.6,10.8);
      camera.lookAt(0,.15,0);
  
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
      renderer.toneMappingExposure=1.15;
      renderer.shadowMap.enabled=true;
      renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  
      renderer.domElement.className='sj-webgl';
      renderer.domElement.setAttribute(
        'aria-label',
        'Three-dimensional Spread Jelly game pan'
      );
      container.appendChild(renderer.domElement);
  
      // Soft studio lighting.
      scene.add(new THREE.HemisphereLight(
        0xeaf8ff,
        0x64758d,
        2.0
      ));
  
      const key=new THREE.DirectionalLight(0xfff4df,3.2);
      key.position.set(-4,8,5);
      key.castShadow=true;
      key.shadow.mapSize.set(1024,1024);
      key.shadow.camera.left=-6;
      key.shadow.camera.right=6;
      key.shadow.camera.top=6;
      key.shadow.camera.bottom=-6;
      scene.add(key);
  
      const fill=new THREE.DirectionalLight(0x9bdcff,1.5);
      fill.position.set(5,4,-4);
      scene.add(fill);
  
      const rimLight=new THREE.PointLight(0xffffff,1.1,18);
      rimLight.position.set(0,5,-4);
      scene.add(rimLight);
  
      // Warm kitchen countertop.
    const counter=new THREE.Mesh(
        new THREE.PlaneGeometry(18,14),
        new THREE.MeshStandardMaterial({
        color:'#68432e',
        roughness:.48,
        metalness:.04
        })
    );
    counter.rotation.x=-Math.PI/2;
    counter.position.y=-.34;
    counter.receiveShadow=true;
    scene.add(counter);
    
    // Kitchen wall behind the pan.
    const kitchenWall=new THREE.Mesh(
        new THREE.PlaneGeometry(18,8),
        new THREE.MeshStandardMaterial({
        color:'#49332b',
        roughness:.9
        })
    );
    kitchenWall.position.set(0,3.3,-5.5);
    scene.add(kitchenWall);
    
    // Dark, warm backsplash.
    const backsplash=new THREE.Mesh(
        new THREE.PlaneGeometry(18,2.1),
        new THREE.MeshStandardMaterial({
        color:'#31504d',
        roughness:.55
        })
    );
    backsplash.position.set(0,1.45,-5.35);
    scene.add(backsplash);
    
    // Subtle backsplash tile pattern.
    const tileMaterial=new THREE.MeshStandardMaterial({
        color:'#52716a',
        roughness:.48
    });
    for(let row=0;row<4;row++){
        for(let col=0;col<16;col++){
        const tile=new THREE.Mesh(
            new THREE.BoxGeometry(1.08,.48,.035),
            tileMaterial
        );
        tile.position.set(
            -8.1+col*1.08,
            .68+row*.52,
            -5.28
        );
        scene.add(tile);
        }
    }
    
    // Upper kitchen cabinets.
    const cabinetMaterial=new THREE.MeshStandardMaterial({
        color:'#60402f',
        roughness:.62
    });
    for(const x of [-5.4,-2.8,2.8,5.4]){
        const cabinet=new THREE.Mesh(
        new THREE.BoxGeometry(2.35,1.45,.55),
        cabinetMaterial
        );
        cabinet.position.set(x,3.45,-5.05);
        scene.add(cabinet);
    }
  
      animationRoot=new THREE.Group();
      scene.add(animationRoot);
  
      panGroup=new THREE.Group();
      animationRoot.add(panGroup);
  
      // Handle, extending toward the player.
      const handle=new THREE.Mesh(
        new THREE.CylinderGeometry(.22,.27,2.35,48),
        material('#35465c',.24,.78)
      );
      handle.rotation.x=Math.PI/2;
      handle.position.set(0,.02,3.55);
      handle.castShadow=true;
      panGroup.add(handle);
  
      const handleEnd=new THREE.Mesh(
        new THREE.SphereGeometry(.25,32,20),
        material('#26374e',.2,.7)
      );
      handleEnd.scale.set(1,.85,1.3);
      handleEnd.position.set(0,.02,4.7);
      panGroup.add(handleEnd);
  
      // Deep pan body.
      const panBase=new THREE.Mesh(
        new THREE.CylinderGeometry(2.88,3.03,.42,96),
        material('#34465e',.22,.82)
      );
      panBase.scale.z=.79;
      panBase.position.y=-.04;
      panBase.castShadow=true;
      panBase.receiveShadow=true;
      panGroup.add(panBase);
  
      // Brushed-metal cooking surface.
      const interior=new THREE.Mesh(
        new THREE.CylinderGeometry(2.73,2.73,.12,96),
        material('#aabccc',.28,.68)
      );
      interior.scale.z=.78;
      interior.position.y=.205;
      interior.receiveShadow=true;
      panGroup.add(interior);
  
      // Raised rolled metal rim.
      const rim=new THREE.Mesh(
        new THREE.TorusGeometry(2.76,.16,24,112),
        material('#dce8f0',.17,.82)
      );
      rim.rotation.x=Math.PI/2;
      rim.scale.z=.78;
      rim.position.y=.26;
      rim.castShadow=true;
      panGroup.add(rim);
  
      const innerRim=new THREE.Mesh(
        new THREE.TorusGeometry(2.59,.045,12,112),
        material('#748ba1',.24,.72)
      );
      innerRim.rotation.x=Math.PI/2;
      innerRim.scale.z=.78;
      innerRim.position.y=.285;
      panGroup.add(innerRim);
  
      // Coverage cells: positioned on the pan's actual surface.
      const coverageGeometry=new THREE.CircleGeometry(.32,40);
  
      for(let row=0;row<8;row++){
        for(let col=0;col<12;col++){
          const tileMaterial=new THREE.MeshPhysicalMaterial({
            color:'#ffc04f',
            roughness:.2,
            metalness:0,
            clearcoat:1,
            clearcoatRoughness:.08,
            transparent:true,
            opacity:0,
            depthWrite:false
          });
  
          const tile=new THREE.Mesh(
            coverageGeometry,
            tileMaterial
          );
  
          tile.rotation.x=-Math.PI/2;
          tile.position.set(
            -2.37+col*(4.74/11),
            .278,
            -1.72+row*(3.44/7)
          );
  
          tile.renderOrder=2;
          coverageMeshes.push(tile);
          panGroup.add(tile);
        }
      }
  
      // The jelly puddle grows beneath the character.
      puddle=new THREE.Mesh(
        new THREE.SphereGeometry(1,64,40),
        material('#ffbd4a',.16,0,{
          transparent:true,
          opacity:.0
        })
      );
      puddle.position.set(0,.32,0);
      puddle.scale.set(.1,.025,.1);
      puddle.renderOrder=3;
      panGroup.add(puddle);
  
      // Character group.
      jellyGroup=new THREE.Group();
      jellyGroup.position.set(0,.72,0);
      panGroup.add(jellyGroup);
  
      const jellyGeometry=new THREE.SphereGeometry(
        .57,64,48
      );
  
      jellyGeometry.userData.originalPositions=
        jellyGeometry.attributes.position.array.slice();
  
      jellyBody=new THREE.Mesh(
        jellyGeometry,
        material('#ffb83e',.13,0,{
          clearcoat:1,
          clearcoatRoughness:.07
        })
      );
      jellyBody.castShadow=true;
      jellyBody.receiveShadow=true;
      jellyGroup.add(jellyBody);
  
      // Eye group faces the camera.
      eyesGroup=new THREE.Group();
      eyesGroup.position.set(0,.12,.49);
      jellyGroup.add(eyesGroup);
  
      pupils=[];
  
      for(const side of [-1,1]){
        const eye=new THREE.Mesh(
          new THREE.SphereGeometry(.105,32,24),
          material('#ffffff',.12,0)
        );
        eye.scale.set(1,1.12,.58);
        eye.position.set(side*.17,0,0);
        eyesGroup.add(eye);
  
        const pupil=new THREE.Mesh(
          new THREE.SphereGeometry(.052,24,20),
          material('#24334b',.12,0)
        );
        pupil.position.set(side*.17,0,.055);
        eyesGroup.add(pupil);
        pupils.push(pupil);
  
        const glint=new THREE.Mesh(
          new THREE.SphereGeometry(.018,16,12),
          new THREE.MeshBasicMaterial({color:'#ffffff'})
        );
        glint.position.set(side*.17-.014,.022,.098);
        eyesGroup.add(glint);
      }
  
      // A small glossy highlight on the jelly.
      const highlight=new THREE.Mesh(
        new THREE.SphereGeometry(.105,24,18),
        new THREE.MeshBasicMaterial({
          color:0xffffff,
          transparent:true,
          opacity:.62
        })
      );
      highlight.scale.set(1.6,.42,.28);
      highlight.position.set(-.19,.28,.36);
      jellyGroup.add(highlight);
  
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
        tile.visible=covered;
  
        if(covered){
          tile.material.color.setHSL(
            currentHue/360,.88,.59
          );
        }
      }
  
      const color=new THREE.Color();
      color.setHSL(currentHue/360,.92,.59);
  
      jellyBody.material.color.copy(color);
      puddle.material.color.copy(color);
  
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
  
    function deformJelly(time,spread,speed){
      const geometry=jellyBody.geometry;
      const position=geometry.attributes.position;
      const original=geometry.userData.originalPositions;
  
      const melt=THREE.MathUtils.clamp(spread/.9,0,1);
      const amplitude=.025+speed*.055+(1-melt)*.018;
  
      for(let i=0;i<position.count;i++){
        const ix=i*3;
        const x=original[ix];
        const y=original[ix+1];
        const z=original[ix+2];
  
        const wave=
          Math.sin(x*7+time*5)*Math.cos(z*6-time*3)*
          amplitude;
  
        const lower=Math.max(0,-y);
        const flatten=1-melt*.22;
  
        position.array[ix]=x*(1+wave*.55);
        position.array[ix+1]=y*flatten+wave-lower*melt*.06;
        position.array[ix+2]=z*(1+wave*.55);
      }
  
      position.needsUpdate=true;
      geometry.computeVertexNormals();
    }
  
    function render(){
      if(!renderer||destroyed)return;
  
      const time=(performance.now()-startTime)/1000;
  
      const dx=targetX-currentX;
      const dz=targetZ-currentZ;
  
      currentX+=dx*.12;
      currentZ+=dz*.12;
  
      const speed=Math.min(1,Math.hypot(dx,dz)*2.8);
      const melt=THREE.MathUtils.clamp(currentSpread/.88,0,1);
  
      // Pan responds gently to player movement.
      panGroup.rotation.x=THREE.MathUtils.lerp(
        panGroup.rotation.x,
        -currentZ*.018,
        .08
      );
      panGroup.rotation.z=THREE.MathUtils.lerp(
        panGroup.rotation.z,
        currentX*.018,
        .08
      );
  
      // Jelly moves smoothly and reacts to momentum.
      jellyGroup.position.x=currentX;
      jellyGroup.position.z=currentZ;
      jellyGroup.position.y=
        .85-melt*.25+
        Math.abs(Math.sin(time*7))*.055*(1-melt);
  
      jellyGroup.rotation.z=THREE.MathUtils.lerp(
        jellyGroup.rotation.z,
        -dx*.16,
        .12
      );
      jellyGroup.rotation.x=THREE.MathUtils.lerp(
        jellyGroup.rotation.x,
        dz*.12,
        .12
      );
  
      const width=1+melt*.62+speed*.08;
      const height=1-melt*.56-speed*.06;

      // Calculate before updating the character's eyes.
      const eyeScale=THREE.MathUtils.clamp(
      1-currentSpread*1.15,0,1
      );

      jellyBody.scale.set(width,height,width);

      eyesGroup.scale.set(
      eyeScale*width,
      eyeScale*height,
      eyeScale
      );
      eyesGroup.position.y=.12*height;
      eyesGroup.position.z=.49*width;
      eyesGroup.scale.set(
      eyeScale*width,
      eyeScale*height,
      eyeScale
      );
      eyesGroup.position.y=.12*height;
      eyesGroup.position.z=.49*width;
      deformJelly(time,currentSpread,speed);
  
      for(let i=0;i<pupils.length;i++){
        pupils[i].position.x=(i===0?-.17:.17)+
          THREE.MathUtils.clamp(dx*2,-.035,.035);
        pupils[i].position.y=
          THREE.MathUtils.clamp(-dz*2,-.035,.035);
      }
  
      // Glossy puddle expands as the character melts.
      puddle.position.x=currentX;
      puddle.position.z=currentZ;
      puddle.scale.set(
        .1 + melt * 1.45,
        .025 + melt * .035,
        .1 + melt * 1.12
      );
      puddle.material.opacity = melt * .82;
  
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
  
      camera=null;
      animationRoot=null;
      panGroup=null;
      jellyGroup=null;
      jellyBody=null;
      eyesGroup=null;
      pupils=[];
      puddle=null;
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
  