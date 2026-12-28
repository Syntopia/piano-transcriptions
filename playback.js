import {ensemble,prepare} from './voices.js';
import {guitarEffects,guitarLead} from './lingus/guitar.js';
import {echo,lead} from './lingus/synth.js';

// Use the same onsets, note-offs and expression data as the score and MIDI.
export async function midiPlayer(score,duration,practice,fetchFile,local,changed) {
  const context=new AudioContext({sampleRate:48000});
  const {notes,impulse}=await prepare(context,score,fetchFile,local);
  for (const n of notes) {
    // Sustain the sound without delaying key release in the score and hand view.
    if (n.instrument==='piano' || n.instrument==='ep') {
      const pedal=score.pedal.find(([down,up])=>down<=n.off && n.off<up);
      if (pedal) n.off=pedal[1];
    }
  }
  // Share one room across the mix, solo parts and score previews.
  const room=context.createConvolver();
  room.normalize=false;
  room.buffer=impulse;
  const reverb=document.getElementById('reverb');
  const wet=context.createGain();
  wet.gain.value=Number(reverb.value)/100;
  room.connect(wet).connect(context.destination);
  reverb.oninput=()=>{
    document.getElementById('amount').textContent=reverb.value+'%';
    wet.gain.setTargetAtTime(Number(reverb.value)/100,context.currentTime,.015);
  };
  reverb.onchange=()=>console.info('Reverb',reverb.value+'%');

  const channelNames=new Set(notes.map(n=>n.channel));
  function track(events) {
    let offset=0, rate=1, origin, timer, bus, queued, loop, pianoBus, synthBus, guitarBus;
    const channels=new Map();
    let audible=channelNames;
    const sources=new Set();
    const longest=events.reduce((d,n)=>Math.max(d,n.off-n.on),0);

    function position(t) {
      if (loop && t>=loop.end) return loop.start+(t-loop.end)%(loop.end-loop.start);
      return Math.min(t,duration);
    }
    function clock() {
      return offset+(context.currentTime-origin)*rate*1000;
    }
    function register(source) {
      sources.add(source);
      source.onended=()=>sources.delete(source);
    }
    function strike(n,when,elapsed,length) {
      const gain=context.createGain();
      if (n.instrument==='synth') {
        gain.connect(synthBus);
        lead(context,n,when,elapsed,length,rate,gain,register);
        return;
      }
      const source=context.createBufferSource();
      source.buffer=n.buffer;
      source.playbackRate.value=n.pitch;
      if (n.instrument==='bass' && score.bassVoice==='fretless' && n.k>=44) {
        // The sample's second harmonic otherwise masks the fundamental in the melody.
        const tone=context.createBiquadFilter();
        tone.frequency.value=1.24*440*2**((n.k-69)/12);
        tone.Q.value=3.8;
        source.connect(tone).connect(gain);
      } else source.connect(gain);
      const slide=n.instrument==='bass' ? score.bassSlides?.[n.on] : n.bend;
      if (slide) {
        // Pitch in cents at 10 ms intervals in the recording.
        const tail=slide.slice(Math.min(Math.floor(elapsed/10),slide.length-1));
        if (tail.length===1) source.detune.value=tail[0];
        else source.detune.setValueCurveAtTime(tail,when,(tail.length-1)*.01/rate);
      }
      gain.connect(n.instrument==='guitar' && n.bend ? guitarBus : channels.get(n.channel));
      register(source);
      if (n.instrument==='drums' || n.instrument==='percussion') {
        if (n.variant==='headSwell') {
          // A looped cymbal wash follows the bar length at any practice speed.
          source.loop=true;
          const progress=elapsed/(n.off-n.on);
          gain.gain.setValueAtTime(n.level*(.1+.9*progress),when);
          gain.gain.linearRampToValueAtTime(n.level,when+length);
          gain.gain.linearRampToValueAtTime(0,when+length+.012);
          source.start(when);
          source.stop(when+length+.012);
          return;
        }
        gain.gain.value=n.level;
        source.start(when,elapsed/(1000*rate));
        // A marked open hat closes at its MIDI note-off, even at half speed.
        if (score.synth && n.k===46 && n.variant) {
          gain.gain.setTargetAtTime(0,when+length,.003);
          source.stop(when+length+.018);
        }
        return;
      }
      gain.gain.setValueAtTime(0,when);
      gain.gain.linearRampToValueAtTime(n.level,when+(n.instrument==='ep' ? .013 : .0015));
      gain.gain.setTargetAtTime(0,when+length,n.release);
      const position=elapsed*n.pitch/(1000*rate);
      if (n.offset!==undefined) {
        // Stop before the next pick in the same buffer, even during previews.
        source.start(when,n.offset+position);
        source.stop(when+Math.min(length+6*n.release,Math.max(0,.15-position)));
      } else {
        source.start(when,position);
        source.stop(when+length+6*n.release);
      }
    }
    // Schedule on the audio clock, independent of the 3D animation frame rate.
    function schedule() {
      const now=clock(), scale=1000*rate;
      if (!loop && now>=duration) {
        player.pause();
        return;
      }
      // Use whole score milliseconds so the downbeat belongs to the new loop.
      // Score changes and 3D redraws can block timers for several seconds.
      // Schedule ahead on the audio clock, including across loop boundaries.
      const limit=Math.ceil(now+4*scale);
      if (queued!==offset) queued=Math.max(queued,Math.floor(now));
      while (queued<limit) {
        const start=position(queued), end=loop ? loop.end : duration;
        if (start>=end) break;
        const until=Math.min(end,start+limit-queued);
        // A seek or loop can resume a held note, but earlier events have finished.
        let lo=0, hi=events.length;
        const earliest=start-(queued===offset || start===loop?.start ? longest : 0);
        while (lo<hi) {
          const mid=(lo+hi)>>1;
          if (events[mid].on<earliest) lo=mid+1;
          else hi=mid;
        }
        for (let i=lo; i<events.length; i++) {
          const n=events[i];
          if (n.on>=until) break;
          // Resume held notes on each repeat, including anticipated bass notes.
          if (n.off<=start || (n.on<start && queued!==offset && start!==loop?.start)) continue;
          const on=Math.max(n.on,start);
          strike(n,origin+(queued-offset+on-start)/scale,on-n.on,
            (Math.min(n.off,end)-on)/scale);
        }
        queued+=until-start;
      }
    }
    function stop() {
      clearInterval(timer);
      timer=null;
      const now=context.currentTime;
      bus.gain.setValueAtTime(bus.gain.value,now);
      bus.gain.linearRampToValueAtTime(0,now+.008);
      for (const source of sources) source.stop(now+.008);
      sources.clear();
    }
    function connect() {
      bus=context.createGain();
      if (score.synth) bus.gain.value=.78;
      bus.connect(context.destination);
      bus.connect(room);
      pianoBus=bus;
      if (score.pianoVoice==='bright') {
        const presence=context.createBiquadFilter();
        presence.type='highshelf';
        presence.frequency.value=2100;
        presence.gain.value=6;
        presence.connect(bus);
        pianoBus=context.createBiquadFilter();
        pianoBus.type='lowshelf';
        pianoBus.frequency.value=210;
        pianoBus.gain.value=-2.5;
        pianoBus.connect(presence);
      }
      for (const name of channelNames) {
        const gain=context.createGain();
        gain.gain.value=Number(audible.has(name));
        channels.set(name,gain);
        if (name==='guitar') {
          guitarEffects(context,gain,bus,register);
        } else if (ensemble[name]) {
          const pan=context.createStereoPanner();
          pan.pan.value=ensemble[name].pan;
          gain.connect(pan).connect(bus);
        } else gain.connect(name==='right' || name==='left' ? pianoBus : bus);
      }
      if (score.synth) {
        // Route each delay through its own mute and solo controls.
        guitarBus=guitarLead(context,channels.get('guitar'));
        const synth=channels.get('synth');
        synthBus=context.createGain();
        synthBus.connect(synth);
        synthBus.connect(echo(context,synth));
      }
    }
    function start() {
      loop=practice.loop;
      connect();
      origin=context.currentTime;
      queued=offset;
      timer=setInterval(schedule,50);
      schedule();
    }
    const player={
      duration:duration/1000,
      preview(t,fail) {
        // Use the same voices and pedal releases, without starting the transport.
        context.resume().catch(fail);
        connect();
        const sounding=events.filter(n=>n.on<=t && t<n.off && audible.has(n.channel));
        const when=context.currentTime;
        for (const n of sounding) strike(n,when,0,.4);
        console.info('Score preview',t,sounding.map(n=>n.k));
        return {sounding,stop};
      },
      setAudible(parts){
        audible=parts;
        for (const [name,channel] of channels) {
          channel.gain.setTargetAtTime(Number(parts.has(name)),context.currentTime,.004);
        }
      },
      get paused(){return !timer;},
      get ended(){return this.paused && offset>=duration;},
      get currentTime(){return (timer ? position(clock()) : offset)/1000;},
      set currentTime(t){
        offset=Math.round(t*1000);
        if (timer) { stop(); start(); }
      },
      get playbackRate(){return rate;},
      set playbackRate(value){
        const t=this.currentTime;
        rate=value;
        this.currentTime=t;
      },
      async play(){
        await context.resume();
        if (timer) return;
        start();
        changed(player);
      },
      pause(){
        if (!timer) return;
        offset=Math.round(this.currentTime*1000);
        stop();
        changed(player);
      }
    };
    return player;
  }
  console.info('Live MIDI ready',notes.length,'notes',...channelNames);
  return track(notes);
}
