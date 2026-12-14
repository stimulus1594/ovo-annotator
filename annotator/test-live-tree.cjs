// Run with Playwright and installed Chrome. Uses a new temporary browser profile.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

async function test(browser, url) {
  const p = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    errors.push('Unexpected prompt: ' + d.message());
    return d.dismiss();
  });
  const sel = (s) => p.locator(s);
  const click = (s) => sel(s).click();
  const seek = (t) =>
    sel('#player').evaluate(
      (v, t) =>
        new Promise((done) => {
          if (v.currentTime === t) return done();
          v.addEventListener('seeked', () => done(), { once: true });
          v.currentTime = t;
        }),
      t
    );
  const text = (s) => sel(s).innerText();
  const event = (id) => '#liveTree [data-live-event="' + id + '"]';
  const gate = (id) => '#liveTree [data-live-gate="logic:' + id + ':AND"]';
  if (url.startsWith('file:')) await p.context().setOffline(true);
  await p.goto(url);
  await sel('#liveBranches .liveStep').first().waitFor();
  assert.equal(await sel('.liveBranch').count(), 2);
  await click(event('f4'));
  assert.equal(await sel('#label').inputValue(), '查看显卡位置');
  assert.ok((await text('#clock')).includes('13.372'));
  await sel('#label').fill('正在检查显卡');
  assert.match(await text(event('f4')), /正在检查显卡/);
  await sel('#end').fill('29');
  assert.match(await text('#liveEvidence'), /超出所属阶段/);
  await sel('#end').fill('24.862');
  await click(event('f2'));
  assert.equal(await sel('#label').inputValue(), '正在检查显卡');
  assert.match(await text('#clock'), /07.089/);
  await click('#save');
  assert.match(await text(event('f4')), /正在检查显卡/);
  await click('#undo');
  assert.match(await text(event('f4')), /查看显卡位置/);
  await click('#redo');
  assert.match(await text(event('f4')), /正在检查显卡/);
  await click('#hideTree');
  assert.equal(await sel('#liveTree').isVisible(), false);
  await click('#showTree');
  await click('#videos');
  await click('[data-video="3"]');
  await sel(event('F28')).waitFor();
  await p.waitForFunction(() => document.querySelector('#duration').textContent === '01:05.439');
  await seek(33.162);
  assert.match(await text(gate('F29')), /1\/2/);
  assert.match(await text('.item.current'), /抬起拉杆/);
  await click('#dependencyMode');
  await click(gate('F29'));
  assert.equal(await sel('#liveEvidence .yes').count(), 1);
  await seek(34.4);
  assert.match(await text(gate('F29')), /2\/2/);
  assert.equal(await sel('#liveEvidence .yes').count(), 2);
  assert.match(await text(event('F29')), /可执行/);
  await click('#liveEvidence [data-configure]');
  assert.match(await text('#labBody .panel h3:first-child'), /F29/);
  await click('#dismiss');
  await click('#hierarchyMode');
  await click('[data-fold="S_CAPSULE"]');
  assert.equal(await sel(event('F29')).count(), 0);
  await click('#followTree');
  await click('#followTree');
  await click('[data-id="F29"]');
  assert.match(await sel(event('F29')).getAttribute('class'), /liveEditing/);
  await click('#back');
  await click('#videos');
  await click('[data-video="2"]');
  await sel(event('F9')).waitFor();
  await p.waitForFunction(() => document.querySelector('#duration').textContent === '00:32.332');
  await seek(12.701);
  assert.match(await text(event('F9')), /已失效/);
  assert.match(await text(event('F14')), /受阻/);
  await click('[data-live-time="14.777"]');
  assert.match(await text(event('F9')), /已完成/);
  assert.match(await text(gate('F14')), /1\/2/);
  await seek(17.7);
  assert.match(await text(gate('F14')), /2\/2/);
  await seek(12.45);
  await click('#play');
  await p.waitForFunction(() => document.querySelector('[data-live-event="F9"] .status-invalid'));
  await click('#play');
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [900, 750],
    [810, 940],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    const { fits, panels } = await p.evaluate(() => ({
      fits: document.documentElement.scrollWidth <= innerWidth,
      panels: ['#liveTree', '#viewer', '#side', '.timeline'].map((s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return [r.width, r.height];
      }),
    }));
    assert.ok(
      fits && panels.every(([w, h]) => w > 160 && h > 100),
      JSON.stringify({ width, height, panels })
    );
  }
  assert.deepEqual(errors, []);
  console.log('Main window review passed', url);
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const arg = process.argv[2] || 'http://127.0.0.1:8765/';
    await test(browser, /^(https?|file):/.test(arg) ? arg : pathToFileURL(resolve(arg)).href);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
