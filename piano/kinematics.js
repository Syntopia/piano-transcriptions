import {Vector3 as V} from './vendor/three.module.js';

// Palm coordinates use the same cross sections for the skin and the IK roots.
// Each row gives depth, half width, height, half thickness and lateral offset.
export const palm=[
  [14,2.4,1.1,1.55,-1.7],[7,1.66,1.45,1.02,-.64],[4.7,1.31,1.6,.79,-.26],
  [3.93,1.33,1.65,.78,-.16],[3.22,1.62,1.69,.86,-.11],
  [1.73,1.9,1.94,.83,.03],[1.14,1.88,2.04,.71,.18],[.78,1.82,2.08,.56,.23]
];
export function surface(row,u,top) {
  const [d,w,y,h,x]=palm[row];
  const arch=d<2 ? -.29*u*u-.13*u : 0;
  const back=d<2 ? .4*u*u+.13*u : 0;
  return new V(x+w*u,y+arch+top*h*(1-.38*u*u),d+back);
}
const roots=[surface(4,-1,0).lerp(surface(5,-1,0),.5)];
for (let i=0;i<4;i++) roots.push(surface(7,i/2-1,0).lerp(surface(7,(i+1)/2-1,0),.5));

export function world(h,p) {
  const depth=p.z-1;
  const angle=h.yaw*Math.min(1,4/p.z);
  const c=Math.cos(angle),s=Math.sin(angle);
  const x=p.x*Math.cos(h.roll)-(p.y-2)*Math.sin(h.roll);
  const y=p.x*Math.sin(h.roll)+(p.y-2)*Math.cos(h.roll);
  return new V(h.x+h.sign*(c*x-s*depth),2+y+h.lift,h.z+1+s*x+c*depth);
}

// Segment lengths from base to pad centre in white key widths. The thumb
// includes its metacarpal and has a separate plane of opposition.
const bones=[[1.66,1.34,1.04],[1.7,1.05,.78],[1.86,1.17,.85],[1.74,1.1,.8],[1.45,.95,.73]];
const length=bones.map(([a,b,c])=>a+b+c);

// Solve a planar chain in the plane spanned by the target and bend pole.
// Coupling distal flexion to the middle joint leaves one monotonic distance
// equation. The solution preserves all three lengths, including at full reach.
function chain(root,tip,f,sign) {
  const [a,b,c]=bones[f], ratio=f===0 ? .8 : .63;
  const axis=new V(tip.x,tip.y,tip.z).sub(root);
  const distance=axis.length();
  axis.normalize();
  const bend=f===0 ? new V(-sign,.95,0) : new V(0,1,-.24);
  bend.addScaledVector(axis,-bend.dot(axis)).normalize();
  let lo=.09,hi=f===0 ? 1.33 : 1.86;
  for (let j=0;j<14;j++) {
    const q=(lo+hi)/2;
    const d2=a*a+b*b+c*c+2*(a*b*Math.cos(q)+b*c*Math.cos(ratio*q)+a*c*Math.cos((1+ratio)*q));
    if (d2>distance*distance) lo=q;
    else hi=q;
  }
  const q=(lo+hi)/2, r=q*(1+ratio);
  const angle=Math.atan2(b*Math.sin(q)+c*Math.sin(r),a+b*Math.cos(q)+c*Math.cos(r));
  function link(start,len,theta) {
    return start.clone().addScaledVector(axis,len*Math.cos(theta)).addScaledVector(bend,len*Math.sin(theta));
  }
  const pip=link(root,a,angle), dip=link(pip,b,angle-q);
  const end=link(dip,c,angle-r);
  return {root,pip,dip,end};
}

function fitWrist(h) {
  // A black-key reach draws that side of the palm forward. Roll gently
  // towards the loaded fingers, and carry the free fingers with the wrist.
  const start={x:h.x,z:h.z,lift:h.lift};
  let torque=0,weight=1;
  h.tips.forEach((tip,f)=>{
    torque+=(1-tip.idle)*(f-2);
    weight+=1-tip.idle;
  });
  h.roll=-.082*torque/weight;
  const thumb=h.tips[0];
  h.yaw=-.08*torque/weight+Math.min(.32,Math.max(0,-thumb.z-1.6)*.43)*(1-thumb.idle);
  for (const [f,tip] of h.tips.entries()) {
    if (f===0) continue;
    // Reach farther along a white key when sharing a chord with black keys.
    const base=world(h,roots[f]);
    const spare=length[f]-.16-base.distanceTo(tip);
    tip.z-=Math.max(0,Math.min(spare,tip.z+1.68,2.1-base.z+tip.z))*.9;
  }
  for (let pass=0;pass<6;pass++) {
    for (const [f,tip] of h.tips.entries()) {
      if (tip.idle===1) continue;
      const base=world(h,roots[f]);
      const delta=new V(tip.x,tip.y,tip.z).sub(base);
      const d=delta.length();
      const over=d-length[f]+.1;
      if (over<=0) continue;
      const push=over*(1-tip.idle)*(.2+.8*tip.press)/d;
      h.x+=delta.x*push*.72;
      h.z+=delta.z*push;
      h.lift=Math.max(-.32,h.lift+delta.y*push*.55);
    }
  }
  const fan=(h.tips[4].x-h.tips[0].x)*h.sign-4.33;
  for (const [f,tip] of h.tips.entries()) {
    tip.x+=(h.x-start.x)*tip.idle;
    tip.x+=h.sign*fan*(f-2)*.21*tip.idle;
    tip.z+=(h.z-start.z)*tip.idle;
    tip.y+=(h.lift-start.lift)*tip.idle;
    if (f>0) {
      // Avoid pulling a free finger sideways to a future note before the
      // palm has moved.
      const base=world(h,roots[f]);
      const limit=Math.max(.85,(base.z-tip.z)*.56);
      const dx=tip.x-base.x;
      tip.x+=(Math.max(-limit,Math.min(limit,dx))-dx)*Math.min(1,tip.idle*3);
    }
  }
}

function separate(a,b,sign,space,ordered) {
  const dx=sign*(b.x-a.x);
  const dz=a.z-b.z, dy=a.y-b.y;
  const freeA=(1-a.press)**2, freeB=(1-b.press)**2;
  const distance=ordered ? dx+Math.min(.64,Math.hypot(dz,dy)*.44) : Math.hypot(Math.max(0,dx),dz,dy);
  if (distance>=space || !(freeA+freeB)) return;
  const move=sign*(space-distance)/Math.max(1,freeA+freeB);
  a.x-=move*freeA;
  b.x+=move*freeB;
}

export function solveHands(hands) {
  const [right,left]=hands;
  const apart=Math.max(0,(4.55-right.x+left.x)/2);
  const tuck=Math.max(0,Math.min(1,5.9-right.x+left.x));
  for (const h of hands) {
    h.x+=h.sign*apart;
    h.z-=h.sign*apart*.36;
    for (const [f,tip] of h.tips.entries()) {
      tip.x+=h.sign*apart*tip.idle;
      if (f===0) {
        tip.z+=apart*tip.idle;
        if (h===right) tip.y+=tuck*tip.idle*.85;
      }
    }
    fitWrist(h);
    // Let the little finger curl back when the ring finger leads a jump.
    const pinky=h.tips[4];
    const stretch=h.sign*(h.tips[3].x-h.x)-1.5;
    pinky.z+=Math.max(0,Math.min(.8,stretch))*pinky.idle;
  }
  // Resolve pad clearance without moving a planted finger. A tucked thumb
  // can pass beneath the other fingers because their depths differ.
  for (let j=0;j<7;j++) {
    for (const h of hands) {
      for (let f=2;f<5;f++) separate(h.tips[f-1],h.tips[f],h.sign,.75,true);
      for (let f=1;f<5;f++) separate(h.tips[0],h.tips[f],h.sign,.80,false);
    }
    if (right.x-left.x<9) {
      for (const a of left.tips) for (const b of right.tips) separate(a,b,1,.79,false);
    }
  }
  for (const h of hands) {
    h.chains=h.tips.map((tip,f)=>{
      const clearance=Math.max(0,Math.min(1,(-tip.z-1.6)/.48));
      tip.y+=Math.max(0,.92-tip.y)*clearance*(1-tip.press);
      const joints=chain(world(h,roots[f]),tip,f,h.sign);
      Object.assign(tip,joints.end);
      return joints;
    });
  }
}
