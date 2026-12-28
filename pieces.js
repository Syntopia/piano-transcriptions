const pieces=[
  ['solar','Solar','Keith Jarrett','8:21','<circle cx="24" cy="21" r="13"/><path d="M4 30h40M4 35h40M4 40h40" stroke="var(--paper)" stroke-width="2"/>'],
  ['lingus','Lingus','Snarky Puppy','10:43','<path d="M5 33V17h5v16zm8 6V9h5v30zm8-10V19h5v10zm8 13V6h5v36zm8-7V13h5v22z"/>'],
  ['summertime','Summertime','Doky Brothers','6:34','<circle cx="32" cy="15" r="7"/><path d="M0 24q9-6 24 0t24 0v5q-9 6-24 0T0 29zm0 10q9-6 24 0t24 0v5q-9 6-24 0T0 39z"/>'],
  ['kapustin','Toccatina','Nikolai Kapustin','2:00','<path d="M0 37h10v-8h9v-8h9v-8h9V5h11v43H0z"/>'],
  ['caribe','Caribe','Michel Camilo Trio','24:17','<path d="M0 48Q0 0 48 0Q48 48 0 48M0 48Q33 41 48 48M0 48Q2 12 0 0"/><path d="M0 48 48 0M18 30V10M26 22h19M33 15V0M10 38h25" stroke="var(--paper)" stroke-width="2"/>']
];
const album=[
  ['B Minor Waltz','3:17'],['You Must Believe In Spring','5:44'],['Gary’s Theme','4:21'],
  ['We Will Meet Again','4:04'],['The Peacocks','6:02'],['Sometime Ago','4:38'],
  ['Theme From M*A*S*H','5:58'],['Without A Song','8:09'],['Freddie Freeloader','7:39'],['All Of You','8:12']
];

export function piecePicker(trigger) {
  const dialog=document.createElement('dialog');
  dialog.id='pieces';
  dialog.setAttribute('aria-labelledby','pieces-heading');
  dialog.innerHTML=`
    <div class="picker-head">
      <h2 id="pieces-heading">Choose a piece</h2>
      <button aria-label="Close piece picker"><svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M6 18 18 6"/></svg></button>
    </div>
    <div class="collection">
      <section><h3>Individual pieces</h3></section>
      <section><h3>Bill Evans <span>· You Must Believe in Spring</span></h3></section>
    </div>`;
  const [singles,tracks]=dialog.querySelectorAll('section');
  const current=new URL('.',location.href).pathname;
  function link(section,path,art,title,detail,time) {
    const item=document.createElement('a');
    item.href=new URL(path+'/',import.meta.url);
    item.innerHTML=art+'<span>'+title+detail+'</span><small>'+time+'</small>';
    if (section===tracks) item.setAttribute('aria-label',title+' · Bill Evans · '+time);
    if (item.pathname===current) {
      item.setAttribute('aria-current','page');
      item.insertAdjacentHTML('beforeend','<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>');
      item.onclick=e=>{e.preventDefault();dialog.close();};
    }
    section.append(item);
  }
  for (const [path,title,artist,time,art] of pieces) {
    link(singles,path,`<svg class="cover" viewBox="0 0 48 48" aria-hidden="true">${art}</svg>`,title,`<small>${artist}</small>`,time);
  }
  album.forEach(([title,time],i)=>{
    const number=String(i+1).padStart(2,'0');
    link(tracks,'evans/'+number,`<small>${number}</small>`,title,'',time);
  });
  document.body.append(dialog);
  const links=[...dialog.querySelectorAll('a')];
  trigger.onclick=()=>{
    console.info('Opening piece picker',current);
    dialog.showModal();
    const active=dialog.querySelector('[aria-current]');
    active.focus({preventScroll:true});
    active.scrollIntoView({block:'nearest'});
  };
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.onclick=e=>{if (e.target===dialog) dialog.close();};
  dialog.onkeydown=e=>{
    e.stopPropagation();
    const i=links.indexOf(e.target);
    if (i<0) return;
    const target={ArrowUp:i-1,ArrowDown:i+1,Home:0,End:links.length-1,
      ArrowRight:i<pieces.length ? pieces.length+2*i : i,
      ArrowLeft:i>=pieces.length ? Math.floor((i-pieces.length)/2) : i}[e.key];
    if (target!==undefined) {
      e.preventDefault();
      links[target]?.focus();
    }
  };
  window.addEventListener('pagehide',()=>dialog.close());
}
