import {band,mixer} from './mixer.js';
import {midiPlayer} from '../playback.js';
import {setNotes,renderPiano} from '../piano/view.js?v=hands';
import {practice} from '../practice.js';
import {staffControls} from '../staves.js';
import {drawPedal} from '../score-pedal.js';
const $ = id => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-source]')];
const names = 'C C♯ D E♭ E F F♯ G G♯ A B♭ B'.split(' ');
const kit = {36:'Kick',37:'Stick',38:'Snare',41:'Low tom',42:'Hat',46:'Open hat',47:'Mid tom',49:'Crash',50:'High tom',51:'Ride',56:'Cowbell'};
const synth = $('piano-view').dataset.instrument==='synth';
const soloPiano = $('piano-view').dataset.instrument==='solo';
const parts = synth ? band : soloPiano ? ['right','left'] : ['right','left','bass','drums'];
const duration = Number($('progress').max);
const root=new URL('../',import.meta.url).pathname;
const directory=new URL('.',location.href).pathname===root ? './solar/' : './';
const firstBar = 1;
const bassBend = $('bassBend');
const allParts=new Set(parts);
let audible=allParts;
let featured;
const wheelHint=$('fingering')?.textContent;
const melodyNames={synth:'Synth',guitar:'Guitar',ep:'E. piano',trumpet:'Trumpet',sax:'Sax'};
const phrases=[
  [0,'guitar'],[13070,'trumpet'],[62240,'guitar'],[82200,'trumpet'],
  [150160,'guitar'],[186760,'sax'],[196000,'trumpet'],
  [203280,'sax'],[215050,'trumpet'],[221600,'sax'],[227560,'trumpet'],
  [228650,'sax'],[230450,'trumpet'],[232060,'sax'],[234550,'trumpet'],
  [235000,'sax'],[236430,'trumpet'],[259000,'ep'],[299500,'synth'],
  [494350,'trumpet'],[508690,'synth'],[580900,'trumpet']
];

function followPart(t,heard) {
  const [,part]=phrases.findLast(([start])=>start<=t);
  const next=heard.has(part) ? part : Object.keys(melodyNames).find(h=>heard.has(h));
  if (next!==featured) {
    featured=next;
    $('featured').textContent=melodyNames[next] || 'Keys';
    $('fingering').textContent=next==='ep' ? 'Electric piano · Estimated left and right hand voicings' : wheelHint;
    if (next) {
      const line=score.events.filter(n=>n.instrument===next);
      // Play a strummed chord with one hand pose while keeping each pick attack in the audio.
      setNotes(line.map(n=>({...n,part:n.hand || 0,on:next==='guitar' && n.variant ? 20*Math.floor(n.on/20)+10 : n.on})));
    }
  }
}
const keys = new Map();
let midi, original;
let audio, score, measures, frame, preview, current = -1;
const scoreView=practice(seek,sheetTime);
const controls = document.querySelectorAll('.panel button, .panel input, .panel select');
controls.forEach(control => control.disabled = true);
for (const option of $('song').options) option.value=root+option.value.slice(1);
const album=document.createElement('optgroup');
album.label='Bill Evans · You Must Believe In Spring';
const titles=[
  'B Minor Waltz','You Must Believe In Spring',"Gary’s Theme",'We Will Meet Again',
  'The Peacocks','Sometime Ago','Theme From M*A*S*H','Without A Song',
  'Freddie Freeloader','All Of You'
];
titles.forEach((title,i)=>{
  const path=root+'evans/'+String(i+1).padStart(2,'0')+'/';
  album.append(new Option(title,path,false,new URL('.',location.href).pathname===path));
});
$('song').append(album);
$('song').onchange = e => location.assign(e.target.value);
window.addEventListener('pageshow', () => $('song').value = location.pathname.replace(/index\.html$/, ''));

function timeLabel(ms) {
  const sec=Math.floor(Math.max(0,ms-score.grid[0])/1000);
  return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
}

function setTimeline() {
  const length=Math.round(audio.duration*1000);
  scoreView.setLength(length);
  $('total').textContent=timeLabel(length);
}

function keyboard() {
  let white = 0;
  const [low,high,whites] = synth ? [24,96,43] : [21,108,52];
  for (let k=low; k<=high; k++) {
    const key = document.createElement('div');
    const black = names[k%12].length > 1;
    key.className = black ? 'key black' : 'key';
    key.style.left = (white - (black ? .31 : 0)) * 100/whites + '%';
    key.style.width = (black ? .62 : 1) * 100/whites + '%';
    if (!black) white++;
    key.dataset.label = k%12 ? '' : 'C' + (k/12-1);
    key.textContent = key.dataset.label;
    $('keys').append(key);
    keys.set(k,key);
  }
}

function showBar(i) {
  const [a,b] = score.bars[i];
  measures[current]?.classList.remove('current');
  measures[i].classList.add('current');
  scoreView.show(i);
  $('position').textContent = i+firstBar ? 'Bar '+(i+firstBar) : 'Pickup';
  const bpm = score.tempo[i];
  if (soloPiano || synth) $('meter').textContent = (b-a)/8 + '/4';
  $('tempo').textContent = '≈ '+Math.round(bpm)+' bpm';
  current = i;
}

// Skip the initial scoops and flat attacks on held notes in the A/B solo.
const vibratoStart=new Map([[29,14],[42,9],[129,8],[232,22]]);
function centsAt(bend,u) {
  const i=Math.floor(u), fraction=u-i;
  return bend[i]*(1-fraction)+bend[Math.ceil(u)]*fraction;
}

function expressionAt(t) {
  const note=score.curves.findLast(n=>n.instrument===featured && n.on<=t && t<n.off+85);
  if (!note) return {bend:0,vibrato:0,cents:0};
  const {on,off,bend,soloStep}=note;
  const u=Math.min((t-on)/10,bend.length-1), i=Math.floor(u);
  const pitch=centsAt(bend,u);
  // Ease the physical wheels home on release. The readout tracks the
  // sounding pitch, including the instantaneous swing of the vibrato.
  const release=Math.min(1,(off+85-t)/85);
  const cents=t<off ? Math.round(pitch) : 0;
  const start=vibratoStart.get(soloStep) ?? 0;
  // The early glides move the pitch wheel only. Reserve modulation for oscillation.
  if (soloStep===388 || u<start || (soloStep==null && !note.vibrato)) return {cents,bend:pitch/200*release,vibrato:0};

  // Estimate the wheel positions from the centre and half-range of one
  // local cycle. Short upward trills can have a positive centre pitch.
  const cycle=bend.slice(Math.max(start,i-8),i+9);
  const low=Math.min(...cycle),high=Math.max(...cycle);
  const attack=Math.min(1,(u-start)/Math.min(7,bend.length/3));
  const centre=pitch+(Math.round((high+low)/2)-pitch)*attack;
  const depth=Math.min(1,(high-low)/240)*attack;
  return {cents,bend:centre/200*release,vibrato:depth*release};
}

let active = '', highlighted = [];
function showExpression({cents,vibrato}) {
  const pitch=(cents>0?'+':'')+(cents/100).toFixed(2)+' st';
  if ($('bend').textContent!==pitch) {
    $('bend').textContent=pitch;
    $('bend').parentElement.style.setProperty('--wheel',(50+cents/4)+'%');
  }
  $('vibrato').style.setProperty('--depth',100*vibrato+'%');
  $('vibrato').classList.toggle('playing',vibrato>0);
}

let currentChord, pedalIndex, pedalPaths;
function showChord(t) {
  const chord=score.chords.findLast(c=>c.time<=t);
  if (currentChord===chord) return;
  currentChord?.label.classList.remove('sounding');
  chord.label.classList.add('sounding');
  $('chord').textContent=chord.label.textContent;
  currentChord=chord;
}

function display(t,selection) {
  const i = score.bars.findLastIndex(([a]) => a===0 || score.grid[a]<=t);
  if (i!==current) showBar(i);
  if (t>=score.grid.at(-1) && audio===original && duration-score.grid.at(-1)>5000) {
    $('position').textContent='Audience';
  } else if ($('position').textContent==='Audience') showBar(i);
  $('time').textContent=timeLabel(t);
  $('progress').value = t;
  const index=score.pedal.findIndex(([start,end])=>start<=t && t<end);
  if (index!==pedalIndex) {
    pedalPaths[pedalIndex]?.forEach(path=>path.classList.remove('down'));
    pedalPaths[index]?.forEach(path=>path.classList.add('down'));
    pedalIndex=index;
    const down=index>=0;
    $('pedal').classList.toggle('down',down);
    $('pedal').textContent=down?'Down':'Up';
  }
  const heard=audio===original && !selection ? allParts : audible;
  const sounding = selection ?? score.events.filter(e=>e.on<=t && t<e.off && heard.has(e.channel));
  if (bassBend) {
    const note=sounding.find(n=>n.instrument==='bass');
    const curve=note && score.bassSlides[note.on];
    const cents=curve && Math.round(centsAt(curve,Math.max(0,Math.min((t-note.on)/10,curve.length-1))));
    const label=cents ? (cents>0 ? '+' : '')+cents+'¢' : '';
    if (bassBend.textContent!==label) bassBend.textContent=label;
  }
  if (synth) {
    followPart(t,heard);
    const expression=expressionAt(t);
    showExpression(expression);
    renderPiano(t,[!featured,!featured],expression,selection);
  } else {
    showChord(t);
    renderPiano(t,[!heard.has('right'),!heard.has('left')],undefined,selection);
  }
  const id = sounding.map(e=>e.id).join(',');
  if (id===active) return;
  active = id;
  highlighted.forEach(el=>el.classList.remove('active'));
  highlighted=sounding.flatMap(e=>e.groups);
  highlighted.forEach(el=>el.classList.add('active'));
  for (const key of keys.values()) {
    if (!key.classList.contains('left') && !key.classList.contains('right')) continue;
    key.classList.remove('left','right');
    key.textContent = key.dataset.label;
  }
  if (synth) $('leadNote').textContent = '';
  if (!soloPiano) {
    $('bassNote').textContent = '';
    $('hit').textContent = sounding.filter(e=>e.instrument==='drums' || e.instrument==='percussion').map(e=>e.variant==='headSwell' ? 'Cymbal swell' : kit[e.k]).join(' + ');
  }
  for (const {part,k,instrument,hand} of sounding) {
    if (instrument==='drums' || instrument==='percussion') continue;
    if (instrument==='bass' || instrument===featured) {
      $(instrument==='bass' ? 'bassNote' : 'leadNote').textContent = names[k%12]+(Math.floor(k/12)-1);
    }
    if (!synth && part>1) continue;
    const key = keys.get(k);
    key.classList.add((synth ? instrument==='bass' || hand : part) ? 'left' : 'right');
    key.textContent = names[k%12];
  }
}

function tick() {
  const loop=scoreView.loop;
  if (loop && (audio.ended || (!audio.paused && audio.currentTime*1000>=loop.end))) {
    seek(loop.start);
    if (audio.paused) play();
  } else display(Math.min(duration,audio.currentTime*1000));
  if (!audio.paused) frame=requestAnimationFrame(tick);
}
function transport() {
  cancelAnimationFrame(frame);
  $('play').setAttribute('aria-label',audio.paused?'Play':'Pause');
  $('symbol').setAttribute('d',audio.paused?'M6 3.5v17L21 12z':'M5 4h5v16H5zM14 4h5v16h-5z');
  const label = audio.paused ? 'Paused' : 'Playing · '+audio.playbackRate+'×';
  $('status').textContent = audio.ended ? 'End of piece' : label;
  console.info($('status').textContent,audio.currentTime);
  tick();
}
function fail(error) {
  console.error(error);
  $('status').textContent = error.message;
}
function play() {
  preview?.stop();
  preview=null;
  if (audio.ended) seek(scoreView.loop?.start ?? 0);
  audio.play().catch(error=>{ if (error.name!=='AbortError') fail(error); });
}
function sheetTime(i,e) {
  const [first,end]=score.bars[i];
  if (!audio.paused) return score.grid[first];
  // Use rendered positions, since rests, accidentals and zoom change spacing.
  const x=e.clientX, measure=measures[i];
  const bounds=measure.querySelector('.bg').getBoundingClientRect();
  const hit=document.elementFromPoint(x,e.clientY)?.closest('[data-note]');
  let left=bounds.left, right=bounds.right, a=first, b=end, nearest;
  for (const glyph of measure.querySelectorAll('[data-note]')) {
    const box=glyph.getBoundingClientRect();
    if (!box.width) continue;
    const center=box.left+box.width/2, step=Number(glyph.dataset.note.split('-')[1]);
    const distance=hit===glyph ? -1 : Math.abs(center-x);
    if (distance<=box.width*.8 && (!nearest || distance<nearest.distance)) {
      nearest={id:glyph.dataset.note,step,distance};
    }
    if (center<x && center>left) { left=center; a=Math.max(first,step); }
    if (center>x && center<right) { right=center; b=Math.max(first,step); }
  }
  if (nearest) {
    // Let slightly staggered attacks in a written chord sound together.
    const notes=score.events.filter(n=>n.step===nearest.step);
    const clicked=notes.find(n=>n.id===nearest.id);
    const simultaneous=notes.filter(n=>n.on<clicked.off && n.on<=clicked.on+50);
    return Math.max(score.grid[first],...simultaneous.map(n=>n.on));
  }
  const fraction=Math.max(0,Math.min(1,(x-left)/(right-left)));
  return Math.min(score.grid[end]-1,Math.round(score.grid[a]+fraction*(score.grid[b]-score.grid[a])));
}
function seek(t,audition=false) {
  preview?.stop();
  preview=null;
  t=Math.max(score.grid[0],Math.min(t,audio.duration*1000));
  audio.currentTime = t/1000;
  if (audition && audio.paused) {
    preview=midi.preview(t,fail);
  }
  display(t,preview?.sounding);
}
function choose(source) {
  const next=source==='original' ? original : midi;
  buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.source===source));
  if (next===audio) {
    preview?.stop();
    preview=null;
    display(audio.currentTime*1000);
    return;
  }
  const time=audio.ended ? 0 : audio.currentTime, resume=!audio.paused;
  audio.pause();
  audio=next;
  setTimeline();
  $('reverb').disabled=audio===original;
  $('amount').textContent=$('reverb').disabled ? 'Off' : $('reverb').value+'%';
  audio.playbackRate=Number($('speed').value);
  seek(time*1000);
  console.info('Listening to',source,audio.currentTime);
  if (resume && !audio.ended) play();
  else transport();
}
async function fetchFile(path) {
  const response=await fetch(path);
  if (!response.ok) throw new Error('Could not load '+path+' ('+response.status+')');
  return response;
}
async function recording(path) {
  // A local blob lets the browser seek precisely without HTTP range support.
  const blob=await (await fetchFile(path)).blob();
  const track=new Audio(URL.createObjectURL(blob));
  await new Promise((resolve,reject)=>{
    track.onloadedmetadata=resolve;
    track.onerror=()=>reject(new Error('Cannot decode '+path));
  });
  track.onplay=track.onpause=track.onended=()=>{ if (track===audio) transport(); };
  return track;
}
async function start() {
  console.info('Loading score',location.pathname);
  score=await (await fetchFile(directory+'notes.json')).json();
  if (bassBend) console.info('Loaded bass pitch curves',Object.keys(score.bassSlides).length);
  $('sheet').innerHTML=await (await fetchFile(directory+'systems.html')).text();
  const systems=[...document.querySelectorAll('.system')];
  pedalPaths=drawPedal(systems,score);
  const settings=staffControls(parts);
  settings.insertAdjacentHTML('beforeend',`
    <div class="pedal" title="Sustain pedal estimated from notes that keep ringing after key release">
      <span>${synth?'EP pedal':'Pedal'} <small>(est.)</small></span><b id="pedal"></b>
    </div>`);
  console.info('Loaded estimated sustain intervals',score.pedal.length);
  measures=[...document.querySelectorAll('.measure')];
  const rows=score.bars.map(([a,b,row])=>({time:score.grid[a],row}));
  const musicEnd=score.grid.at(-1);
  scoreView.configure(rows,systems,measures,musicEnd,firstBar,score.form);
  // Index the complete score once. Querying the entire SVG for each note
  // would scale quadratically for the long live recordings.
  const groups=new Map();
  for (const glyph of $('sheet').querySelectorAll('[data-note]')) {
    const id=glyph.dataset.note;
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(glyph);
  }
  score.events=parts.flatMap((name,part)=>
    score[name].map(([step,length,k,on,off,velocity,expression,detail])=>{
      const id=part+'-'+step+'-'+k;
      const instrument=name==='right' || name==='left' ? 'piano' : name;
      if (!groups.has(id)) throw new Error('Missing staff note '+id);
      const voice=name==='synth' ? {bend:expression,soloStep:detail}
        : name==='ep' ? {variant:expression,hand:detail}
        : {variant:expression,bend:detail};
      return {id,step,part,channel:name,instrument,k,on,off,velocity,...voice,groups:groups.get(id)};
    }));
  if (synth) {
    score.curves=score.events.filter(n=>n.bend?.length);
    // Match the physical ±2-semitone stops in the MIDI export.
    for (const note of score.curves) note.bend=note.bend.map(c=>Math.max(-200,Math.min(200,c)));
    for (const note of score.curves) {
      const turns=note.bend.filter((v,i,b)=>i>3 && i<b.length-4 &&
        (v-b[i-4])*(v-b[i+4])>80);
      note.vibrato=turns.length>=4 && note.bend.length>=30 && Math.max(...turns)-Math.min(...turns)>22;
    }
    console.info('Loaded',score.curves.length,'guitar, horn and synth pitch curves');
  } else {
    const chordLabels=new Map([...$('sheet').querySelectorAll('[data-chord]')].map(el=>[+el.dataset.chord,el]));
    score.chords=score.chords.map(([step])=>({
      time:step===0?0:score.grid[step], label:chordLabels.get(step)
    }));
    console.info('Loaded',score.chords.length,'chord symbols');
    setNotes(score.events.filter(e=>e.part<2));
  }
  keyboard();
  display(score.grid[0]);
  const comparison=document.querySelector('[data-recording]');
  $('status').textContent=comparison ? 'Loading instruments and original recording…' : 'Preparing MIDI playback…';
  [midi,original]=await Promise.all([
    midiPlayer(score,musicEnd,scoreView,fetchFile,!!comparison,track=>{
      if (track===audio) transport();
    }),
    comparison ? recording(comparison.dataset.recording) : null
  ]);
  audio=midi;
  seek(score.grid[0]);
  let midiSource='mix';
  const preset=mixer(settings,parts,score,timeLabel,scoreView.jump,(heard,source)=>{
    audible=heard;
    midi.setAudible(heard);
    midiSource=source;
    choose(source);
  });
  for (const button of buttons) {
    const source=button.dataset.source;
    // Keep a custom mix intact when comparing it with the original.
    button.onclick=()=>source==='original' || source===midiSource ? choose(source) : preset(source);
  }
  setTimeline();
  controls.forEach(control=>control.disabled=false);
  showBar(0);
  $('status').textContent='Ready · Click the score while paused to hear the notes';
  $('play').onclick=()=>audio.paused ? play() : audio.pause();
  $('speed').onchange=e=>{audio.playbackRate=Number(e.target.value);transport();};
  $('reset').onclick=()=>seek(scoreView.loop?.start ?? 0);
  document.onkeydown=e=>{
    if (e.code==='Space' && !e.repeat && !e.target.closest('button,input,select,summary,a')) {
      e.preventDefault();
      $('play').click();
    }
  };
}
start().catch(fail);
