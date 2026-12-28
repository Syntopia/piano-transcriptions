import {palm,surface,world} from './kinematics.js';
import * as T from './vendor/three.module.js';

// Subdivide the same connected control cage each frame. The edge map and face
// topology are constant, only the joint positions change.
function subdivision(count, faces) {
  const edges=new Map(), quads=[], degree=new Uint8Array(count);
  const centers=count+faces.length;
  for (const [i,face] of faces.entries()) {
    const mid=face.map((a,j)=>{
      const b=face[(j+1)%4], key=Math.min(a,b)*count+Math.max(a,b);
      if (!edges.has(key)) edges.set(key,{a,b,index:centers+edges.size,faces:[]});
      const edge=edges.get(key);
      edge.faces.push(i+count);
      degree[a]++;
      return edge.index;
    });
    face.forEach((v,j)=>quads.push([v,mid[j],count+i,mid[(j+3)%4]]));
  }
  const output=Array.from({length:centers+edges.size},()=>new T.Vector3());
  return {faces:quads,count:output.length,apply(input) {
    for (let i=0;i<count;i++) output[i].copy(input[i]).multiplyScalar(1-2/degree[i]);
    faces.forEach((face,i)=>{
      const center=output[i+count].set(0,0,0);
      for (const v of face) center.addScaledVector(input[v],.25);
      for (const v of face) output[v].addScaledVector(center,1/degree[v]**2);
    });
    for (const {a,b,index,faces:[i,j]} of edges.values()) {
      output[index].addVectors(input[a],input[b]).add(output[i]).add(output[j]).multiplyScalar(.25);
      output[a].addScaledVector(input[b],1/degree[a]**2);
      output[b].addScaledVector(input[a],1/degree[b]**2);
    }
    return output;
  }};
}

const V=T.Vector3;
function cage(hand) {
  const {sign,chains}=hand;
  const points=[], faces=[];
  function vertex(v) { return points.push(v)-1; }
  function join(a,b,skip=-1) {
    for (let j=0;j<a.length;j++) {
      const k=(j+1)%a.length;
      if (j!==skip) faces.push([a[j],a[k],b[k],b[j]]);
    }
  }
  // Wrist, heel of the palm, base of thumb and arched knuckle line.
  let last,thumb;
  const knuckles=[];
  for (let row=0;row<palm.length;row++) {
    const ring=[];
    for (const top of [1,-1]) for (let i=0;i<=4;i++) {
      const u=(top===1?i:4-i)/2-1;
      ring.push(vertex(world(hand,surface(row,u,top))));
    }
    if (!last) {
      for (let i=0;i<4;i++) faces.push([i+1,i,9-i,8-i]);
    } else {
      join(last,ring,row===5?9:-1);
      if (row===5) thumb=[last[9],last[0],ring[0],ring[9]];
    }
    last=ring;
  }
  for (let i=0;i<4;i++) knuckles.push([last[i],last[i+1],last[8-i],last[9-i]]);
  // Thumb and fingers use distinct joint lengths and bend planes.
  [thumb,...knuckles].forEach((root,f)=>{
    const {root:base,pip,dip,end}=chains[f];
    const scale=[1.22,1,1.03,.96,.85][f];
    const path=[base,base.clone().lerp(pip,.25),pip.clone().lerp(base,.19),pip,
      pip.clone().lerp(dip,.52),dip,dip.clone().lerp(end,.62),end,
      end.clone().addScaledVector(end.clone().sub(dip).normalize(),.29*scale)];
    let prev=root;
    for (let j=1;j<path.length;j++) {
      const axis=path[Math.min(path.length-1,j+1)].clone().sub(path[j-1]).normalize();
      const side=f===0 ? new V(0,1,0) : new V(sign,0,0);
      side.addScaledVector(axis,-side.dot(axis)).normalize();
      const up=side.clone().cross(axis).multiplyScalar(sign);
      const r=scale*[0,.443,.37,.425,.324,.352,.303,.314,.202][j];
      const ring=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v])=>
        vertex(path[j].clone().addScaledVector(side,u*r).addScaledVector(up,v*r*1.04)));
      join(prev,ring);
      prev=ring;
    }
    faces.push(prev);
  });
  return {points,faces};
}

export function hand(sign) {
  let first,second,position;
  const geometry=new T.BufferGeometry();
  // A single visible glass surface keeps the keyboard legible through the palm.
  const glass=new T.ShaderMaterial({
    transparent:true, side:T.DoubleSide, forceSinglePass:true, depthWrite:false,
    uniforms:{tint:{value:sign===1?new T.Vector3(.14,.43,.58):new T.Vector3(.68,.36,.19)}},
    vertexShader:`
      varying vec3 N, V;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        V=-p.xyz;
        N=normalMatrix*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform vec3 tint;
      varying vec3 N,V;
      float light(float d,float w){return exp(-w*d*d);}
      void main(){
        vec3 n=normalize(N), v=normalize(V);
        vec3 r=reflect(-v,n);
        float edge=1.-abs(dot(n,v));
        float strip=abs(r.x+.28*r.y)-.62;
        float sky=light(r.y-.5,19.)*(.46+.54*smoothstep(-.4,.7,r.x));
        float glint=light(r.y+.58,900.)+.81*light(strip,1240.)+.47*light(r.y-.87,840.);
        vec3 c=mix(tint,vec3(.74,.87,1.),.18+.54*sky);
        c*=.64+.36*smoothstep(-.6,.6,r.x);
        c+=vec3(.24,.31,.39)*light(strip,42.)+.95*edge*edge;
        float alpha=.28+.64*edge+.27*sky+.13*light(strip,52.);
        gl_FragColor=vec4(mix(c,vec3(1.),min(1.,glint)),min(1.,alpha+.68*glint));
      }`
  });
  const shell=new T.Mesh(geometry,glass);
  const depth=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false}));
  depth.renderOrder=2;
  shell.frustumCulled=depth.frustumCulled=false;
  shell.add(depth);
  return {shell,update(pose) {
    const {points,faces}=cage(pose);
    if (!first) {
      first=subdivision(points.length,faces);
      second=subdivision(first.count,first.faces);
      position=new T.BufferAttribute(new Float32Array(second.count*3),3).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute('position',position);
      geometry.setIndex(second.faces.flatMap(([a,b,c,d])=>[a,b,c,a,c,d]));
    }
    const vertices=second.apply(first.apply(points));
    for (let i=0;i<vertices.length;i++) vertices[i].toArray(position.array,i*3);
    position.needsUpdate=true;
    geometry.computeVertexNormals();
  }};
}
