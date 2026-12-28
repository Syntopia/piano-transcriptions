import * as T from './vendor/three.module.js';
import {synthesizer} from './synth.js';
import {hand} from './hand.js';
import {solveHands} from './kinematics.js';
import {keyX,pose} from './fingering.js';

function keyShape(k,edge) {
  const x=keyX(k);
  const black=!Number.isInteger(x);
  const w=black ? .24 : .446;
  const front=black?-2.13:-.04, back=-6.22;
  const outline=new T.Shape();
  outline.moveTo(-w,front);
  outline.lineTo(w,front);
  if (!black) {
    const right=edge==='end' || Number.isInteger(keyX(k+1))?w:keyX(k+1)-x-.325;
    const left=edge==='start' || Number.isInteger(keyX(k-1))?-w:keyX(k-1)-x+.325;
    outline.lineTo(w,-2.015);
    outline.lineTo(right,-2.015);
    outline.lineTo(right,back);
    outline.lineTo(left,back);
    outline.lineTo(left,-2.015);
    outline.lineTo(-w,-2.015);
  } else {
    outline.lineTo(w,back);
    outline.lineTo(-w,back);
  }
  outline.closePath();
  const bevel=black ? .054 : .038;
  const shape=new T.ExtrudeGeometry(outline,{depth:black ? .84 : .74,bevelThickness:bevel,bevelSize:bevel,bevelSegments:4});
  shape.rotateX(-Math.PI/2);
  shape.scale(1,1,-1);
  shape.translate(0,black?-.354:-.778,6.36);
  return shape;
}

function piano(scene,synth) {
  const fingers=Array.from({length:10},()=>new T.Vector3());
  const palms=[new T.Vector3(),new T.Vector3()];
  const materials=new Map();
  function material(style,lit=0) {
    const id=style*4+lit;
    if (materials.has(id)) return materials.get(id);
    const mat=new T.ShaderMaterial({
      side:T.DoubleSide,
      uniforms:{fingers:{value:fingers},palms:{value:palms}},
      defines:{STYLE:style,LIT:lit},
      vertexShader:`
        varying vec3 P,N;
        void main(){
          P=(modelMatrix*vec4(position,1.)).xyz;
          N=mat3(modelMatrix)*normal;
          gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
        }`,
      fragmentShader:`
        varying vec3 P,N;
        uniform vec3 fingers[10],palms[2];
        float shadow(vec2 p,vec2 size){
          vec2 uv=p/size;
          return 1./(1.+dot(uv,uv)*2.);
        }
        void main(){
          vec3 n=normalize(N), r=reflect(normalize(P-cameraPosition),n);
          float top=max(0.,n.y);
          float band=abs(r.x+.28*r.z)-.39;
          float strip=exp(-300.*band*band);
          float gloss=pow(max(0.,dot(r,normalize(vec3(.12,.86,-.45)))),12.);
          #if STYLE==2
            vec3 c=vec3(.034,.042,.063)+vec3(.046,.068,.107)*top;
            c+=vec3(.08,.11,.14)*gloss+vec3(.08)*strip;
            c+=.065*exp(-8.*abs(P.y-1.6));
            c+=vec3(.06,.08,.105)*smoothstep(1.48,2.76,P.y)*exp(-2.*abs(r.x));
          #else
            #if STYLE==0
              vec3 c=mix(vec3(.69,.69,.685),vec3(.967,.962,.918),top);
              c*=.81+.19*smoothstep(-6.3,-1.7,P.z);
              c*=1.-.24*exp(-4.*abs(P.z+6.2));
              float x=mod(P.x+.5,7.)-.5;
              float d=min(min(abs(x-.43),abs(x-1.57)),min(min(abs(x-3.4),abs(x-4.5)),abs(x-5.6)));
              c*=1.-.48*exp(-5.*max(0.,d-.23))*(1.-smoothstep(-2.55,-1.65,P.z));
              c+=.05*gloss+.065*strip;
            #else
              vec3 c=vec3(.028,.03,.046)+vec3(.048,.055,.073)*top;
              float box=abs(P.z+.08*P.x+3.46);
              c+=vec3(.06,.08,.11)*top*exp(-box*box*.75);
              c+=vec3(.059,.072,.088)*gloss+.15*strip+.15*max(0.,-n.x)*top;
              c+=.12*exp(-48.*abs(P.z+2.118))*top;
              c*=.65+.35*smoothstep(-6.35,-4.3,P.z);
            #endif
            #if LIT==1
              c=mix(c,vec3(.025,.68,.59),.74);
            #elif LIT==2
              c=mix(c,vec3(.97,.476,.195),.73);
            #endif
            float occlusion=0.;
            for(int i=0;i<10;i++){
              vec3 d=P-fingers[i];
              occlusion+=shadow(d.xz+.045,vec2(.39,.55))*.21;
            }
            for(int i=0;i<2;i++){
              occlusion+=shadow(P.xz-palms[i].xz,vec2(2.5,2.4))*.38;
            }
            c*=1.-min(.52,occlusion);
          #endif
          gl_FragColor=vec4(c,1.);
        }`
    });
    materials.set(id,mat);
    return mat;
  }
  function rail(y,z,h,d,color) {
    const m=color ? new T.MeshBasicMaterial({color}) : material(2);
    const block=new T.Mesh(new T.BoxGeometry(56,h,d),m);
    block.position.set(2.5,y,z);
    scene.add(block);
  }
  if (!synth) {
    rail(-1.05,-3.36,.52,7.44);
    rail(-.91,.37,.036,.035,0x646976);
    rail(-.795,.155,.05,.19);
    rail(.03,-6.32,.53,.29,0x821222);
    rail(.9,-6.64,.86,.54);
    rail(1.34,-6.62,.041,.56,0xb19863);
    rail(1.39,-6.65,.068,.62);
    rail(6.1,-7.05,10,.59);
    rail(2.32,-6.73,.03,.046,0x565762);
    for (const x of [-24.5,29.5]) {
      const side=new T.Mesh(new T.BoxGeometry(2,2.1,7.8),material(2));
      side.position.set(x,0,-3.5);
      scene.add(side);
    }
  }
  const shapes=new Map(), keys=[];
  const [first,last]=synth?[43,96]:[21,108];
  for (let k=first;k<=last;k++) {
    const x=keyX(k), style=Number(!Number.isInteger(x));
    const edge=synth && (k===first?'start':k===last?'end':null);
    const id=edge || (style?'black':k%12);
    if (!shapes.has(id)) shapes.set(id,keyShape(k,edge));
    const colors=[0,1,2].map(lit=>material(style,lit));
    const mesh=new T.Mesh(shapes.get(id),colors[0]);
    mesh.position.set(x,0,-6.36);
    scene.add(mesh);
    keys[k]={mesh,colors};
  }
  return function update(hands,t,muted,selection) {
    keys.forEach(({mesh,colors})=>{mesh.rotation.x=0;mesh.material=colors[0];});
    hands.forEach((h,i)=>{
      palms[i].set(h.x,0,muted[i]?50:h.z+1);
      h.tips.forEach(({x,y,z,hit,press},f)=>{
        fingers[i*5+f].set(x,y,muted[i]?50:z);
        if (!hit || muted[i]) return;
        const {mesh,colors}=keys[hit.k];
        mesh.rotation.x=Math.max(mesh.rotation.x,press*(hit.black ? .059 : .062));
        if (!selection && hit.on<=t && t<hit.off) mesh.material=colors[i+1];
      });
    });
    // Let sustained notes stay lit after the fingers lift.
    if (selection) for (const n of selection) {
      if (!keys[n.k] || n.instrument==='drums' || n.instrument==='percussion') continue;
      if (!synth && n.instrument!=='piano') continue;
      const {mesh,colors}=keys[n.k];
      mesh.material=colors[(synth ? n.instrument==='bass' || n.hand : n.part) ? 2 : 1];
    }
  };
}

export function createScene(container,synth) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false});
  renderer.setClearColor(0x171b22);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.65));
  container.append(renderer.domElement);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(20,1,1,125);
  const updatePiano=piano(scene,synth);
  const wheels=synth && synthesizer(scene);
  const models=[hand(1),hand(-1)];
  models.forEach(({shell})=>scene.add(shell));
  const badges=Array.from({length:10},(_,i)=>{
    const el=document.createElement('span');
    el.className='finger '+(i<5?'right':'left');
    el.textContent=i%5+1;
    container.append(el);
    return el;
  });
  const gl=renderer.getContext();
  let width,height,fence,retry;
  function draw(parts,t,muted,expression,selection) {
    if (retry) cancelAnimationFrame(retry);
    if (!container.clientWidth) return;
    // Let the score keep ticking while the GPU is busy with the synth panel.
    // Only the most recent pose needs drawing, even when paused after a seek.
    if (fence) {
      if (gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED) {
        retry=requestAnimationFrame(()=>draw(parts,t,muted,expression,selection));
        return;
      }
      gl.deleteSync(fence);
    }
    if (width!==container.clientWidth || height!==container.clientHeight) {
      width=container.clientWidth;
      height=container.clientHeight;
      renderer.setSize(width,height,false);
      camera.aspect=width/height;
    }
    const hands=parts.map(part=>pose(part,t));
    if (synth) {
      const control=wheels(expression);
      if (hands.length===1) hands.push(control);
    }
    solveHands(hands);
    if (synth) {
      // Keep the wheels in view even during the highest notes.
      const distance=Math.max(42.4/camera.aspect,12.8)/(2*Math.tan(Math.PI/18));
      camera.position.set(3.15,distance*.86,distance*.51-3.1);
      camera.lookAt(3.15,.22,-3.1);
    } else {
      // Frame both hands, including the next phrase. A symmetric window keeps
      // the camera in exactly the same place after a seek or speed change.
      const [right,left]=parts.map(part=>{
        let outer=-Infinity;
        for (const [i,p] of part.poses.entries()) {
          const dt=Math.max(i===0?0:p.on-t,t-(part.poses[i+1]?.on ?? Infinity));
          outer=Math.max(outer,p.x*part.sign-Math.max(0,dt-800)*.003);
        }
        return outer*part.sign;
      });
      const center=(right+left)/2;
      const span=Math.max(23,camera.aspect*8.95,right-left+9.7);
      const distance=span/(2*camera.aspect*Math.tan(Math.PI/18));
      camera.position.set(center-1.65,distance*.86,distance*.51-1.92);
      camera.lookAt(center,.22,-1.92);
      camera.rotateZ(-.025);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    hands.forEach((h,i)=>{
      models[i].shell.visible=!muted[i];
      if (!muted[i]) models[i].update(h);
      h.tips.forEach(({hit,x,y,z},f)=>{
        const el=badges[5*i+f];
        el.hidden=muted[i] || !hit || t<hit.on || t>=hit.off ||
          (selection && !selection.some(n=>n.k===hit.k));
        if (el.hidden) return;
        const p=new T.Vector3(x,y+.27,z-.17).project(camera);
        el.style.left=(p.x+1)*50+'%';
        el.style.top=(1-p.y)*50+'%';
      });
    });
    updatePiano(hands,t,muted,selection);
    renderer.render(scene,camera);
    if (synth) fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  }
  return draw;
}
