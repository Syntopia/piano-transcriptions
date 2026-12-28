import * as T from './vendor/three.module.js';

// G2–C7, in white-key widths. The pitch wheel is under the middle finger,
// the modulation wheel under the index finger.
export function synthesizer(scene) {
  const panel=0x303641, edge=0x59616d, dark=0x10141b, ivory=0xe6e5d9;
  const amber=0xffac56, cyan=0x78eddb;
  scene.add(new T.HemisphereLight(0xfffaf4,0xc0cef0,1.65));
  const light=new T.DirectionalLight(0xffffff,2.1);
  light.position.set(-5,10,3);
  scene.add(light);

  const materials=new Map();
  function mesh(shape,x,y,z,color,parent=scene) {
    if (!materials.has(color)) materials.set(color,new T.MeshPhongMaterial({color,shininess:22}));
    const m=new T.Mesh(shape,materials.get(color));
    m.position.set(x,y,z);
    parent.add(m);
    return m;
  }
  const box=(x,y,z,w,h,d,color,parent)=>mesh(new T.BoxGeometry(w,h,d),x,y,z,color,parent);
  box(3.15,-1.09,-4.7,37.6,.6,10.32,dark);
  box(3.15,-.83,.34,37.6,.12,.17,edge);
  for (const x of [-15.84,22.14]) {
    box(x,-.34,-4.7,.58,2.14,10.32,0x985e43);
    box(x,.74,-4.7,.44,.03,10.22,0xc48a64);
  }
  box(3.15,-.08,-8.07,37.4,1.48,3.54,panel);
  box(3.15,.67,-9.76,37.4,.04,.055,edge);
  box(3.15,.54,-6.29,37.4,.045,.04,edge);
  box(-13.04,-.34,-2.97,5.02,1,6.63,panel);

  // Printed legends, dial scales and patch display on a single panel texture.
  const canvas=document.createElement('canvas');
  canvas.width=3740;
  canvas.height=340;
  const c=canvas.getContext('2d');
  c.textAlign='center';
  function label(x,y,text,size=32,color='#d2d7dc') {
    c.fillStyle=color;
    c.font='bold '+size+'px Lato, Arial, sans-serif';
    c.fillText(text,(x+15.55)*100,y);
  }
  label(-12.55,153,'LINGUS',83,'#f3ede1');
  label(-12.55,212,'A N A L O G   •   5 2',29);
  const groups=[[-7.45,'OSCILLATORS',[.7,-1,.1]],[-2.8,'FILTER',[.8,-1.5,.4]],
    [2.4,'ENVELOPE',[-2,-.4,1.6,-1.2]],[15.9,'OUTPUT',[-.7,.5,1.4]]];
  for (const [x,title,angles] of groups) {
    label(x,73,title);
    for (const [i,a] of angles.entries()) {
      const px=x+(i-(angles.length-1)/2)*1.3;
      c.strokeStyle='#9199a4';
      c.lineWidth=5;
      c.beginPath();
      c.arc((px+15.55)*100,204,53,.77*Math.PI,2.23*Math.PI);
      c.stroke();
      mesh(new T.CylinderGeometry(.41,.44,.44,32),px,.89,-7.7,dark);
      mesh(new T.CylinderGeometry(.37,.37,.04,32),px,1.13,-7.7,edge);
      box(px-.22*Math.sin(a),1.16,-7.7-.22*Math.cos(a),.068,.025,.29,ivory).rotation.y=a;
    }
  }
  c.fillStyle='#10171c';
  c.fillRect(2105,70,485,185);
  label(7.92,146,'01   SOLO LEAD',46,'#91efdf');
  label(7.92,211,'MONO    /    LEGATO',30,'#80c3bc');
  for (const [i,title] of ['BEND','VIB'].entries()) {
    const x=-13.1+i*1.52;
    label(x,296,title,39,i?'#91efdf':'#ffc586');
  }
  for (let i=0;i<6;i++) {
    const x=11.2+(i%3)*.84,z=-8.51+Math.floor(i/3)*.91;
    box(x,.75,z,.68,.18,.62,dark);
    box(x,.86,z,.56,.05,.5,i===0?cyan:edge);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const print=new T.Mesh(new T.PlaneGeometry(37.4,3.4),new T.MeshBasicMaterial({map,transparent:true}));
  print.rotation.x=-Math.PI/2;
  print.position.set(3.15,.695,-8.07);
  scene.add(print);

  const radius=1.65,cy=-.48,cz=-3.13;
  function wheel(x,color) {
    box(x,.18,cz,1.32,.08,3.78,edge);
    box(x,.23,cz,1.21,.05,3.66,dark);
    const led=box(x,.71,-6.44,1.08,.04,.095,color);
    const drum=new T.Group();
    drum.position.set(x,cy,cz);
    scene.add(drum);
    mesh(new T.CylinderGeometry(radius,radius,1,56),0,0,0,0x212732,drum).rotation.z=Math.PI/2;
    for (let i=-10;i<=10;i++) {
      const a=i*.16;
      box(0,radius*Math.cos(a),radius*Math.sin(a),1.02,i?.045:.11,i?.044:.16,i?edge:color,drum).rotation.x=a;
    }
    return (angle,amount)=>{
      led.scale.x=Math.max(.04,Math.abs(amount));
      drum.rotation.x=angle;
      // Track the centre of the fingertip pad above the raised grip.
      const r=radius+.36;
      return {x,y:cy+r*Math.cos(angle),z:cz+r*Math.sin(angle),idle:0,press:1};
    };
  }
  const pitch=wheel(-13.1,amber),mod=wheel(-11.58,cyan);
  return ({bend,vibrato})=>{
    const middle=pitch(-.6*bend,bend),index=mod(.28-.84*vibrato,vibrato);
    const travel=(middle.z+index.z-2*cz)*.35;
    const free=(x,y,z)=>({x,y,z:z+travel,idle:1,press:0});
    return {sign:-1,x:-13.03,z:-1.19+travel,lift:.39,tips:[
      free(-10.52,.68,-.46),index,middle,free(-14.18,.94,-2.76),free(-15.06,1.04,-2.21)
    ]};
  };
}
