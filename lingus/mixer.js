export const band=['synth','guitar','ep','trumpet','sax','bass','drums','percussion'];

export function mixer(panel,parts,score,timeLabel,jump,change) {
  const muted=new Set(), solo=new Set();
  const field=panel.querySelector('fieldset');
  field.querySelector('legend').innerHTML='Mixer <button class="clear">Reset mix</button>';
  const rows=[...field.querySelectorAll('label')].map((label,i)=>{
    const part=parts[i], name=label.textContent.trim();
    const row=document.createElement('div');
    row.className='channel';
    label.replaceWith(row);
    label.title='Show '+name+' on score';
    row.append(label);
    const first=score[part][0][3];
    const cue='Jump to first '+name+' note';
    row.insertAdjacentHTML('beforeend',`
      <button class="cue" title="${cue}" aria-label="${cue}">${timeLabel(first)}</button>
      <button title="Mute ${name}" aria-label="Mute ${name}" aria-pressed="false">M</button>
      <button title="Solo ${name}" aria-label="Solo ${name}" aria-pressed="false">S</button>`);
    const [seek,m,s]=row.querySelectorAll('button');
    seek.onclick=()=>jump(Math.max(0,first-220));
    m.onclick=()=>toggle(part,muted,solo);
    s.onclick=()=>toggle(part,solo,muted);
    return {part,row,m,s};
  });
  field.querySelector('.clear').onclick=()=>preset('mix');
  panel.insertAdjacentHTML('beforeend','<small>Show on score ✓ · Click time to jump<br> MIDI · M to mute · S to solo one or more</small>');
  function preset(source) {
    muted.clear();
    solo.clear();
    if (source==='piano') {
      solo.add('right');
      solo.add('left');
    } else if (source!=='mix') solo.add(source);
    update(source);
  }
  function toggle(part,selected,other) {
    if (selected.has(part)) selected.delete(part);
    else selected.add(part);
    other.delete(part);
    update();
  }
  function update(source='mix') {
    const audible=new Set(parts.filter(h=>!muted.has(h) && (!solo.size || solo.has(h))));
    for (const {part,row,m,s} of rows) {
      m.setAttribute('aria-pressed',muted.has(part));
      s.setAttribute('aria-pressed',solo.has(part));
      row.classList.toggle('quiet',!audible.has(part));
    }
    console.info('Audible MIDI parts',...audible);
    change(audible,source);
  }
  return preset;
}
