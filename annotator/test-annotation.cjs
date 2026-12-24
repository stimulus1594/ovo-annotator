// A fresh local profile, a ZIP assembled from the bundled video and no model calls.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { chromium } = require('playwright');

async function test(page) {
  const url = process.argv[2] || 'http://127.0.0.1:8765/';
  const { makeZip } = await import('./static/case-files.mjs');
  const video = await readFile(join(__dirname, 'cases/coffee.mp4'));
  const pcm = Buffer.alloc(44 + 32000);
  pcm.write('RIFF'); pcm.write('WAVEfmt ', 8); pcm.write('data', 36);
  for (const [offset, value] of [[4,pcm.length-8],[16,16],[24,16000],[28,32000],[40,32000]])
    pcm.writeUInt32LE(value, offset);
  for (const [offset, value] of [[20,1],[22,1],[32,2],[34,16]]) pcm.writeUInt16LE(value, offset);
  const bytes = await makeZip([
    ['已完成/胶囊咖啡/示例.mp4', video],
    ['已完成/胶囊咖啡/人声.wav', pcm],
    ['已完成/胶囊咖啡/豆包声.wav', pcm],
  ]).arrayBuffer();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { errors.push(d.message()); d.dismiss(); });
  const sel = s => page.locator(s);
  const click = s => sel(s).click();
  const fill = (s, value) => sel('#' + s).fill(String(value));
  const card = '#caseList [data-current=true]';
  const status = () => sel(card).getAttribute('data-status');
  const doc = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('ovo:v1:' + JSON.parse(localStorage.getItem('ovo:last')).join(':'))));
  page.setDefaultTimeout(5500);
  if (url.startsWith('file:')) await page.context().setOffline(true);
  await page.goto(url);
  await sel('#liveTree .liveStep').first().waitFor();
  assert.ok(await sel('#showCases').isVisible());
  assert.ok(await sel('#casePanel').isVisible());
  assert.ok(await sel('#caseList [data-library]').count() >= 4);
  await click('#hideCases');
  assert.equal(await sel('#casePanel').isVisible(), false);
  assert.ok(await sel('#dependencyPane').isVisible());
  await click('#showCases');
  await sel('#casePanel').waitFor();
  // Neither a selection nor playback should be needed to see an existing link.
  const { example } = await import('./static/core.mjs');
  const { dependencyGraph } = await import('./static/behavior.mjs');
  for (const [index, sample, step] of [[3, 'coffee', 'F17'], [2, 'printer', 'F14']]) {
    await click('#caseList [data-library="' + index + '"]');
    const node = '[data-live-event="' + step + '"]';
    await sel('#hierarchyPane ' + node).waitFor();
    await sel('#dependencyPane ' + node).waitFor();
    const expected = dependencyGraph(example(sample), 0).edges.map(e => [e.from, e.to]).sort();
    const edges = () => sel('#liveBranches .wire').evaluateAll(lines =>
      lines.map(el => [el.dataset.from, el.dataset.to]).sort());
    assert.equal(await sel('.treeModes').isVisible(), false);
    assert.equal(await sel('.verticalGraph').count(), 1);
    assert.deepEqual(await edges(), expected);
    await click('#list [data-id="' + step + '"]');
    assert.deepEqual(await edges(), expected);
    await click('#dependencyPane ' + node);
    assert.equal(await sel('#hierarchyPane ' + node + '.treeSelected').count(), 1);
    assert.deepEqual(await edges(), expected);
    assert.ok(await sel('#liveBranches .wire.cross.trace').count() > 0);
    assert.equal(await sel('#label').count(), 0);
    assert.equal(await sel('.liveChildren ' + node).count(), 1);
    assert.equal(await sel('#hierarchyPane .flowLines').count(), 0);
    assert.deepEqual(await edges(), expected);
    await click('#hierarchyPane ' + node);
    assert.equal(await sel('#dependencyPane ' + node).getAttribute('aria-pressed'), 'true');
    await click('#back');
  }
  await sel('#zipInput').setInputFiles({
    name: '示例.zip', mimeType: 'application/zip', buffer: Buffer.from(bytes),
  });
  await sel(card).waitFor();
  await page.waitForFunction(() => document.querySelector('#player').readyState >= 2);
  assert.equal(await status(), 'empty');
  assert.equal(await sel('#caseList .localCase').count(), 0);
  assert.ok(await sel('#caseStats').isVisible());
  await click('#hideCases');
  assert.ok(await sel('#showCases').isVisible());
  await click('#showCases');
  await sel(card).waitFor();
  assert.ok(await sel('#dependencyPane').isVisible() && await sel('#hierarchyPane').isVisible());
  for (const s of ['#workModes', '#evaluate', '#auditTabs', '#deskBody', '.guideBar'])
    assert.equal(await sel(s).isVisible(), false, s);
  assert.doesNotMatch(await sel('body').innerText(), /评测|逐项审核|案例核对|八项能力|待审|标注质检/);
  await sel(card + ' [data-missing]').filter({ hasText: '任务目标' }).click();
  await fill('goal', '将胶囊放入咖啡机');
  await click('#setGoal');
  assert.equal(await status(), 'partial');
  async function add(kind, label, start, end) {
    await click('[data-tab="' + kind + '"]');
    await click('#new');
    await fill('start', start);
    await fill('end', end);
    await fill('label', label);
    await fill('criterion', label + '完成');
    await fill('evidence', '画面中能看到' + label);
    if (kind === 'fine') await sel('#parent').selectOption({ index: 1 });
    await click('#confirm');
    await sel('#list').waitFor();
  }
  await add('coarse', '装入胶囊', 0, 50);
  await add('fine', '抬起拉杆', 32, 34);
  await add('fine', '放入胶囊', 35, 36);
  assert.equal(await status(), 'done');
  const [first, last] = (await doc()).events.filter(e => e.kind === 'fine');
  const node = id => '#dependencyPane [data-live-event="' + id + '"]';
  await click('#linkNodes');
  await click(node(first.id));
  await click(node(last.id));
  assert.equal(await sel('.flowLines .wire').count(), 1);
  assert.equal(await sel('.ruleProgress, [data-rule="review"]').count(), 0);
  assert.equal(await status(), 'partial');
  await click(card + ' [data-missing]');
  assert.equal(await sel('#label').inputValue(), '放入胶囊');
  await click('#confirm');
  assert.equal(await status(), 'done');
  await click('#addGuide');
  await fill('guideText', '把胶囊放进仓内');
  await fill('guideReason', '胶囊已对准入口');
  await fill('guideStop', '胶囊已进入');
  await sel('#guideTargets input').last().check();
  await click('#confirm');
  await sel('#list').waitFor();
  assert.equal(await status(), 'done');
  assert.equal((await doc()).windows.length, 1);
  const linked = await doc();
  const guide = linked.windows[0];
  assert.deepEqual(guide.targets,[last.id]);
  await click(node(last.id));
  await click('#deleteNode');
  await sel('#replacementStep').waitFor();
  assert.match(await sel('#nodeOperation').innerText(), /把胶囊放进仓内/);
  assert.equal(await sel('#nodeOperation [data-show-window]').count(),1);
  assert.equal(await sel('#replacementStep option[value="' + last.id + '"]').count(),0);
  if (process.env.OVO_SHOT) await sel('#nodeOperation').screenshot({path:process.env.OVO_SHOT});
  await click('[data-show-window]');
  await page.waitForFunction(t=>Math.abs(document.querySelector('#player').currentTime-t)<0.05,guide.start);
  await click('[data-node-action=cancel]');
  assert.deepEqual(await doc(),linked);
  await click(node(last.id));
  await click('#deleteNode');
  await click('[data-node-action=apply]');
  const detached = await doc();
  assert.equal(detached.events.some(e=>e.id===last.id),false);
  assert.deepEqual(detached.windows[0],{...guide,targets:[],promptDraft:true});
  assert.equal(await status(),'partial');
  await click('#undo');
  assert.deepEqual((await doc()).events,linked.events);
  assert.deepEqual((await doc()).windows,linked.windows);
  assert.equal(await status(),'done');
  await click('[data-tab=fine]');
  await sel('#list [data-id="' + last.id + '"]').dblclick();
  await click('#hideTree');
  await click('#remove');
  await sel('#replacementStep').selectOption(first.id);
  await click('[data-node-action=apply]');
  assert.deepEqual((await doc()).windows[0].targets,[first.id]);
  assert.equal((await doc()).windows[0].correction,guide.correction);
  await click('#undo');
  assert.deepEqual((await doc()).windows,linked.windows);
  assert.equal(await status(),'done');
  await click('[data-tab=fine]');
  const item = '#list [data-id="' + last.id + '"]';
  await click(item);
  assert.equal(await sel('#label').count(), 0);
  await sel(item).dblclick();
  await click('#newVisual');
  await click('#createVisual');
  await click('#hideVisualKey');
  await click('#reviewVisual');
  await click('#back');
  if (await sel('#back').count()) await click('#back');
  assert.equal((await doc()).windows.filter(w => w.visualOnly && w.visualReviewed).length, 1);
  assert.equal(await status(), 'done');
  await click('#export');
  assert.doesNotMatch(await sel('#dialog').innerText(), /核对|审核|评测/);
  const download = page.waitForEvent('download');
  await click('#jsonl');
  const data = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  assert.equal(data.events.length, 3);
  assert.deepEqual(data.dependencyGraph.edges, [{ from: first.id, to: last.id }]);
  assert.equal(data.windows.length, 2);
  const saved = await doc();
  await page.reload();
  await sel('.flowLines .wire').waitFor();
  assert.ok(await sel('#hierarchyPane').isVisible() && await sel('#dependencyPane').isVisible());
  assert.equal(await status(), 'done');
  assert.deepEqual(await doc(), saved);
  assert.equal(await sel('#workModes').isVisible(), false);
  for (const width of [2560, 1920, 1540, 1440, 1250, 1180, 1024, 390]) {
    await page.setViewportSize({ width, height: 850 });
    if (width < 1180) {
      await sel('#dependencyMode').waitFor();
      await click('#dependencyMode');
      assert.equal(await sel('#hierarchyPane').isVisible(), false);
    } else {
      await sel('#hierarchyPane').waitFor();
      await sel('#dependencyPane').waitFor();
      const [tree, graph, video, side] = await Promise.all(
        ['#hierarchyPane','#dependencyPane','#viewer','#side'].map(q => sel(q).boundingBox()));
      const catalog = await sel('#casePanel').boundingBox();
      assert.ok(catalog && catalog.width > 155 && catalog.height > 140);
      assert.ok(catalog.x + catalog.width <= tree.x + 1 || catalog.y + catalog.height <= tree.y + 1);
      assert.equal(tree.y, graph.y);
      assert.ok(tree.x + tree.width <= graph.x + 1 && graph.x + graph.width <= video.x + 1);
      assert.ok(video.x + video.width <= side.x + 1 && video.width > 385);
      assert.ok(await sel('main').evaluate(el => el.clientWidth >= innerWidth - 25));
    }
    // The diagram is repositioned by ResizeObserver after the grid reflows.
    await page.waitForFunction(() => {
      const graph = document.querySelector('.verticalGraph');
      return graph && graph.clientWidth === graph.parentElement.clientWidth - 4;
    });
    const fits = await page.evaluate(() => ['#liveBranches', '#side', '.filters', '.listActions', '.liveTree .head', '#nodeActions'].every(s => {
      const el = document.querySelector(s);
      return el.scrollWidth <= el.clientWidth + 1;
    }));
    assert.ok(fits, 'no horizontal overflow at width ' + width);
  }
  await page.setViewportSize({width:1440, height:890});
  await click('#videos');
  await click('[data-video="0"]');
  await page.waitForFunction(() => document.querySelector('#title').innerText !== 'C001');
  await page.reload();
  await click('#restoreCatalog');
  await sel(card).waitFor();
  assert.equal(await status(), 'done');
  assert.equal(await sel('#title').innerText(), 'C001');
  assert.deepEqual(await doc(), saved);
  assert.deepEqual(errors, []);
  console.log('Annotation-only ZIP, progress, linking, guidance, visual, export and resume passed', url);
}
(async () => {
  const b = await chromium.launch({ headless: true, channel: 'chrome' });
  const p = await b.newPage({ viewport: { width: 1440, height: 890 } });
  try {
    await test(p);
  } catch (e) {
    console.error(await p.locator('#toast').textContent(), await p.locator('#side').innerText());
    throw e;
  } finally {
    await b.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
