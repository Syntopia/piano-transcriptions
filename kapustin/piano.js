const roots = [24,36,48,57,60,72,81,84,96];

export function pianoVoice(k,velocity) {
  const root=roots.reduce((a,b)=>Math.abs(k-a)<=Math.abs(k-b) ? a : b);
  // C7 has two recorded layers (8 and 12). Gain still follows the played velocity.
  const layer=velocity>=93 ? 12 : root===96 || (velocity>66 && root!==57 && root!==81) ? 8 : 4;
  const clip='/kapustin/samples/'+(root%12 ? 'A' : 'C')+(Math.floor(root/12)-1)+'v'+layer;
  const pitch=2**((k-root)/12);
  const level=.042*(velocity/80)**2.4*(k<50 ? .95 : k>80 ? .82 : 1);
  const release=k<53 ? .050 : k<80 ? .042 : .073;
  return {clip,pitch,level,release};
}

// Match the level of the first 290 ms of each pitched attack.
export function preparePiano(notes) {
  const levels=new Map();
  for (const n of notes) {
    const key=n.clip+':'+n.pitch;
    if (!levels.has(key)) {
      const frames=Math.floor(14000*n.pitch);
      let energy=0;
      for (let c=0;c<2;c++) {
        const channel=n.buffer.getChannelData(c);
        for (let i=0;i<frames;i++) energy+=channel[i]**2;
      }
      levels.set(key,Math.sqrt(energy/(2*frames)));
    }
    n.level/=levels.get(key);
  }
}
