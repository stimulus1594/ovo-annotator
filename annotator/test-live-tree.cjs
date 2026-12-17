// Run with Playwright and installed Chrome. Uses a new temporary browser profile.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

async function test(browser, url) {
  const p = await browser.newPage({ viewport: { width: 1150, height: 820 } });
  p.setDefaultTimeout(5000);
  const errors = [];
  let handleDialog;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    if (handleDialog) {
      const respond = handleDialog;
      handleDialog = undefined;
      return respond(d);
    }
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
  const titleOf = (selector) => sel(selector).getAttribute('title');
  const badge = async (id) => (await titleOf(event(id))).match(/待复核|已复核/)[0];
  const gate = (id) => '#liveTree [data-live-gate="logic:' + id + ':AND"]';
  if (url.startsWith('file:')) await p.context().setOffline(true);
  await p.goto(url);
  await sel('#liveBranches .liveStep').first().waitFor();
  await p.waitForFunction(() => {
    const v = document.querySelector('#player');
    return v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - 15.5) < 0.05;
  });
  assert.equal(await sel('.liveBranch').count(), 2);
  assert.equal(await sel('#liveBranches .wire').count(), 0, 'timeline order alone must not create dependencies');
  assert.equal(await sel('.liveChildren').count(), 2);
  assert.equal(await badge('f4'), '待复核');
  const locate = async (row, seconds) => {
    await click('#list ' + row + ' strong');
    await p.waitForFunction(() => !document.querySelector('#player').seeking);
    assert.ok(await sel('#player').evaluate((v) => v.paused));
    assert.equal(await sel('#player').evaluate((v) => Math.round(v.currentTime * 1000)), Math.round(seconds * 1000));
    assert.equal(await sel('#list .current' + row).count(), 1);
    assert.equal(await sel('#side .editor').count(), 0);
  };
  await click('#play');
  await p.waitForFunction(() => !document.querySelector('#player').paused);
  // Two rows start together. The clicked one takes priority until time moves again.
  await locate('[data-id="c2"]', 13.372);
  assert.equal(await text('#clock'), '00:13.372');
  assert.equal(await sel('#liveTree .liveEditing').count(), 0);
  await seek(13.5);
  assert.equal(await sel('#list .current[data-id="f4"]').count(), 1);
  await locate('[data-id="e1"]', 24.999);
  await locate('[data-id="prompt:e1"]', 26.587);
  await sel('#list [data-id="prompt:e1"]').dblclick();
  assert.ok(await sel('#guideText').isVisible());
  await click('#back');
  await seek(10);
  await locate('[data-guide-id="e1"]', 26.587);
  await sel('#list [data-guide-id="e1"]').dblclick();
  assert.ok(await sel('#guideText').isVisible());
  await click('#back');
  await click('[data-tab="fine"]');
  await click('#search');
  await sel('#query').fill('显卡位置');
  await locate('[data-id="f4"]', 13.372);
  assert.equal(await sel('#query').inputValue(), '显卡位置');
  await sel('#list [data-id="f4"]').press('Enter');
  assert.equal(await sel('#label').inputValue(), '查看显卡位置');
  await click('#back');
  await click('#search');
  await click('[data-tab="all"]');
  await click(event('f4'));
  assert.equal(await sel('#label').inputValue(), '查看显卡位置');
  assert.ok((await text('#clock')).includes('13.372'));
  const originalResult = await sel('#result').inputValue();
  const changedResult = originalResult === 'done' ? 'pending' : 'done';
  await sel('#result').selectOption(changedResult);
  await click(event('f4'));
  assert.equal(await sel('#result').inputValue(), changedResult);
  await p.waitForFunction(() => !document.querySelector('#player').seeking);
  const clockBeforeSwitch = await text('#clock');
  handleDialog = (d) => d.dismiss();
  await click(event('f2'));
  assert.equal(handleDialog, undefined);
  assert.equal(await sel('#label').inputValue(), '查看显卡位置');
  assert.equal(await sel('#result').inputValue(), changedResult);
  assert.equal(await text('#clock'), clockBeforeSwitch);
  handleDialog = (d) => d.accept();
  await click(event('f2'));
  assert.equal(handleDialog, undefined);
  assert.match(await sel(event('f2')).getAttribute('class'), /liveEditing/);
  assert.notEqual(await sel('#label').inputValue(), '查看显卡位置');
  assert.match(await text('#clock'), /07\.089/);
  await click(event('f4'));
  assert.equal(await sel('#result').inputValue(), originalResult);
  await sel('#label').fill('正在检查显卡');
  assert.match(await text(event('f4')), /正在检查显卡/);
  await sel('#end').fill('29');
  assert.match(await text('#liveEvidence'), /超出所属阶段/);
  await sel('#end').fill('24.862');
  await click('#save');
  assert.match(await text(event('f4')), /正在检查显卡/);
  await click('#undo');
  assert.match(await text(event('f4')), /查看显卡位置/);
  await click('#redo');
  assert.match(await text(event('f4')), /正在检查显卡/);
  await click(event('f4'));
  await sel('#result').selectOption(changedResult);
  await click('#save');
  await click(event('f2'));
  assert.match(await sel(event('f2')).getAttribute('class'), /liveEditing/);
  await click(event('f4'));
  assert.equal(await sel('#result').inputValue(), changedResult);
  assert.equal(await badge('f4'), '待复核');
  await click('#resultAt');
  assert.match(await text('#clock'), /24\.862/);
  assert.match(await text('#toast'), /结束时动作状态/);
  await sel('#criterion').fill('能看清显卡固定位置');
  await click('#confirm');
  assert.equal(await badge('f4'), '已复核');
  await click('#undo');
  assert.equal(await badge('f4'), '待复核');
  await click(event('f4'));
  // The normal annotation form is the only node editor. Its unfinished
  // values survive checking the dependency graph and a different video time.
  assert.equal(await sel('#tree').count(), 0);
  await sel('#criterion').fill('能看清显卡和挡板的固定位置');
  await click('.nodeProperties summary');
  await sel('#from').fill('5.1');
  await sel('#optional').check();
  await sel('#needsDialogue').check();
  await click('#dependencyMode');
  await seek(5.1);
  await click('#linkNodes');
  assert.match(await text('#toast'), /保存/);
  await click('#hierarchyMode');
  assert.equal(await sel('#criterion').inputValue(), '能看清显卡和挡板的固定位置');
  assert.equal(await sel('#from').inputValue(), '5.1');
  await click('#save');
  assert.equal(await sel(event('f4') + '.treeSelected').count(), 1);
  await click(event('f4'));
  assert.equal(await sel('#criterion').inputValue(), '能看清显卡和挡板的固定位置');
  assert.equal(await sel('#optional').isChecked(), true);
  assert.equal(await sel('#needsDialogue').isChecked(), true);
  assert.equal(await sel('#from').inputValue(), '5.1');
  await click('#back');
  await click('#undo');
  await seek(0.5);
  await click('#new');
  await sel('#label').fill('复核测试步骤');
  await sel('#criterion').fill('可见的对位结果');
  await click('[data-kind="coarse"]');
  assert.equal(await sel('#criterion').inputValue(), '可见的对位结果');
  await click('[data-kind="fine"]');
  assert.equal(await sel('#criterion').inputValue(), '可见的对位结果');
  handleDialog = (d) => d.dismiss();
  await click('[data-kind="qa"]');
  assert.equal(handleDialog, undefined);
  assert.equal(await sel('#criterion').inputValue(), '可见的对位结果');
  await sel('#start').fill('5.2');
  await sel('#end').fill('5.4');
  await sel('#parent').selectOption('c1');
  await sel('#evidence').fill('画面可见对位结果');
  await sel('#criterion').fill(' ');
  await click('#confirm');
  assert.match(await text('#toast'), /请先写完成标准/);
  await click('#save');
  await click('#evaluate');
  assert.equal(
    await sel('#dialog [data-flag]').filter({ hasText: '复核测试步骤 · 请先写完成标准' }).count(),
    1
  );
  await click('#dismiss');
  await click('#undo');
  await click('#hideTree');
  assert.equal(await sel('#liveTree').isVisible(), false);
  await click('#showTree');
  await click('#videos');
  await click('[data-video="3"]');
  await sel(event('F28')).waitFor();
  await p.waitForFunction(() => document.querySelector('#duration').textContent === '01:05.439');
  await seek(33.162);
  assert.match(await titleOf(gate('F29')), /1\/2/);
  assert.match(await text('.item.current'), /抬起拉杆/);
  await click('#dependencyMode');
  const capsuleInputs = '#liveBranches .wire[data-to="logic:F29:AND"]';
  assert.equal(await sel('#liveBranches .wire').count(), 18);
  assert.equal(await sel('#liveBranches .wire.cross').count(), 3);
  assert.equal(await sel(capsuleInputs).count(), 2);
  assert.equal(await sel(capsuleInputs + ' .wireHit').count(), 2);
  const left = await sel(event('F28')).boundingBox();
  const right = await sel(event('F26')).boundingBox();
  const join = await sel(gate('F29')).boundingBox();
  assert.equal(left.y, right.y);
  assert.ok(left.x < join.x && join.x < right.x);
  assert.ok(left.y + left.height < join.y);
  assert.ok(join.y + join.height < (await sel(event('F29')).boundingBox()).y);
  await click(gate('F29'));
  assert.equal(await sel('#liveBranches .wire.cross').count(), 3);
  assert.equal(await sel(capsuleInputs + '.trace').count(), 2);
  assert.equal(await sel('#liveEvidence .yes').count(), 1);
  await seek(34.4);
  assert.match(await titleOf(gate('F29')), /2\/2/);
  assert.equal(await sel('#liveEvidence .yes').count(), 2);
  assert.match(await titleOf(event('F29')), /可执行/);
  await click('#liveEvidence [data-configure]');
  assert.equal(await sel('#label').inputValue(), '放入胶囊');
  assert.equal(await sel('dialog[open]').count(), 0);
  await click('#back');
  await click('#hierarchyMode');
  await click('[data-fold="S_CAPSULE"]');
  assert.equal(await sel(event('F29')).count(), 0);
  assert.equal(await sel(capsuleInputs).count(), 0);
  await click('#dependencyMode');
  assert.equal(await sel('#liveBranches .wire.cross').count(), 3);
  assert.equal(await sel(capsuleInputs).count(), 2);
  await click('#hierarchyMode');
  await click('#followTree');
  await click('#followTree');
  await locate('[data-id="F29"]', 35.2);
  await sel('#list [data-id="F29"]').dblclick();
  assert.match(await sel(event('F29')).getAttribute('class'), /liveEditing/);
  await click('#back');
  await click('#videos');
  await click('[data-video="2"]');
  await sel(event('F9')).waitFor();
  await p.waitForFunction(() => document.querySelector('#duration').textContent === '00:32.332');
  await seek(12.701);
  assert.equal(await sel(event('F9') + ' .liveDot.invalid').count(), 1);
  assert.equal(await sel(event('F14') + ' .liveDot.blocked').count(), 1);
  await click('[data-live-time="14.777"]');
  assert.equal(await sel(event('F9') + ' .liveDot.done').count(), 1);
  assert.match(await titleOf(gate('F14')), /1\/2/);
  await seek(17.7);
  assert.match(await titleOf(gate('F14')), /2\/2/);
  await seek(12.45);
  await click('#play');
  await p.waitForFunction(() => document.querySelector('[data-live-event="F9"] .liveDot.invalid'));
  await click('#play');
  await click('#dependencyMode');
  assert.equal(await sel('#liveBranches .wire').count(), 7);
  assert.equal(await sel('#liveBranches .wire.cross').count(), 2);
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [900, 750],
    [810, 940],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    // A resize must reposition the real SVG endpoints, including on mobile.
    await p.waitForFunction(() => {
      if (document.querySelector('.work').classList.contains('paired') !== (innerWidth >= 1180)) return false;
      const tree = document.querySelector('#dependencyPane');
      const wire = tree.querySelector('.wire[data-from="F6"][data-to="F9"] .wireHit');
      if (!wire || tree.scrollWidth > tree.clientWidth + 1) return false;
      const source = tree.querySelector('[data-live-event="F6"]').getBoundingClientRect();
      const start = wire.getPointAtLength(0).matrixTransform(wire.getScreenCTM());
      return Math.abs(start.x - (source.left + source.width / 2)) < 1 && Math.abs(start.y - source.bottom) < 1;
    });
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
async function testVisual(browser, url) {
  const { example } = await import('./static/core.mjs');
  const d = example('gpu');
  const point = (x) => ({ type: 'point', x, y: 0.5 });
  d.author = 'Visual test';
  d.windows = [
    {
      id: 'W001',
      action: 'guide',
      start: 0,
      end: 5,
      targets: ['f1'],
      modes: ['point'],
      correction: '视觉测试',
      cue: point(0.2),
      frame: 1,
      cueTrack: [
        { time: 1, cue: point(0.2) },
        { time: 3, cue: point(0.8) },
        { time: 4, cue: null },
      ],
    },
  ];
  const p = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript((doc) => {
    const key = 'ovo:v1:gpu:' + doc.author;
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc));
    localStorage.setItem('ovo:last', JSON.stringify(['gpu', doc.author]));
  }, d);
  await p.goto(url);
  const sel = (s) => p.locator(s);
  await p.waitForFunction(() => {
    const v = document.querySelector('#player');
    return v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - 15.5) < 0.05;
  });
  async function reloadAtCurrentFrame() {
    const frame = await sel('#player').evaluate((v) => v.currentTime);
    const key = await sel('.visualKeys [aria-pressed=true]').getAttribute('data-key');
    await p.reload();
    await p.waitForFunction((t) => {
      const v = document.querySelector('#player');
      return v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - t) < 0.05;
    }, frame);
    assert.equal(await sel('.visualKeys [aria-pressed=true]').getAttribute('data-key'), key);
  }
  const seek = async (t) => {
    await sel('#player').evaluate((v, t) => {
      v.currentTime = t;
    }, t);
    await p.waitForFunction((t) => {
      const v = document.querySelector('#player');
      return !v.seeking && Math.abs(v.currentTime - t) < 0.05;
    }, t);
  };
  await seek(2);
  assert.equal(await sel('#overlay circle').count(), 0);
  await seek(1);
  const x = await sel('#overlay circle')
    .first()
    .evaluate((c) => +c.getAttribute('cx') / c.ownerSVGElement.clientWidth);
  assert.ok(Math.abs(x - 0.2) < 0.03, x);
  await seek(3.5);
  assert.equal(await sel('#overlay circle').count(), 0);
  await sel('[data-visual="W001"][data-key-time="3"]').click();
  assert.match(await sel('#side h2').innerText(), /编辑标注/);
  await sel('#drawVisualBox').click();
  const r = await sel('#overlay').boundingBox();
  await p.mouse.move(r.x + 0.25 * r.width, r.y + 0.3 * r.height);
  await p.mouse.down();
  await p.mouse.move(r.x + 0.55 * r.width, r.y + 0.65 * r.height, { steps: 4 });
  await p.mouse.up();
  assert.match(await sel('#side [data-key="3"]').innerText(), /矩形框/);
  assert.equal(await sel('#keyTime, #usePlayhead').count(), 0);
  for (const t of [0,2]) {
    await sel('[data-key="'+t+'"]').click();
    await sel('#hideVisualKey').click();
  }
  await sel('#reviewVisual').click();
  assert.equal(await sel('#side .meta').innerText(), '已复核');
  await reloadAtCurrentFrame();
  await sel('[data-visual="W001"][data-key-time="3"]').click();
  assert.equal(await sel('#side .meta').innerText(), '已复核');
  assert.equal(await sel('#overlay rect').count(), 1);
  await sel('#backToGuide').click();
  assert.equal(await sel('#guideText').inputValue(), '视觉测试');
  assert.equal(await sel('#guideFrame, [data-shape]').count(), 0);
  await sel('#trackEdit').click();
  assert.equal(await sel('#side [data-key]').count(), 5);
  await sel('#back').click();
  assert.equal(await sel('#label').inputValue(), '调整机箱位置');
  await sel('[data-linked-visual="W001"]').click();
  assert.match(await sel('[data-visual-parent="f1"]').innerText(), /调整机箱位置/);
  await sel('#back').click();
  await sel('#newVisual').click();
  await sel('#visualStart').fill('4');
  await sel('#createVisual').click();
  assert.match(await sel('#toast').innerText(), /有效时段/);
  await sel('#visualStart').fill('5.2');
  await sel('#visualEnd').fill('6.6');
  await sel('#createVisual').click();
  assert.deepEqual(await sel('#side [data-key]').evaluateAll((keys) => keys.map((k) => k.dataset.key)), ['5.2', '6.2']);
  await sel('#drawVisualPoint').click();
  const pointBox = await sel('#overlay').boundingBox();
  await p.mouse.click(pointBox.x + pointBox.width * 0.45, pointBox.y + pointBox.height * 0.5);
  assert.match(await sel('[data-key="5.2"]').innerText(), /点/);
  assert.equal(await sel('[data-key="6.2"]').getAttribute('aria-pressed'), 'true');
  await sel('#reviewVisual').click();
  assert.match(await sel('#toast').innerText(), /请标完每一秒/);
  await sel('#saveVisual').click();
  await reloadAtCurrentFrame();
  await sel('#hierarchyPane [data-live-event="f1"]').click();
  const manual = sel('[data-linked-visual]').filter({ hasText: '00:05.200' });
  await manual.click();
  assert.match(await sel('[data-key="6.2"]').innerText(), /待标注/);
  assert.equal(await sel('[data-key="6.2"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await sel('#overlay circle').count(), 0);
  await sel('[data-key="6.2"]').click();
  await sel('#hideVisualKey').click();
  await sel('#reviewVisual').click();
  await sel('#back').click();
  assert.match(await manual.innerText(), /已复核/);
  assert.deepEqual(errors, []);
  await p.close();
  console.log('Visual track playback and review passed', url);
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const arg = process.argv[2] || 'http://127.0.0.1:8765/';
    const url = /^(https?|file):/.test(arg) ? arg : pathToFileURL(resolve(arg)).href;
    const previous = new URL(url);
    previous.searchParams.set('review', '1');
    await test(browser, previous.href);
    await testVisual(browser, previous.href);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
