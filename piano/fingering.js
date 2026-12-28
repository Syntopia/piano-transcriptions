// Distances are in white key widths, measured from middle C.
export function keyX(k) {
  return 7 * (Math.floor(k/12)-5) + [0,.43,1,1.57,2,3,3.4,4,4.5,5,5.6,6][k%12];
}

const spread = [-2.32,-.93,.11,1.09,2.01];
const clamp = x => Math.max(0,Math.min(1,x));
const ease = x => clamp(x)**2 * (3-2*clamp(x));
const mix = (a,b,u) => a+(b-a)*u;

// Practical limits for a held interval, indexed from thumb (0) to little (4).
const reach = [[0,3.8,5,6.1,8.2],[0,0,2.15,3.4,5],[0,0,0,1.92,3.65],[0,0,0,0,2.4]];
function excess(a,b,sign) {
  if (a.f>b.f) return excess(b,a,sign);
  const gap=(b.x-a.x)*sign;
  if (gap<=0 || a.f===b.f) return Infinity;
  const minimum=.4+.72*(b.f-a.f-1);
  return Math.max(0,gap-reach[a.f][b.f],minimum-gap);
}

function choices(chord,sign) {
  const options=[];
  for (let mask=1;mask<32;mask++) {
    const fingers=[0,1,2,3,4].filter(f=>mask & (1<<f));
    if (fingers.length!==chord.length) continue;
    const hits=chord.map((n,i)=>({...n,f:fingers[i]}));
    const x=hits.reduce((sum,h)=>sum+h.x-sign*spread[h.f],0)/hits.length;
    let cost=0;
    for (const [i,h] of hits.entries()) {
      cost+=[.16,0,.03,.18,.4][h.f]+(h.x-x-sign*spread[h.f])**2;
      if (h.black) cost+=[2.6,0,0,.1,1.65][h.f];
      for (let j=0;j<i;j++) cost+=20*excess(hits[j],h,sign)**2;
    }
    options.push({x,hits,cost,on:hits[0].on});
  }
  return options;
}

function transition(a,b,sign) {
  const dt=b.on-a.on, speed=clamp(210/dt);
  const distance=Math.abs(a.x-b.x);
  let cost=.74*distance**1.5;
  // Judge a chord change as a whole. A held key can remain under its finger
  // even when one of the other notes moves past it.
  const held=[];
  for (const p of a.held) {
    if (p.off<=b.on || b.hits.some(q=>q.k===p.k)) continue;
    if (b.hits.some(q=>excess(p,q,sign)>.04)) cost+=Math.min(5,(p.off-b.on)/28);
    else held.push(p);
  }
  if (a.hits.length===1 && b.hits.length===1) {
    const p=a.hits[0], q=b.hits[0], dx=sign*(q.x-p.x);
    if (!dx) {
      // A repeated attack at speed benefits from a finger change.
      if (p.f===q.f) cost+=Math.max(0,(142-dt)/14);
      else if (dt>=142) cost+=2.2;
    } else if (p.f===q.f) cost+=5;
    else if (dx*(q.f-p.f)<0) {
      const thumb=p.f===0?p:q, other=p.f===0?q:p;
      cost+=thumb.f!==0 ? 9 : [0,1.6,0,.46,5.4][other.f]+(thumb.black?3:0);
    } else if (Math.abs(dx)<3) {
      cost+=.82*Math.abs(dx-(spread[q.f]-spread[p.f]));
    }
    const prior=a.prev?.hits;
    if (prior?.length===1 && b.on-a.prev.on<400) {
      const r=prior[0];
      if (r.k===q.k && dx && r.f!==q.f) cost+=2.4;
      if ((q.x-p.x)*(p.x-r.x)>0 && r.f===q.f) cost+=2;
    }
  } else {
    for (const h of b.hits) if (a.hits.some(p=>p.k===h.k && p.f!==h.f)) cost+=2;
  }
  return {cost:a.cost+speed*cost,held};
}

export function plan(notes,sign) {
  const chords=new Map();
  for (const {on,off,k} of notes) {
    if (!chords.has(on)) chords.set(on,[]);
    const x=keyX(k);
    chords.get(on).push({x,k,on,off,black:!Number.isInteger(x)});
  }
  // Score entire paths, carrying the surviving fingers of earlier chords.
  let previous=[];
  for (const chord of chords.values()) {
    const options=choices(chord.sort((a,b)=>sign*(a.x-b.x)),sign);
    for (const o of options) {
      let best=Infinity;
      o.held=o.hits;
      for (const p of previous) {
        const {cost,held}=transition(p,o,sign);
        if (cost<best) { best=cost; o.prev=p; o.held=held.concat(o.hits); }
      }
      if (previous.length) o.cost+=best;
    }
    previous=options;
  }
  const poses=[];
  for (let p=previous.sort((a,b)=>a.cost-b.cost)[0];p;p=p.prev) poses.push(p);
  poses.reverse();

  for (const p of poses) {
    const offsets=p.held.map(h=>h.x-sign*spread[h.f]);
    p.x=(Math.min(...offsets)+Math.max(...offsets))/2;
    const keys=p.held.map(h=>h.x);
    const span=Math.max(...keys)-Math.min(...keys);
    p.z=Math.min(-Math.max(0,span-5)*.23,...p.held.map(h=>h.black?[-.88,-.68,-.46,-.62,-.91][h.f]:0));
    const last=p.prev;
    if (!last) {p.move=1;continue;}
    const jump=Math.abs(last.x-p.x), dt=p.on-last.on;
    p.move=Math.min(dt*.79,112+jump*25,340);
    for (const h of last.held) {
      if (p.held.includes(h)) continue;
      const reuse=p.hits.find(q=>q.f===h.f);
      const travel=reuse ? 44+Math.abs(reuse.x-h.x)*28 : 0;
      const available=p.on-h.on;
      const lead=Math.min(available-Math.min(available*.61,55),Math.max(travel,jump>3?p.move:62));
      h.off=Math.min(h.off,p.on-lead);
    }
    // Tuck the thumb near the front lip while another finger passes over it.
    if (last.hits.length===1 && p.hits.length===1 && dt<320) {
      const a=last.hits[0], b=p.hits[0];
      if ((a.x-b.x)*sign*(a.f-b.f)<0 && a.f*b.f===0) {
        const thumb=a.f===0?a:b;
        thumb.cross=true;
        const center=(last.x+p.x)/2;
        last.x=mix(last.x,center,.32);
        p.x=mix(p.x,center,.32);
      }
    }
  }
  const fingers=spread.map((_,f)=>poses.flatMap(p=>p.hits.filter(h=>h.f===f)));
  return {poses,fingers,sign};
}

function before(list,t) {
  let lo=0,hi=list.length;
  while (lo<hi) {
    const mid=(lo+hi)>>1;
    if (list[mid].on<=t) lo=mid+1;
    else hi=mid;
  }
  return lo-1;
}

function position({poses},t) {
  const i=before(poses,t);
  const a=poses[Math.max(0,i)], b=poses[Math.min(i+1,poses.length-1)];
  const u=ease((t-b.on+b.move)/b.move);
  const lift=4*u*(1-u)*Math.min(.65,Math.abs(b.x-a.x)*.088);
  return {x:mix(a.x,b.x,u),z:mix(a.z,b.z,u),lift};
}

function fingertip(events,f,t,hand) {
  const i=before(events,t), prev=events[i], next=events[i+1];
  // Blend from the last contact to the next, including back-to-back notes.
  const gap=prev && next ? next.on-prev.off : Infinity;
  const travel=ease((t-(prev?.off ?? 0))/gap);
  const release=prev ? 1-ease((t-prev.off)/142) : 0;
  const prepare=next ? ease((t-next.on+165)/165) : 0;
  const a=release*(1-prepare*travel), b=prepare*(1-release*(1-travel));
  const idle=clamp(1-a-b);
  const home=hand.x+hand.sign*spread[f];
  let x=home, z=hand.z+[-.6,-1.54,-1.78,-1.47,-1.12][f];
  let y=[.59,.77,.84,.83,.68][f]+hand.lift+Math.max(0,-z-1.37)*.5;
  let press=0,hit;
  const restZ=z, restY=y;
  for (const [h,w] of [[prev,a],[next,b]]) {
    if (!w) continue;
    const dz=h.black ? (f===0 ? -2.38 : -2.54) : h.cross ? -.49 : [-.79,-1.32,-1.5,-1.29,-.92][f];
    // Carry the fingers along with the wrist during a long leap.
    const delta=h.x-home;
    x+=w*mix(Math.max(-2,Math.min(2,delta)),delta,w*w);
    z+=w*(dz-restZ);
    const ramp=Math.min(36,gap*.43,Math.max(28,(h.off-h.on)*.44));
    const down=h===prev ? 1-ease((t-h.off)/ramp) : ease((t-h.on+ramp)/ramp);
    const angle=(h.black ? .059 : .062)*down;
    const top=(h.black ? .54 : 0)-(6.36+dz)*Math.tan(angle);
    const pad=[.36,.302,.31,.294,.265][f];
    y+=w*(top+pad+(1-down)*(h.cross ? .23 : .54)-restY);
    if (down>press) {press=down;hit=h;}
  }
  // Lift through the middle of a quick reposition between different keys.
  if (a*b>0 && prev.k!==next.k) y+=1.3*a*b;
  return {x,y,z,hit,press,idle};
}

export function pose(part,t) {
  const {sign,fingers}=part;
  const hand={x:0,z:0,lift:0,sign};
  // Symmetric smoothing also works after a seek or a direction change.
  for (let i=-4;i<=4;i++) {
    const p=position(part,t+i*22), w=(5-Math.abs(i))/25;
    hand.x+=p.x*w;
    hand.z+=p.z*w;
    hand.lift+=p.lift*w;
  }
  hand.tips=fingers.map((events,f)=>fingertip(events,f,t,hand));
  return hand;
}
