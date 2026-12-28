// Both guitar banks use the same root pitches.
const roots=[40,45,48,53,57,59,62,64,67,69,71,74,76];

export function guitarVoice({k,velocity,variant,bend,step},local) {
  if (variant) {
    // All three strings of the chord use the same recorded pick stroke.
    const take=(Math.floor(step/2)+Math.floor(step/8)+Math.floor(step/40))%4;
    const clip=(local ? '/lingus/samples/chop' : '/instruments/muted')+k;
    return {clip,pitch:1,offset:local ? take*.25 : 0,
      level:(velocity/(k===52?62:89))**1.4,release:.012};
  }
  const root=roots.reduce((a,b)=>Math.abs(k-a)<=Math.abs(k-b)?a:b);
  return {clip:(local ? '/lingus/samples/pick' : '/instruments/jazz')+root,pitch:2**((k-root)/12),
    level:(bend?1.06:.68)*(velocity/95)**1.45,release:bend ? .012 : .05};
}

export function guitarLead(context,output) {
  const input=context.createGain();
  const dry=context.createStereoPanner();
  dry.pan.value=-.56;
  input.connect(dry).connect(output);

  // The opposite channel repeats the picked note about 230 ms later.
  const delay=context.createDelay();
  delay.delayTime.value=.22984;
  const tone=context.createBiquadFilter();
  tone.frequency.value=3500;
  const level=context.createGain();
  level.gain.value=.21;
  const pan=context.createStereoPanner();
  pan.pan.value=.64;
  input.connect(delay).connect(tone).connect(level).connect(pan).connect(output);
  return input;
}

export function guitarEffects(context,input,output,register) {
  // Soft clipping before the flanger keeps the pick attacks distinct.
  const amp=context.createWaveShaper();
  amp.curve=Float32Array.from({length:4097},(_,i)=>.165*Math.tanh(8*(i/2048-1)));
  amp.oversample='2x';
  const dry=context.createGain();
  dry.gain.value=.91;
  input.connect(amp).connect(dry).connect(output);

  const delay=context.createDelay(.01);
  delay.delayTime.value=.0025;
  const sweep=context.createOscillator();
  sweep.frequency.value=.21;
  const depth=context.createGain();
  depth.gain.value=.0018;
  sweep.connect(depth).connect(delay.delayTime);
  const wet=context.createGain();
  wet.gain.value=.3;
  amp.connect(delay).connect(wet).connect(output);
  register(sweep);
  sweep.start();
}
