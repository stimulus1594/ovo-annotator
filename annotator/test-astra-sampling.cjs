// Run with Playwright, Chrome and FFmpeg (or set FFMPEG to its executable).
// Only synthetic media is used. The model endpoint is intercepted before navigation.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright');

async function test(page, temp) {
  const url = process.argv[2] || 'http://127.0.0.1:8765/';
  const offline = url.startsWith('file:');
  const { makeZip } = await import('./static/case-files.mjs');
  const { visualSamples } = await import('./static/visual-track.mjs');
  const path = join(temp, 'test.mp4');
  execFileSync(process.env.FFMPEG || 'ffmpeg', [
    '-loglevel', 'error', '-nostdin', '-f', 'lavfi', '-i', 'testsrc2=size=192x108:rate=1:duration=620',
    '-c:v', 'libx264', '-g', '1', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', '-crf', '32', path,
  ]);
  const wav = Buffer.alloc(44 + 32000 * 315);
  wav.write('RIFF'); wav.write('WAVEfmt ', 8); wav.write('data', 36);
  for (const [at, n] of [[4,wav.length-8],[16,16],[24,16000],[28,32000],[40,wav.length - 44]]) wav.writeUInt32LE(n, at);
  for (const [at, n] of [[20,1],[22,1],[32,2],[34,16]]) wav.writeUInt16LE(n, at);
  const archive = await makeZip([
    ['已完成/合成测试/示例.mp4',await readFile(path)],
    ['已完成/合成测试/人声.wav',wav],
    ['已完成/合成测试/豆包声.wav',wav],
  ]).arrayBuffer();
  const $ = q => page.locator(q);
  const click = q => $(q).click();
  const preset = n => '[data-frame-limit="' + n + '"]';
  const hint = () => $('#aiFrameHint').textContent();
  const errors = [], sent = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  if (offline) await page.context().setOffline(true);
  else await page.route('**/api/config', async route => {
    const config = await (await route.fetch()).json();
    await route.fulfill({json: {...config,provider:'测试服务'}});
  });
  await page.route('**/api/predict', async route => {
    const { start,end,profile,frames,audio } = route.request().postDataJSON();
    sent.push({start,end,profile,times:frames.map(f=>f.time),voice:!!audio,
      jpeg:frames.every(f=>f.url.startsWith('data:image/jpeg;base64,') && f.url.length <= 500000)});
    await route.fulfill({json:{
      profile,start,end,frameCount:frames.length, model:'gpt-6.3-astra',
      astra:{goal:'合成测试',goal_known_at_s:null,steps:[],events:[],guidance:[],deviations:[],
        changes:[],dialogue:[],initial_stages:[],revisions:[],limitations:[],constraints:[]},
    }});
  });
  await page.goto(url);
  await $('#liveTree .liveStep').first().waitFor();
  await $('#zipInput').setInputFiles({name:'test.zip',mimeType:'application/zip',buffer:Buffer.from(archive)});
  await page.waitForFunction(()=>document.querySelector('#player').duration === 620 &&
    document.querySelector('#player').readyState >= 2 && !document.querySelector('#caseList').hasAttribute('aria-busy'));
  await click('#auto');
  assert.equal(await $('#aiFrameLimit').inputValue(),'96');
  assert.match(await hint(),/96 帧.*6.31 秒/);
  await click(preset(192));
  assert.match(await hint(),/192 帧/);
  await click(preset(300));
  assert.match(await hint(),/300 帧/);
  await click(preset(600));
  assert.match(await hint(),/600 帧.*每秒 1 帧/);
  await click('#try30');
  assert.match(await hint(),/30 帧.*每秒 1 帧/);
  await click('#allTime');
  assert.match(await hint(),/600 帧/);
  if (process.env.OVO_SHOT) await $('#dialog').screenshot({path:process.env.OVO_SHOT});
  await $('#profile').selectOption('astra-assistant');
  assert.equal(await $('#aiFrameLimit').isVisible(),false);
  await $('#profile').selectOption('astra');
  assert.equal(await $('#aiFrameLimit').inputValue(),'600');
  for (const width of [390, 1024, 1440]) {
    await page.setViewportSize({width,height:850});
    assert.ok(await $('#dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }
  assert.deepEqual(errors,[]);
  if (offline) {
    assert.equal(await $('#generate').isDisabled(),true);
    assert.deepEqual(sent,[]);
  } else {
    for (const invalid of ['', '0','1.5','601']) {
      await $('#aiFrameLimit').fill(invalid);
      assert.match(await hint(), /整数/);
      await click('#generate');
      assert.equal(await $('#aiFrameLimit').getAttribute('aria-invalid'), 'true');
    }
    assert.deepEqual(sent,[]);
    await click(preset(600));
    await click('#generate');
    await $('#predictionPhase').waitFor();
    assert.equal(await $(preset(300)).isDisabled(),true);
    await click('#cancelPrediction');
    await $('#generate').waitFor();
    assert.deepEqual(sent,[]);
    await $('#aiStart').fill('12.25');
    await $('#aiEnd').fill('312.25');
    await $('#aiFrameLimit').fill('155');
    assert.match(await hint(), /155 帧/);
    await $('#aiVoice').check();
    await click('#generate');
    await page.waitForFunction(() => !document.querySelector('dialog[open]') ||
      document.querySelector('#aiStatus')?.textContent, null, {timeout:45000});
    assert.ok(!await $('#dialog').isVisible(), await $('#aiStatus').textContent());
    assert.deepEqual(sent[0],{start:12.25,end:312.25,profile:'astra',voice:true,jpeg:true,
      times:visualSamples(12.25,312.25,155)});
    await click('#auto');
    assert.equal(await $('#aiFrameLimit').inputValue(),'155');
    await click('#allTime');
    await click(preset(600));
    await click('#generate');
    await page.waitForFunction(() => !document.querySelector('dialog[open]') ||
      document.querySelector('#aiStatus')?.textContent, null, {timeout:60000});
    assert.ok(!await $('#dialog').isVisible(), await $('#aiStatus').textContent());
    assert.equal(sent.length,2);
    assert.deepEqual(sent[1],{start:0,end:600,profile:'astra',voice:false,jpeg:true,
      times:Array.from({length:600},(_,i)=>i)});
  }
  assert.deepEqual(errors,[]);
  console.log('Astra sampling passed', url, sent.map(s=>s.times.length));
}

(async () => {
  const temp = await mkdtemp(join(tmpdir(),'ovo-frames-'));
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    await test(page, temp);
  } finally {
    await browser.close();
    await rm(temp,{recursive:true,force:true});
  }
})().catch(e => {console.error(e);process.exitCode=1;});
