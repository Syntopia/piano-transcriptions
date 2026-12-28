const $ = id => document.getElementById(id);
const sheet = $('sheet');

export function practice(seek, sheetTime) {
  document.querySelector('.nav').insertAdjacentHTML('beforebegin',`
    <div class="practice">
      <div class="zoom" role="group" aria-label="Score zoom">
        <button id="smaller" aria-label="Zoom out on score">−</button>
        <button id="scale" title="Reset score zoom">100%</button>
        <button id="larger" aria-label="Zoom in on score">+</button>
      </div>
      <button id="repeat" aria-pressed="false" title="Repeat selected bars. Shift-click a bar to extend the range. Move the loop with ← → (one bar) or ↑ ↓ (four bars).">
        <svg class="ico" viewBox="0 0 24 24"><path d="M17 2l4 4-4 4M21 6H7a4 4 0 0 0-4 4v1m4 11-4-4 4-4m-4 4h14a4 4 0 0 0 4-4v-1"/></svg>
        Loop
      </button>
      <label>Bars <select id="fromBar" aria-label="First bar to repeat"></select></label>
      <label>to <select id="toBar" aria-label="Last bar to repeat"></select></label>
    </div>`);
  const transport=document.querySelector('.transport');
  document.querySelector('.panel .row').before(transport);
  transport.insertAdjacentHTML('beforebegin',`
    <div class="timeline">
      <div class="form-head"><label><strong>Form</strong>　<select id="section" aria-label="Jump to section"></select></label>
        <span class="tip">Drag across bars to loop · Shift-click a section to loop it</span>
      </div>
      <div id="form" role="group" aria-label="Song sections"><div id="selection" hidden></div></div>
    </div>`);
  const progress=$('progress');
  $('form').after(progress);
  progress.oninput=()=>jump(Number(progress.value));
  let bars, systems, measures, duration, firstNumber, current, page, count, sections;
  const sectionMenu=$('section');
  sectionMenu.onchange=()=>jump(Math.max(minimum,bars[+sectionMenu.value].time));
  let loop=null, zoom=100, minimum=0;
  const from=$('fromBar'), to=$('toBar'), repeat=$('repeat');
  const label=i=>i+firstNumber || 'Pickup';

  function mark() {
    repeat.setAttribute('aria-pressed',!!loop);
    measures.forEach((m,i)=>m.classList.toggle('looped',!!loop && i>=loop.first && i<=loop.last));
    $('selection').hidden=!loop;
    if (loop) {
      $('selection').style.left=100*(loop.start-progress.min)/(progress.max-progress.min)+'%';
      $('selection').style.width=100*(loop.end-loop.start)/(progress.max-progress.min)+'%';
    }
    console.info('Repeat range',loop);
  }
  function select(first,last) {
    if ((bars[last+1]?.time ?? duration)<=minimum) return;
    first=Math.max(first,bars.findLastIndex(b=>b.time<=minimum));
    from.value=first;
    to.value=last;
    loop={first,last,start:Math.max(minimum,bars[first].time),end:bars[last+1]?.time ?? duration};
    mark();
    seek(loop.start);
  }
  function disable() {
    loop=null;
    mark();
  }
  function jump(t,preview=false) {
    if (loop && (t<loop.start || t>=loop.end)) disable();
    seek(t,preview);
  }
  function form(groups) {
    $('form').replaceChildren($('selection'));
    sectionMenu.replaceChildren();
    sections=groups.map(([name,first,last,description])=>{
      const start=bars[first].time, end=bars[last+1]?.time ?? duration;
      const button=document.createElement('button');
      const range=last===first ? (first+firstNumber?'Bar '+label(first):'Pickup') : 'Bars '+label(first)+'–'+label(last);
      const title=[name,description,range].filter(Boolean).join(' · ');
      const text=document.createElement('span');
      text.textContent=name;
      button.append(text);
      button.title=title;
      button.setAttribute('aria-label',title);
      button.onclick=e=>e.shiftKey ? select(first,last) : jump(start);
      $('form').append(button);
      const option=new Option(title,first);
      sectionMenu.add(option);
      return {first,last,button,option,start,end};
    });
    setLength(duration);
  }
  function setLength(ms) {
    progress.max=ms;
    for (const {start,end,button} of sections) {
      button.style.left=100*(start-progress.min)/(ms-progress.min)+'%';
      button.style.width=100*(end-start)/(ms-progress.min)+'%';
    }
    if (loop) mark();
  }
  repeat.onclick=()=>{
    if (loop) { disable(); seek(Number($('progress').value)); }
    else select(+from.value,+to.value);
  };
  from.onchange=()=>select(+from.value,Math.max(+from.value,+to.value));
  to.onchange=()=>select(Math.min(+from.value,+to.value),+to.value);

  function show(i) {
    if (!bars) return;
    current=i;
    if (drag) return;
    const cols=zoom===50 && sheet.clientWidth>780 ? 2 : 1;
    count=zoom<100 ? 2*cols : 1;
    page=Math.floor(bars[i].row/count)*count;
    const group=systems[0].parentNode;
    group.style.setProperty('--columns',cols);
    group.style.setProperty('--zoom',zoom/100);
    systems.forEach((s,j)=>s.classList.toggle('visible',j>=page && j<page+count));
    const a=bars.findIndex(b=>b.row===page), b=bars.findLastIndex(b=>b.row<page+count);
    $('range').textContent=(label(a)==='Pickup'?'':'Bars ')+label(a)+(b>a?'–'+label(b):'');
    $('prev').disabled=a===0 || bars[a].time<=minimum;
    $('next').disabled=b===bars.length-1;
    for (const section of sections) {
      const active=section.first<=i && section.last>=i;
      section.button.setAttribute('aria-current',active);
      if (active) sectionMenu.value=section.first;
    }
    if (!loop && document.activeElement!==from && document.activeElement!==to) from.value=to.value=i;
    const r=measures[i].querySelector('.bg').getBoundingClientRect();
    const box=sheet.getBoundingClientRect();
    sheet.scrollLeft+=r.left+r.width/2-box.left-box.width/2;
  }
  function resize(value) {
    zoom=value;
    $('scale').textContent=zoom+'%';
    $('smaller').disabled=zoom===50;
    $('larger').disabled=zoom===150;
    show(current);
    console.info('Score zoom',zoom);
  }
  $('smaller').onclick=()=>resize(zoom-25);
  $('larger').onclick=()=>resize(zoom+25);
  $('scale').onclick=()=>resize(100);
  $('prev').onclick=()=>jump(bars.find(b=>b.row===page-count).time);
  $('next').onclick=()=>jump(bars.find(b=>b.row===page+count).time);
  const barSteps={ArrowLeft:-1,ArrowRight:1,ArrowUp:-4,ArrowDown:4};
  document.addEventListener('keydown',e=>{
    const step=barSteps[e.key];
    if (!step || !bars || $('play').disabled || drag || e.defaultPrevented) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const rangeArrow=loop && Math.abs(step)===1 && (e.target===from || e.target===to);
    if (!rangeArrow && e.target.closest('select,textarea,input[type=range]')) return;
    e.preventDefault();
    if (loop) {
      const lower=Math.max(0,bars.findLastIndex(b=>b.time<=minimum));
      const shift=Math.max(lower-loop.first,Math.min(step,bars.length-1-loop.last));
      if (shift) select(loop.first+shift,loop.last+shift);
      return;
    }
    const target=Math.max(0,Math.min(current+step,bars.length-1));
    if (target!==current) jump(Math.max(minimum,bars[target].time));
  });
  window.addEventListener('resize',()=>show(current));

  let drag;
  function barAt(e) {
    const el=document.elementFromPoint(e.clientX,e.clientY)?.closest('.measure');
    return measures.indexOf(el);
  }
  sheet.onpointerdown=e=>{
    if (!bars || $('play').disabled || !e.isPrimary || e.button!==0) return;
    const i=barAt(e);
    if (i<0) return;
    e.preventDefault();
    if (document.activeElement.matches('select,input[type=range]')) document.activeElement.blur();
    sheet.setPointerCapture(e.pointerId);
    drag={first:i,last:i,extend:e.shiftKey,anchor:loop?.first ?? current};
  };
  sheet.onpointermove=e=>{
    if (!drag || !e.isPrimary) return;
    const i=barAt(e);
    if (i<0 || i===drag.last) return;
    drag.last=i;
    const a=Math.min(drag.first,i), b=Math.max(drag.first,i);
    measures.forEach((m,j)=>m.classList.toggle('selecting',j>=a && j<=b));
  };
  sheet.onlostpointercapture=()=>{
    drag=null;
    sheet.querySelectorAll('.selecting').forEach(m=>m.classList.remove('selecting'));
    show(current);
  };
  sheet.onpointerup=e=>{
    if (!drag || !e.isPrimary) return;
    const a=drag.extend?drag.anchor:drag.first;
    const i=barAt(e), b=i<0?drag.last:i;
    if (a===b && !drag.extend) jump(sheetTime(a,e),true);
    else select(Math.min(a,b),Math.max(a,b));
  };

  function configure(rows,svgs,groups,length,number,structure) {
    bars=rows;
    progress.min=bars[0].time;
    systems=svgs;
    measures=groups;
    duration=length;
    firstNumber=number;
    form(structure);
    loop=null;
    mark();
    systems[0].parentNode.classList.add('score-grid');
    for (const select of [from,to]) select.replaceChildren(...bars.map((_,i)=>new Option(label(i),i)));
  }
  function setMinimum(t) {
    minimum=t;
    for (const section of sections) section.option.disabled=section.button.disabled=section.end<=minimum;
    for (const select of [from,to]) {
      for (const option of select.options) option.disabled=(bars[+option.value+1]?.time ?? duration)<=minimum;
    }
    if (loop && loop.end<=t) disable();
    if (loop) {
      loop.first=Math.max(loop.first,bars.findLastIndex(b=>b.time<=t));
      from.value=loop.first;
      loop.start=Math.max(t,bars[loop.first].time);
      mark();
    }
  }
  return {configure,show,jump,setMinimum,setLength,get loop(){return loop;}};
}
