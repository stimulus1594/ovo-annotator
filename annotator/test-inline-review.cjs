// Run with Playwright and installed Chrome. Only the built-in coffee video is used.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { chromium } = require('playwright');

async function test(p) {
  const { makeZip } = await import('./static/case-files.mjs');
  const { example } = await import('./static/core.mjs');
  const { createHash } = require('node:crypto');
  const video = await readFile(join(__dirname, 'cases/coffee.mp4'));
  const bytes = await makeZip([['已完成/桌面核验/示例.mp4', video]]).arrayBuffer();
  const doc = example('coffee');
  const sha = createHash('sha256').update(video).digest('hex');
  doc.astra = {
    initial: '准备胶囊',
    details: {
      events: [{ event_id: 'V001', frame_pts_s: 27, step_ids: ['F26'], observation: '看见胶囊' }],
      revisions: [
        { time_s: 12, change: '正确的条目', reason: '画面' },
        { time_s: 23, change: '需要核对的条目', reason: '画面', evidence_ids: ['V001'] },
      ],
    },
  };
  for (const event of doc.events)
    if (event.kind === 'fine' && event.gates?.length) event.rationale = ['前置步骤提供必要条件'];
  doc.dialogues = [{
    id: 'U007', role: '操作者', start: 24, end: 25.4,
    text: '这一颗胶囊应该从哪里放进去，需要先把这个拉杆提起来吗？',
  }];
  for (let n = 2; n <= 32; n++)
    doc.astra.details.events.push({
      event_id: 'V' + String(n).padStart(3, '0'),
      frame_pts_s: n === 31 ? 37 : n,
      observation: '右手拿取银色包装的胶囊，另一只手放在水箱旁。',
    });
  Object.assign(doc.windows.find((w) => w.id === 'wait2'), {
    startEvidence: ['LU007', 'V001', 'old_ref'], endEvidence: ['V031'], legacyField: '保留原有内容',
  });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (dialog) => {
    if (dialog.type() === 'beforeunload') return dialog.accept();
    errors.push(dialog.message());
    dialog.dismiss();
  });
  const sel = (s) => p.locator(s);
  const click = (s) => sel(s).click();
  const value = (s) => sel(s).inputValue();
  const fill = (s, v) => sel(s).fill(v);
  const current = () => sel('#player').evaluate((v) => v.currentTime);
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('ovo:v1:' + JSON.parse(localStorage.getItem('ovo:last')).join(':'))));
  p.setDefaultTimeout(5500);
  const url = new URL(process.argv[2] || 'http://127.0.0.1:8765/');
  url.searchParams.set('review', '1');
  await p.goto(url.href);
  await sel('#liveBranches .liveStep').first().waitFor();
  const upload = () => sel('#zipInput').setInputFiles({
    name: 'example.zip', mimeType: 'application/zip', buffer: Buffer.from(bytes),
  });
  await upload();
  await sel('#astraCheck').waitFor();
  await p.waitForFunction(() => document.querySelector('#player').readyState >= 2);
  const seed = await read();
  assert.equal(seed.video.sha256, sha);
  doc.video = seed.video;
  doc.author = seed.author;
  await p.evaluate((d) => {
    localStorage.setItem('ovo:v1:' + d.video.id + ':' + d.author, JSON.stringify(d));
  }, doc);
  await upload();
  await sel('[data-live-event="F29"]').first().waitFor();
  await sel('#caseList [data-current=true]').waitFor();
  await p.waitForFunction(() => document.querySelector('#player').readyState >= 2);
  await click('#astraCheck');
  assert.equal(await sel('dialog[open]').count(), 0);
  assert.equal(await value('#initial'), '准备胶囊');
  assert.equal(await sel('#online, #safe').count(), 0);
  await click('#evaluate');
  assert.match(await sel('#dialog h2').innerText(), /标注质检/);
  await click('#previewDependencies');
  await sel('#flowPane').waitFor();
  assert.equal(await sel('#dialog [data-lab]:visible').count(), 0);
  await click('#dismiss');
  assert.equal(await value('#initial'), '准备胶囊');
  await click('#evaluate');
  await click('#checkItems');
  assert.equal(await sel('.capGrid [data-cap]').count(), 8);
  await click('#astraCheck');
  await click('.caseNeeds summary');
  await sel('#deskBody [data-need]').filter({ hasText: '音画同步依据' }).click();
  assert.equal(await sel('#syncNote:focus').count(), 1);
  await fill('#syncNote', '核对同步');
  await click('#next');
  await click('#bars [data-block="F28"]');
  assert.equal(Math.round((await current()) * 1000), 33162);
  await click('#astraAudit');
  assert.equal(await sel('#astraCheck').getAttribute('aria-pressed'), 'true');
  assert.equal(await value('#syncNote'), '核对同步');
  await click('#saveCheck');
  assert.equal((await read()).astra.syncNote, '核对同步');
  assert.equal(await sel('#saveCheck').count(), 1);
  await click('.caseNeeds summary');
  await sel('#deskBody [data-need]').filter({ hasText: '修订 · 证据晚于判断时间' }).click();
  assert.equal(await value('#au_change'), '需要核对的条目');
  assert.equal(Math.round((await current()) * 1000), 23000);
  await click('[data-page=check]');
  await click('.caseNeeds summary');
  await sel('#deskBody [data-need]').filter({ hasText: '豆包转写' }).click();
  assert.equal(await value('#au_role'), '豆包');
  await fill('#au_text', '请放入胶囊');
  await fill('#au_start', '2');
  await fill('#au_end', '4');
  await click('#auSave');
  assert.equal((await read()).dialogues.length, 2);
  await click('#auListen');
  await p.waitForFunction(() => !document.querySelector('#player').paused);
  await click('#play');
  assert.ok((await current()) >= 2);
  await click('#astraAudit');
  await sel('#auditTabs').selectOption('dialogue');
  assert.equal(await value('#au_text'), '请放入胶囊');
  await fill('#au_text', '请放入一颗胶囊');
  await click('#auPass');
  assert.equal((await read()).dialogues.length, 2);
  await sel('#auditTabs').selectOption('dialogue');
  assert.equal(await value('#au_text'), '请放入一颗胶囊');
  await sel('#auditTabs').selectOption('plan');
  await sel('[data-entry]').filter({ hasText: '放入胶囊' }).first().click();
  assert.equal(await value('#au_label'), '放入胶囊');
  assert.equal(Math.round((await current()) * 1000), 35200);
  await click('#auNext');
  assert.ok(Math.abs((await current()) - 35.233) < .003);
  await click('#auJump');
  assert.equal(Math.round((await current()) * 1000), 35200);
  await fill('#au_label', '临时');
  await click('#pagePending button');
  assert.equal(await value('#au_label'), '放入胶囊');
  await sel('#auditTabs').selectOption('guidance');
  assert.equal(await value('#auditTabs'), 'guidance');
  const beforeGap = await read();
  await sel('[data-hole]').first().click();
  assert.equal(await sel('.auditEntries .active').count(), 0);
  assert.equal(await value('#au_reason'), '');
  await sel('#au_action').selectOption('wait');
  await fill('#au_reason', '观察步骤进展');
  await click('#auSave');
  const afterGap = await read();
  assert.equal(afterGap.windows.length, beforeGap.windows.length + 1);
  for (const w of beforeGap.windows)
    assert.deepEqual(afterGap.windows.find((x) => w.id === x.id), w);
  assert.equal(await sel('video').count(), 1);
  assert.equal(await sel('dialog[open]').count(), 0);
  await click('[data-page=check]');
  await sel('#dependencyPane .verticalStep').first().waitFor();
  const step = (id) => '#dependencyPane [data-live-event="' + id + '"]';
  const gate = (id) => '#dependencyPane [data-live-gate="logic:F29:' + id + '"]';
  const action = (key) => click('#liveEvidence [data-rule="' + key + '"]');
  const between = (from, to) => '#liveBranches [data-from="' + from + '"][data-to="' + to + '"]';
  await click(step('F29'));
  assert.equal(Math.round((await current()) * 1000), 35200);
  assert.equal(await sel('#caseGoal').count(), 1);
  await click(gate('AND'));
  await action('toggle');
  await action('cancel');
  assert.equal(await sel(gate('AND')).count(), 1);
  await action('toggle');
  await action('save');
  await sel(gate('OR:1')).waitFor();
  await click(gate('OR:1'));
  await click('#linkNodes');
  await click(step('F10'));
  await click(gate('OR:1'));
  const target = async () => (await read()).events.find((x) => x.id === 'F29');
  assert.deepEqual((await target()).gates, [['F28', 'F26', 'F10']]);
  await click(between('F26', 'logic:F29:OR:1'));
  await click('#deleteNode');
  await click('[data-node-action=apply]');
  assert.deepEqual((await target()).gates, [['F28', 'F10']]);
  await click('#linkNodes');
  await click(step('F33'));
  await click(step('F29'));
  assert.match(await sel('#toast').innerText(), /循环/);
  await click('[data-node-action=cancel]');
  await action('review');
  await fill('#liveEvidence [data-reason]', '有任一种上游结果就可以开始');
  await fill('#liveEvidence [data-note]', '核对完成');
  await action('pass');
  assert.equal((await read()).astra.reviews['rules:F29'].status, '通过');
  assert.equal((await read()).astra.reviews['rules:F29'].note, '核对完成');
  assert.equal(await sel(step('F29')).getAttribute('data-rule-status'), '通过');
  assert.equal(await sel(step('F33')).getAttribute('aria-pressed'), 'true');
  assert.equal(Math.round((await current()) * 1000), 40100);
  assert.equal(await value('#liveEvidence [data-note]'), '');
  assert.equal(await sel('dialog[open]').count(), 0);
  await click('#undo');
  assert.equal((await read()).astra.reviews['rules:F29'].status, '已修改');
  await click('#redo');
  assert.equal((await read()).astra.reviews['rules:F29'].status, '通过');
  await click(gate('OR:1'));
  await action('toggle');
  await action('save');
  assert.deepEqual((await target()).gates, [['F28'], ['F10']]);
  assert.equal(await sel('dialog[open]').count(), 0);
  await click('#astraAudit');
  await sel('#auditTabs').selectOption('rules');
  await sel('[data-entry]').filter({ hasText: '放入胶囊' }).first().click();
  assert.equal(await value('#au_note'), '核对完成');
  await click('[data-ver="0"]');
  await fill('#au_time', '34');
  await click('#auPass');
  assert.equal(await value('#au_time'), '34'); // Missing reason must not advance.
  assert.match(await sel('.auditEntries .active').innerText(), /放入胶囊/);
  await fill('#au_reason', '在此时确认前置');
  await click('#auPass');
  assert.equal((await read()).astra.reviews['rules:F29@34'].status, '通过');
  assert.match(await sel('.auditEntries .active').innerText(), /合上拉杆/);
  assert.equal(await sel(step('F33')).getAttribute('aria-pressed'), 'true');
  assert.equal(Math.round((await current()) * 1000), 40100);
  assert.equal((await read()).astra.reviews['rules:F29'].status, '已修改');
  await click(step('F29'));
  assert.equal(await sel(step('F29')).getAttribute('data-rule-status'), '通过');
  await action('review');
  await fill('#liveEvidence [data-note]', '需要核对另一版本');
  await action('revise');
  assert.equal((await read()).astra.reviews['rules:F29@34'].status, '需修订');
  await click('#astraCheck');
  await click('.caseNeeds summary');
  await sel('#deskBody [data-need]').filter({ hasText: '条需修订' }).click();
  assert.equal(await value('#au_note'), '需要核对另一版本');
  assert.equal(await value('#au_time'), '34');
  await click('#auPass');
  assert.equal(await sel(step('F33')).getAttribute('aria-pressed'), 'true');
  await action('review');
  await action('pass');
  assert.equal(await sel(step('F40')).getAttribute('aria-pressed'), 'true');
  assert.equal(await value('#au_note'), '');
  assert.match(await sel('.auditEntries .active').innerText(), /46.1s/);
  // Stay in review mode through the end and wrap to any earlier pending rows.
  const count = doc.events.filter((e) => e.kind === 'fine').length;
  for (let i = 1; i < count; i++) await action('pass');
  assert.match(await sel('#toast').innerText(), /全部审核通过/);
  assert.equal(await sel(step('F29')).getAttribute('aria-pressed'), 'true');
  assert.equal(await sel('#liveEvidence [data-rule=next]').count(), 0);
  const results = Object.entries((await read()).astra.reviews).filter(([key]) => key.startsWith('rules:'));
  assert.equal(results.length, count + 1);
  assert.ok(results.every(([, review]) => review.status === '通过'));
  await click('#auOverview');
  const dependencyCard = sel('[data-cap="rules"]');
  assert.match(await dependencyCard.innerText(), /已具备/);
  assert.ok((await dependencyCard.innerText()).includes((count + 1) + '/' + (count + 1)));
  assert.equal((await read()).astra.review, false);
  await click('[data-page=list]');
  // Dense older drafts keep the same references, author, active row and video time.
  await click('#astraAudit');
  await sel('#auditTabs').selectOption('guidance');
  await sel('[data-entry]').filter({ hasText: '正常抬杆时等待' }).click();
  const legacy = await read();
  const checked = (name) => sel('.p_' + name + ':checked').evaluateAll((els) => els.map((el) => el.value));
  const beginCards = '[data-proof=begin]';
  const endCards = '[data-proof=finish]';
  assert.deepEqual(await checked('begin'), ['LU007', 'V001', 'old_ref']);
  assert.deepEqual(await checked('finish'), ['V031']);
  assert.match(await sel(beginCards).innerText(), /原编号/);
  assert.match(await sel(endCards).innerText(), /晚于结束时间/);
  assert.equal(await sel('.p_begin[value="LA001"]').count(), 0);
  assert.equal(await sel('#side [data-page]').count(), 0);
  assert.deepEqual(await sel('#workModes button').allTextContents(), ['标注', '案例核对', '逐项审核']);
  for (const width of [1024, 1440]) {
    await p.setViewportSize({ width, height: 880 });
    const rect = await sel(beginCards + ' .proofText').first().boundingBox();
    assert.ok(rect.width > 205 && rect.height > 28);
    assert.ok(await sel('#auditBody').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    assert.ok(await sel('#workModes').evaluate((el) => el.getBoundingClientRect().bottom <
      document.querySelector('#side').getBoundingClientRect().top));
  }
  await click('[data-picker=begin]');
  await fill(beginCards + ' input[type=search]', 'V012');
  assert.equal(await sel(beginCards + ' .proofRow:visible').count(), 1);
  assert.equal(await sel('#pagePending').isVisible(), false);
  await click(beginCards + ' .proofTime:visible');
  assert.equal(Math.round((await current()) * 1000), 12000);
  assert.deepEqual(await checked('begin'), ['LU007', 'V001', 'old_ref']);
  await click('#astraCheck');
  await click('#astraList');
  await click('#astraAudit');
  assert.equal(await value('#auditTabs'), 'guidance');
  assert.equal(await value('#au_start'), '32.933');
  assert.equal(Math.round((await current()) * 1000), 12000);
  assert.deepEqual(await read(), legacy);
  await click('[data-picker=begin]');
  await fill(beginCards + ' input[type=search]', 'V012');
  await sel('.p_begin[value=V012]').check();
  assert.equal(await sel('#pagePending').isVisible(), true);
  await click('#auSave');
  const saved = await read();
  const win = saved.windows.find((w) => w.id === 'wait2');
  assert.deepEqual(win.startEvidence, ['LU007', 'V001', 'old_ref', 'V012']);
  assert.deepEqual(win.endEvidence, ['V031']);
  assert.equal(win.legacyField, '保留原有内容');
  assert.deepEqual(saved.events, legacy.events);
  assert.deepEqual(saved.dialogues, legacy.dialogues);
  assert.deepEqual(saved.windows.filter((w) => w.id !== 'wait2'),
    legacy.windows.filter((w) => w.id !== 'wait2'));
  await click('[data-proof=finish] .proofTime:visible');
  assert.equal(Math.round((await current()) * 1000), 37000);
  // A true reload, without selecting the source or seeding the draft again.
  await p.reload();
  await sel('#auditTabs').waitFor();
  assert.equal(await value('#auditTabs'), 'guidance');
  assert.equal(await sel('#astraAudit').getAttribute('aria-pressed'), 'true');
  assert.equal(await value('#au_start'), '32.933');
  assert.equal(Math.round((await current()) * 1000), 37000);
  assert.deepEqual(await checked('begin'), win.startEvidence);
  assert.deepEqual(await checked('finish'), win.endEvidence);
  assert.deepEqual(await read(), saved);
  await fill('#au_note', '临时审核意见');
  await click('[data-picker=finish]');
  await sel('.p_finish[value=V031]').uncheck();
  await p.reload();
  await sel('#pagePending').waitFor();
  assert.equal(await value('#au_note'), '临时审核意见');
  assert.deepEqual(await checked('finish'), []);
  assert.deepEqual(await read(), saved);
  await click('#pagePending button');
  assert.deepEqual(await checked('finish'), win.endEvidence);
  await click('#auOverview');
  assert.match(await dependencyCard.innerText(), /已具备/);

  // Run an entire review in the UI, including the auto-generated state at
  // the exact video boundary. No case-level approvals are preselected.
  const { reviewedCase } = await import('./coverage-fixture.mjs');
  const fresh = { ...seed, ...reviewedCase(), video: seed.video, author: seed.author };
  for (const row of fresh.events) {
    if (row.end === 10) row.end = seed.video.duration;
    row.reviewed = false;
  }
  fresh.windows.at(-1).end = seed.video.duration;
  fresh.astra.reviews = {};
  await p.evaluate((d) => {
    localStorage.setItem('ovo:v1:' + d.video.id + ':' + d.author, JSON.stringify(d));
  }, fresh);
  await p.reload();
  await sel('#auditTabs').waitFor();
  for (const [tab, count] of [
    ['plan', 3], ['rules', 2], ['states', 6], ['deviation', 1], ['guidance', 3], ['evidence', 4],
  ]) {
    await sel('#auditTabs').selectOption(tab);
    assert.equal(await sel('.auditEntries [data-entry]').count(), count, tab);
    for (let i = 0; i < count; i++) {
      await click('[data-entry="' + i + '"]');
      await click('#auPass');
      const rows = Object.entries((await read()).astra.reviews).filter(([key]) => key.startsWith(tab + ':'));
      assert.equal(rows.filter(([, r]) => r.status === '通过').length, i + 1, tab + ' ' + i);
    }
  }
  await click('#auOverview');
  assert.equal(await sel('.capGrid .is-done').count(), 8, await sel('.capGrid').innerText());
  const result = await read();
  assert.equal(result.astra.review, false);
  assert.equal(result.astra.guideReview, false);
  assert.deepEqual(result.events.map((e) => e.changes), fresh.events.map((e) => e.changes));
  assert.deepEqual(result.windows, fresh.windows);
  await click('#astraCheck');
  assert.equal(await sel('#review').isChecked(), false);
  assert.equal(await sel('#guideReview').isChecked(), false);
  await click('#astraAudit');
  await sel('#auditTabs').selectOption('states');
  await click('[data-entry="5"]');
  await click('#auRevise');
  await click('#auOverview');
  assert.equal(await sel('.capGrid .is-partial').count(), 2, await sel('.capGrid').innerText());
  await click('[data-number="4"]');
  assert.equal(await value('#auditTabs'), 'states');
  assert.equal(await value('#au_time'), String(seed.video.duration));
  await click('#auPass');
  await click('#auOverview');
  assert.equal(await sel('.capGrid .is-done').count(), 8);
  await click('#astraCheck');
  const confirmed = await read();
  await fill('#comparison', '未保存的补充对照');
  await p.reload();
  await sel('#pagePending').waitFor();
  assert.equal(await value('#comparison'), '未保存的补充对照');
  assert.deepEqual(await read(), confirmed);
  await click('#pagePending button');
  await click('#astraList');
  await sel('#list [data-id="F01"]').dblclick();
  await fill('#label', '水箱重放到位（草稿）');
  await p.reload();
  await sel('#label').waitFor();
  assert.equal(await value('#label'), '水箱重放到位（草稿）');
  assert.deepEqual(await read(), confirmed);
  await click('#save');
  assert.equal((await read()).events.find((e) => e.id === 'F01').label, '水箱重放到位（草稿）');
  assert.deepEqual(errors, []);
  console.log('All eight checks, timeline, case review, draft and evidence resumption passed');
}

(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await b.newPage({ viewport: { width: 1440, height: 880 } });
  try {
    await test(p);
  } catch (error) {
    console.error(await p.locator('#toast').textContent());
    throw error;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
