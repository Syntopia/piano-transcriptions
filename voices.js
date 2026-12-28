import {pianoVoice,preparePiano} from './kapustin/piano.js';
import {guitarVoice} from './lingus/guitar.js';

export const ensemble={
  ep:{pan:.27,level:.86,release:.178},
  trumpet:{pan:.24,level:1.05,release:.035},
  sax:{pan:-.27,level:1.13,release:.041}
};
function voice(note,score,local) {
  const {instrument,k,velocity,variant}=note;
  if (instrument==='guitar') return guitarVoice(note,local);
  const lingus=!!score.synth;
  if (instrument==='piano') return pianoVoice(k,velocity);
  if (instrument==='synth') return {};
  if (ensemble[instrument]) {
    const root=4*Math.round(k/4);
    const clip='/lingus/samples/'+instrument+(variant?'Muted':'')+root;
    return {clip,pitch:2**((k-root)/12),level:ensemble[instrument].level*(velocity/95)**1.5,
      release:ensemble[instrument].release};
  }
  if (instrument==='bass') {
    const root=lingus ? [28,29,33,36].reduce((a,b)=>Math.abs(k-a)<=Math.abs(k-b)?a:b)
                      : Math.min(60,4*Math.round(k/4));
    const fretless=score.bassVoice==='fretless';
    const bass=lingus ? (local ? 'pluck' : 'finger') : fretless ? 'fretless' : 'bass';
    const clip='/instruments/'+bass+root;
    return {clip,pitch:2**((k-root)/12),level:(velocity/98)**1.65,release:fretless ? .073 : .046};
  }
  if (!local) {
    const tight=score.drumKit==='trio' && [36,38,41,47,50].includes(k);
    const clip='/instruments/'+(tight ? 'tight' : 'drum')+k;
    return {clip,pitch:1,level:.65*(velocity/98)**1.5};
  }
  if (lingus && instrument==='drums' && typeof variant==='string') {
    // The head uses individual kit samples cut from the stereo recording.
    return {clip:'/lingus/samples/'+variant,pitch:1,level:(velocity/100)**1.55};
  }
  if (lingus && k===36 && variant) return {clip:'/lingus/samples/breakKick',pitch:1,level:(velocity/98)**1.3};
  if (lingus && k===41 && variant) return {clip:'/lingus/samples/floorTom',pitch:1,level:(velocity/98)**1.5};
  if (lingus && k===38) return {clip:'/lingus/samples/snare',pitch:1,level:.75*(velocity/100)**1.65};
  if (score.drumKit==='trio' && [36,38,41,47,50].includes(k)) {
    return {clip:'/instruments/trio'+k,pitch:1,level:(k===38 ? .68 : k===36 ? .62 : .83)*(velocity/98)**1.45};
  }
  const live=lingus && [36,41,47,50,56].includes(k);
  const clip='/instruments/'+(live ? 'live' : 'drum')+k;
  const level=(velocity/98)**1.65*(live ? 1 : lingus ? .46 : k===36 ? .66 : .85);
  return {clip,pitch:1,level};
}

// A decaying noise impulse gives the public player reverb without a room recording.
function roomImpulse(context) {
  const audio=context.createBuffer(1,Math.round(1.8*context.sampleRate),context.sampleRate);
  const channel=audio.getChannelData(0);
  for (let i=0;i<channel.length;i++) channel[i]=.022*(2*Math.random()-1)*Math.exp(-4*i/context.sampleRate);
  return audio;
}

export async function prepare(context,score,fetchFile,local) {
  const notes=score.events.map(n=>({...n,...voice(n,score,local)})).sort((a,b)=>a.on-b.on);
  const clips=new Map();
  const names=new Set(notes.map(n=>n.clip).filter(Boolean));
  if (local) names.add('/kapustin/samples/room');
  console.info('Loading instrument samples',names.size);
  await Promise.all([...names].map(async name=>{
    const file=await fetchFile(new URL('.'+name+'.flac',import.meta.url));
    clips.set(name,await context.decodeAudioData(await file.arrayBuffer()));
  }));
  for (const n of notes) {
    if (n.clip) n.buffer=clips.get(n.clip);
  }
  preparePiano(notes.filter(n=>n.instrument==='piano'));
  return {notes,impulse:local ? clips.get('/kapustin/samples/room') : roomImpulse(context)};
}
