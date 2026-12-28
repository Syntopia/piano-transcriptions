import {plan} from './fingering.js';

const panel=document.getElementById('piano-view');
const keys=document.getElementById('keys');
const buttons=[...document.querySelectorAll('#dimension button')];
const synth=panel.dataset.instrument==='synth';
let draw,parts,time=0,muted=[false,false],expression,selection;

export function setNotes(notes) {
  parts=(synth && !notes.some(n=>n.part===1) ? [0] : [0,1]).map(side=>plan(notes.filter(n=>n.part===side),side?-1:1));
  console.info('Planned',synth?'synth':'piano','fingering for',notes.length,'notes');
}

export function renderPiano(t,silent,wheels,preview) {
  time=t;
  muted=silent;
  expression=wheels;
  selection=preview;
  redraw();
}

function redraw() {
  if (!panel.hidden && parts && draw) draw(parts,time,muted,expression,selection);
}

async function select(mode) {
  const spatial=mode==='3D';
  buttons.forEach(b=>b.setAttribute('aria-pressed',b.textContent===mode));
  keys.hidden=spatial;
  panel.hidden=!spatial;
  if (synth) document.getElementById('fingering').hidden=!spatial;
  console.info('Keyboard view',mode);
  if (!spatial) return;
  try {
    if (!draw) {
      panel.textContent='Loading 3D keyboard…';
      const {createScene}=await import('./scene.js?v=hands');
      panel.textContent='';
      draw=createScene(panel,synth);
    }
    redraw();
  } catch(error) {
    console.error('3D keyboard failed',error);
    panel.textContent='3D keyboard unavailable. '+error.message+' Select 2D to see the flat keyboard.';
  }
}
buttons.forEach(b=>b.onclick=()=>select(b.textContent));
new ResizeObserver(redraw).observe(panel);
select('3D');
