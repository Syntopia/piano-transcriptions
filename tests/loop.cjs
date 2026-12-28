// Run with Node and Playwright against the local development server.
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {chromium} = require('playwright');
const score = require('../kapustin/notes.json');

async function openPlayer(t, song='kapustin') {
  const browser = await chromium.launch({channel:'chrome', args:[
    '--disable-background-networking', '--disable-component-update',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--proxy-server=http://127.0.0.1:1', '--proxy-bypass-list=127.0.0.1',
    '--enable-unsafe-swiftshader'
  ]});
  t.after(() => browser.close());
  const page = await browser.newPage();
  const base = 'http://127.0.0.1:8734/';
  await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
  await page.addInitScript(() => {
    window.attacks = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(when, ...args) {
      window.attacks.push(when);
      return start.call(this, when, ...args);
    };
  });
  await page.goto(song ? base+song+'/' : base);
  await page.waitForSelector('#play:enabled');
  return page;
}

test('the piece picker opens on M*A*S*H and links to the Doky Brothers score', async t => {
  const page = await openPlayer(t, '');
  assert.equal(await page.textContent('#song'), 'Theme From M*A*S*H');
  await page.click('#song');
  assert.equal(await page.locator('#pieces a').count(), 15);
  assert.equal(await page.getAttribute('#pieces [aria-current]', 'href'), page.url());
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.pathname), '/evans/08/');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'song');
  await page.setViewportSize({width:390, height:844});
  await page.click('#song');
  await page.getByRole('link', {name:/Summertime.*Doky Brothers/}).click();
  await page.waitForURL('**/summertime/');
  assert.equal(await page.textContent('#song'), 'Summertime');
  assert.match(await page.textContent('.artist'), /Doky Brothers/);
});

test('reverb stays adjustable on every MIDI part and bypasses the recording', async t => {
  const page = await openPlayer(t, 'summertime');
  await page.fill('#reverb', '37');
  for (const source of ['bass','drums','original','piano','mix']) {
    await page.click('[data-source="'+source+'"]');
    assert.equal(await page.isDisabled('#reverb'), source==='original');
    assert.equal(await page.textContent('#amount'), source==='original' ? 'Off' : '37%');
  }
});

test('Evans keeps the MIDI mix, position and speed across Original comparisons', async t => {
  const page = await openPlayer(t, 'evans/01');
  await page.click('#dimension button:first-child');
  await page.selectOption('#speed', '.5');
  await page.fill('#progress', '45000');
  await page.click('[aria-label="Mute Bass"]');
  await page.click('[aria-label="Solo Right hand"]');
  await page.click('[aria-label="Solo Left hand"]');
  assert.equal(await page.locator('.channel.quiet').count(), 2);
  assert.equal(await page.locator('.channel :checked').count(), 4);
  await page.click('[data-source="original"]');
  assert.ok(await page.isDisabled('#reverb'));
  assert.equal(await page.inputValue('#progress'), '45000');
  await page.click('#play');
  await page.waitForFunction(() => +document.querySelector('#progress').value > 45100);
  await page.click('[data-source="mix"]');
  await page.waitForFunction(() => window.attacks.length > 0);
  assert.ok(Number(await page.inputValue('#progress')) > 45100);
  assert.equal(await page.textContent('#status'), 'Playing · 0.5×');
  assert.equal(await page.locator('.channel [aria-pressed=true]').count(), 3);
  await page.click('[data-source="bass"]');
  assert.equal(await page.getAttribute('[aria-label="Solo Bass"]', 'aria-pressed'), 'true');
  assert.equal(await page.locator('.channel.quiet').count(), 3);
  await page.click('.settings .clear');
  assert.equal(await page.locator('.channel.quiet').count(), 0);
});

test('Lingus keeps the riff in time through the band entrance and a delayed callback', async t => {
  const page = await openPlayer(t, 'lingus');
  const {bars, guitar, grid} = require('../lingus/notes.json');
  const end = bars[8][0];
  const riff = guitar.filter(([step]) => step < end);
  assert.equal(riff.length, 88 * 3);
  // Simulate a slow 3D redraw without blocking the browser's audio clock.
  await page.evaluate(() => {
    // The opening chord exposes the three guitar samples before the band enters.
    const samples = new Set();
    window.strings = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(when, ...args) {
      if (samples.size < 3) samples.add(this.buffer);
      if (samples.has(this.buffer)) window.strings.push(when);
      return start.call(this, when, ...args);
    };
    const interval = window.setInterval;
    window.setInterval = (fn, delay) => {
      const start = performance.now();
      return interval(() => {
        if (performance.now() - start >= 1800) fn();
      }, delay);
    };
  });
  await page.click('#play');
  await page.waitForFunction(t => +document.querySelector('#progress').value >= t, grid[end]);
  const times = await page.evaluate(() => window.strings);
  assert.deepEqual(times.slice(0, riff.length).map(t => Math.round((t-times[0])*1000)),
    riff.map(([step]) => grid[step]-grid[0]));
});

test('arrow keys move the entire loop and preserve its length at both ends', async t => {
  const page = await openPlayer(t, 'lingus');
  const {bars, grid} = require('../lingus/notes.json');
  async function check(first) {
    assert.equal(await page.getAttribute('#repeat', 'aria-pressed'), 'true');
    assert.equal(await page.inputValue('#fromBar'), String(first-1));
    assert.equal(await page.inputValue('#toBar'), String(first+1));
    assert.equal(await page.locator('.measure.looped').count(), 3);
    assert.ok(await page.locator('.measure').nth(first-1).evaluate(m => m.classList.contains('looped')));
  }
  await page.selectOption('#fromBar', {label:'23'});
  await page.selectOption('#toBar', {label:'25'});
  await page.focus('#toBar');
  await page.keyboard.press('ArrowRight');
  await check(24);
  assert.equal(Number(await page.inputValue('#progress')), grid[bars[23][0]]);
  await page.click('#play');
  await page.keyboard.press('ArrowLeft');
  await check(23);
  assert.equal(await page.getAttribute('#play', 'aria-label'), 'Pause');
  await page.click('#play');
  await page.keyboard.press('ArrowDown');
  await check(27);
  await page.keyboard.press('ArrowUp');
  await check(23);
  await page.selectOption('#toBar', {label:'3'});
  await page.selectOption('#fromBar', {label:'1'});
  await page.keyboard.press('ArrowLeft');
  await check(1);
  await page.selectOption('#fromBar', {label:String(bars.length-2)});
  await page.selectOption('#toBar', {label:String(bars.length)});
  await page.keyboard.press('ArrowRight');
  await check(bars.length-2);
});

test('Evans bass slides follow the recording at half speed', async t => {
  const page = await openPlayer(t, 'evans/05');
  const {bassSlides} = require('../evans/05/notes.json');
  const on = 80024;
  const curve = bassSlides[on];
  const low = Math.min(...curve);
  assert.ok(low < -100);
  await page.click('[data-source="bass"]');
  await page.selectOption('#speed', '.5');
  await page.fill('#progress', String(on + 10 * curve.indexOf(low)));
  assert.equal(await page.textContent('#bassBend'), low+'¢');
  await assertHalfSpeedCurve(page, on, curve);
});

test('Lingus guitar bends retain their pitch at half speed', async t => {
  const page = await openPlayer(t, 'lingus');
  const {guitar} = require('../lingus/notes.json');
  const [, , , on, , , , curve] = guitar.find(n => n[7] && Math.max(...n[7]) > 100);
  const peak = Math.max(...curve);
  await page.click('[aria-label="Solo Guitar"]');
  await page.selectOption('#speed', '.5');
  await page.fill('#progress', String(on + 10 * curve.indexOf(peak)));
  assert.equal(await page.textContent('#featured'), 'Guitar');
  assert.equal(await page.textContent('#bend'), '+' + (peak/100).toFixed(2) + ' st');
  await assertHalfSpeedCurve(page, on, curve);
});

async function assertHalfSpeedCurve(page, on, curve) {
  await page.fill('#progress', String(on));
  await page.evaluate(() => {
    window.curves = [];
    const set = AudioParam.prototype.setValueCurveAtTime;
    AudioParam.prototype.setValueCurveAtTime = function(values, when, duration) {
      window.curves.push({values: Array.from(values), duration});
      return set.call(this, values, when, duration);
    };
  });
  await page.click('#play');
  await page.waitForFunction(() => window.curves.length > 0);
  const curves = await page.evaluate(() => window.curves);
  assert.ok(curves.some(c => c.duration === (curve.length-1)*.02 &&
    c.values.length === curve.length && curve.every((v, i) => c.values[i] === v)));
}

test('paused sheet clicks preview the chord and held notes without starting playback', async t => {
  const page = await openPlayer(t);
  await page.click('[data-note="0-8-57"]');
  await page.waitForTimeout(600);
  assert.equal(await page.getAttribute('#play', 'aria-label'), 'Play');
  assert.equal(await page.evaluate(() => window.attacks.length), 2);
  assert.equal(await page.locator('#piano-view .finger:not([hidden])').count(), 2);
  await page.click('#dimension button:first-child');
  await page.click('#larger');
  await page.click('[data-note="0-22-67"]');
  // B3, E4 and G4 over D3, with A2 and B2 sustained by the pedal.
  assert.equal(await page.evaluate(() => window.attacks.length), 8);
  assert.equal(await page.locator('#keys .right').count(), 3);
  assert.equal(await page.locator('#keys .left').count(), 3);
  assert.equal(await page.locator('.measure .active').count(), 6);
  assert.equal(await page.locator('.system.visible [data-pedal].down').count(), 1);
  assert.ok(Math.abs(Number(await page.inputValue('#progress')) - score.grid[22]) <= 2);
  await page.click('#dimension button:last-child');
  assert.equal(await page.locator('#piano-view .finger:not([hidden])').count(), 4);
  await page.click('[data-source="left"]');
  await page.click('[data-note="0-22-67"]');
  assert.equal(await page.evaluate(() => window.attacks.length), 11);
  assert.equal(await page.locator('#keys .right').count(), 0);
  assert.equal(await page.locator('#piano-view .finger:not([hidden])').count(), 1);
  await page.click('#play');
  await page.waitForFunction(() => window.attacks.length > 11);
  assert.equal(await page.getAttribute('#play', 'aria-label'), 'Pause');
});

test('Toccatina bars 1–2 repeat on the downbeat without the recording lead-in', async t => {
  const page = await openPlayer(t);
  assert.equal(Number(await page.inputValue('#progress')), score.grid[0]);
  assert.equal(await page.innerText('#pedal'), 'Up');
  await page.locator('#progress').evaluate((slider, time) => {
    slider.value = time;
    slider.dispatchEvent(new Event('input'));
  }, (score.pedal[0][0] + score.pedal[0][1]) / 2);
  assert.equal(await page.innerText('#pedal'), 'Down');
  assert.equal(await page.locator('[data-pedal="0"].down').count(), 1);
  await page.selectOption('#toBar', {value:'1'});
  assert.equal(await page.innerText('#pedal'), 'Up');
  assert.equal(await page.locator('[data-pedal].down').count(), 0);
  assert.equal(await page.locator('.measure.looped').count(), 2);
  const end = score.bars[2][0];
  const count = [...score.right, ...score.left].filter(n => n[0] < end).length;
  const period = score.grid[end] - score.grid[0];
  assert.equal(Number(await page.inputValue('#progress')), score.grid[0]);
  await page.click('#play');
  await page.waitForFunction(n => window.attacks.length > n, count * 2, {timeout:12000});
  const times = await page.evaluate(() => window.attacks);
  for (const i of [count, 2 * count]) {
    assert.equal(Math.round((times[i] - times[i-count]) * 1000), period);
  }
  await page.click('#play');
  await page.click('#reset');
  assert.equal(Number(await page.inputValue('#progress')), score.grid[0]);
  await page.click('#repeat');
  await page.click('#reset');
  assert.equal(Number(await page.inputValue('#progress')), score.grid[0]);
  assert.equal(await page.innerText('#time'), '0:00');
});
