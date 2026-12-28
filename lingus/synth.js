// Recreate the lead's measured harmonic balance and stereo echoes.
export function echo(context,output) {
  const impulse=context.createBuffer(2,24961,48000);
  for (const [channel,taps] of [[0,[24,207,414]],[1,[34,311,520]]]) {
    const samples=impulse.getChannelData(channel);
    taps.forEach((ms,i)=>samples[ms*48]=[.12,.135,.05][i]);
  }
  const delay=context.createConvolver();
  delay.normalize=false;
  delay.buffer=impulse;
  delay.connect(output);
  return delay;
}

export function lead(context,n,when,elapsed,length,rate,gain,register) {
  const amps=n.velocity.map(v=>v/1000);
  const scale=Math.min(1.58,Math.max(.73,.096/Math.hypot(...amps)))**.62;
  const partials=amps.map((v,i)=>Math.max(i===0 ? .022 : 0,v*scale));
  gain.gain.setValueAtTime(0,when);
  gain.gain.linearRampToValueAtTime(1.25,when+.005);
  gain.gain.setTargetAtTime(1.25*.85,when+.005,.11);
  gain.gain.setTargetAtTime(0,when+length,.011);
  for (const [cents,level] of [[0,.86],[5,.10],[-7,.085]]) {
    const real=[0], imag=[0];
    const phase=Math.sin(n.on+cents);
    partials.forEach((amp,i)=>{
      const angle=(i+1)*phase+(i+1)**2*.37;
      real.push(level*amp*Math.sin(angle));
      imag.push(level*amp*Math.cos(angle));
    });
    const osc=context.createOscillator();
    osc.setPeriodicWave(context.createPeriodicWave(real,imag,{disableNormalization:true}));
    osc.frequency.value=440*2**((n.k-69+cents/100)/12);
    // Bend samples are 10 score milliseconds apart, including vibrato.
    const first=Math.floor(elapsed/10);
    if (n.bend.length) {
      osc.detune.setValueAtTime(n.bend[Math.min(first,n.bend.length-1)],when);
      for (let i=first+1;i<n.bend.length;i++) {
        osc.detune.linearRampToValueAtTime(n.bend[i],when+(i*10-elapsed)/(1000*rate));
      }
    }
    osc.connect(gain);
    register(osc);
    osc.start(when);
    osc.stop(when+length+.066);
  }
}
