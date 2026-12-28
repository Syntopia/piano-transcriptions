// Run from the project root with Node, Playwright and local Chrome.
const {chromium}=require('playwright');
const {readFileSync,readdirSync}=require('node:fs');

const trio='Approximate transcription · Rhythm and bar lines estimated from the recording';
const scores=[
  ['kapustin','Toccatina','Nikolai Kapustin · Op. 40 No. 3',
    'Solo piano · Approximate transcription from the recording · Estimated chords and bar lines · ♩ ≈ 142',1560,96],
  ['solar','Solar','Keith Jarrett',trio,1550,100],
  ['summertime','Summertime','Piano, bass and drums',trio,1550,100],
  ['caribe','Caribe','Michel Camilo Trio · Munich, 1990',trio,1550,100],
  ['lingus','Lingus','Snarky Puppy',
    'Concert pitch · Estimated from the recording · Silent parts omitted · Bends in semitones',1830,84],
];

function evansScores() {
  return Array.from({length:10},(_,i)=>{
    const folder='evans/'+String(i+1).padStart(2,'0');
    const [midi]=readdirSync(folder).filter(name=>name.endsWith('.mid'));
    return [folder,midi.slice(0,-4),'Bill Evans · You Must Believe in Spring',trio,1550,100];
  });
}

async function printScore(browser,[folder,title,artist,subtitle,limit,width]) {
  const page=await browser.newPage();
  await page.route('**/*',route=>route.abort());
  const {bars,grid,pedal,ep}=JSON.parse(readFileSync(folder+'/notes.json','utf8'));
  const [defs,...systems]=readFileSync(folder+'/systems.html','utf8').trimEnd().split('\n');
  // Keep the original page breaks. The print width allows for the pedal row.
  const pages=[[]];
  let height=0;
  for (const svg of systems) {
    const h=Number(svg.match(/viewBox="0 0 1160 (\d+)"/)[1]);
    if (height+h>limit) {
      pages.push([]);
      height=0;
    }
    pages.at(-1).push(svg);
    height+=h+16;
  }
  console.info('Printing',title,pages.length,'pages,',pedal.length,'pedal intervals');
  await page.setContent(`<meta charset="utf-8"><title>${title} · ${artist}</title><style>
    @page{size:A4;margin:11mm}body{margin:0;font:14px Lato,Arial,sans-serif;color:#172222}
    section+section{break-before:page}
    h2{font-size:20px;margin:0 0 5px;padding-bottom:6px;border-bottom:1px solid}
    small{float:right;font-size:12px}p{font-size:11px;margin:0 0 6px}
    .system{width:${width}%;display:block;margin:0 auto 8px}
    </style>${defs}${pages.map((rows,i)=>`<section>
    <h2>${title} <small>${artist}　 ${i+1} / ${pages.length}</small></h2>
    <p>${subtitle} · Estimated sustain pedal</p>${rows.join('')}</section>`).join('')}
    <script type="module">${readFileSync('score-pedal.js','utf8')}
    window.drawPedal=drawPedal;</script>`);
  await page.evaluate(score=>{
    const paths=window.drawPedal(document.querySelectorAll('.system'),score);
    if (paths.some(segments=>!segments.length)) throw new Error('Unprinted sustain interval');
  },{bars,grid,pedal,ep:!!ep});
  await page.pdf({path:folder+'/'+title+'.pdf',preferCSSPageSize:true,printBackground:true});
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:[
    '--disable-background-networking','--disable-component-update',
    '--host-resolver-rules=MAP * ~NOTFOUND','--proxy-server=http://127.0.0.1:1'
  ]});
  try {
    for (const score of process.argv.includes('--evans') ? evansScores() : scores) await printScore(browser,score);
  } finally {
    await browser.close();
  }
})();
