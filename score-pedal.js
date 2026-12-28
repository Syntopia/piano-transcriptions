// Follow engraved note positions, including uneven spacing within a measure.
// Read SVG coordinates directly so this works on hidden pages and at any zoom.
function positions(svg,bars,grid) {
  const anchors=[];
  svg.querySelectorAll('.measure').forEach((measure,i)=>{
    const [first,end,,left]=bars[i];
    const heads=new Map();
    for (const note of measure.querySelectorAll('[data-note]')) {
      const step=Number(note.dataset.note.split('-')[1]);
      if (step<first || step>=end) continue; // tied in from another bar
      const head=note.firstElementChild;
      if (head.localName!=='use') continue;
      const x=head.transform.baseVal.getItem(0).matrix.e+8;
      if (!heads.has(step) || x<heads.get(step)) heads.set(step,x);
    }
    if (!heads.has(first)) heads.set(first,left);
    for (const [step,x] of [...heads].sort(([a],[b])=>a-b)) anchors.push([grid[step],x]);
  });
  const [,end,,,right]=bars.at(-1);
  anchors.push([grid[end],right]);
  return time=>{
    const i=anchors.findLastIndex(([t])=>t<=time);
    const [a,x]=anchors[i];
    if (time===a) return x;
    const [b,y]=anchors[i+1];
    return x+(y-x)*(time-a)/(b-a);
  };
}

export function drawPedal(systems,{bars,grid,pedal,ep}) {
  const paths=pedal.map(()=>[]);
  let bar=0, interval=0;
  systems.forEach((svg,row)=>{
    const first=bar;
    while (bar<bars.length && bars[bar][2]===row) bar++;
    const start=grid[bars[first][0]], end=grid[bars[bar-1][1]];
    while (interval<pedal.length && pedal[interval][1]<=start) interval++;
    if (interval===pedal.length || pedal[interval][0]>=end) return;

    const x=positions(svg,bars.slice(first,bar),grid);
    const box=svg.viewBox.baseVal;
    const y=box.height+13;
    box.height+=21;
    const label=ep?'EP Ped.':'Ped.';
    svg.insertAdjacentHTML('beforeend',`<g class="pedal-line" pointer-events="none">
      <text x="${bars[first][3]-10}" y="${y}" font-size="18" font-style="italic" text-anchor="end">${label}</text>
    </g>`);
    const line=svg.lastElementChild;
    for (let i=interval;i<pedal.length && pedal[i][0]<end;i++) {
      const [down,up]=pedal[i];
      // Leave the bracket open wherever a hold crosses a system break.
      const begin=down<start ? `M${bars[first][3]} ${y}` : `M${x(down)} ${y-11}v11`;
      const finish=up>end ? `H${x(end)}` : `H${x(up)}v-11`;
      line.insertAdjacentHTML('beforeend',`<path data-pedal="${i}" d="${begin}${finish}"
        stroke="currentColor" stroke-width="2" fill="none"/>`);
      paths[i].push(line.lastElementChild);
    }
  });
  return paths;
}
