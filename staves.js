const labels={right:'Right hand',left:'Left hand',bass:'Bass',drums:'Drums',synth:'Synth',
  guitar:'Guitar',ep:'Electric piano',trumpet:'Trumpet',sax:'Saxophone',trombone:'Trombone',percussion:'Percussion'};

export function staffControls(parts) {
  const panel=document.querySelector('.panel');
  const controls=document.createElement('aside');
  controls.className='settings';
  controls.innerHTML=`<fieldset><legend>Show on score</legend>${parts.map((part,i)=>
    `<label><input type="checkbox" value="${i}" checked> ${labels[part]}</label>`).join('')}</fieldset>`;
  panel.before(controls);
  const reverb=document.getElementById('reverb');
  if (reverb) controls.append(reverb.closest('label'));

  const checks=[...controls.querySelectorAll('input[type=checkbox]')];
  const sheet=document.getElementById('sheet');
  const systems=[...sheet.querySelectorAll('.system')].map(svg=>{
    const rows=[...svg.querySelectorAll('[data-top]')];
    const tops=rows.map(g=>Number(g.dataset.top));
    const height=svg.viewBox.baseVal.height;
    const staffHeight=4*Number(svg.dataset.spacing);
    const bgHeight=svg.querySelector('.bg').height.baseVal.value;
    const groups=rows.map((_,i)=>svg.querySelectorAll('[data-staff="'+i+'"]'));
    const pedal=svg.querySelector('.pedal-line');
    return enabled=>{
      // A paired keyboard staff shares one checkbox. Resting parts may be absent.
      const visible=rows.flatMap((row,i)=>enabled.includes(Number(row.dataset.owner ?? i)) ? [i] : []);
      // Move each visible staff into the next free slot, retaining the chord row.
      const last=Math.max(0,visible.length-1), removed=tops.at(-1)-tops[last];
      const rest=svg.querySelector('.silent');
      if (rest) rest.style.display=visible.length ? 'none' : '';
      svg.viewBox.baseVal.height=height-removed;
      if (pedal) {
        pedal.style.display=enabled.some(i=>['right','left','ep'].includes(parts[i])) ? '' : 'none';
        pedal.setAttribute('transform','translate(0 '+(-removed)+')');
      }
      groups.forEach((staff,i)=>{
        const slot=visible.indexOf(i);
        for (const g of staff) {
          g.style.display=slot<0 ? 'none' : '';
          if (slot>=0) g.setAttribute('transform','translate(0 '+(tops[slot]-tops[i])+')');
        }
      });
      const scale=(tops[last]+staffHeight-tops[0])/(tops.at(-1)+staffHeight-tops[0]);
      for (const line of svg.querySelectorAll('.barline')) {
        line.style.display=visible.length ? '' : 'none';
        line.setAttribute('transform',`translate(0 ${tops[0]*(1-scale)}) scale(1 ${scale})`);
      }
      for (const shared of svg.querySelectorAll('.brace,.between-staves')) {
        shared.style.display=visible.includes(0) && visible.includes(1) ? '' : 'none';
      }
      for (const bg of svg.querySelectorAll('.bg')) {
        bg.setAttribute('height',bgHeight-removed);
      }
    };
  });
  for (const check of checks) check.onchange=()=>{
    const visible=checks.filter(c=>c.checked).map(c=>Number(c.value));
    sheet.hidden=!visible.length;
    if (visible.length) systems.forEach(update=>update(visible));
    console.info('Visible staves',visible.map(i=>parts[i]));
  };
  return controls;
}
