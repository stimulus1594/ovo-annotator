import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, readDoc } from './static/core.mjs';
import { guideRows, makeGuide, editGuidance, cueVisible, promptIssues } from './static/guidance.mjs';
import { toAstra, importCase, exportCase } from './static/astra-format.mjs';
import { zipEntries, makeZip } from './static/case-files.mjs';
import { progress } from './static/progress.mjs';

const video = {
  title: 'C001',
  id: 'x',
  offset: 0,
  sha256: 'source',
  duration: 12,
  astra: true,
  tracks: {},
  width: 3840,
  height: 2160,
};
function example() {
  const doc = blank(video, '测试');
  doc.goal = '检查设备';
  doc.events = ['S01', 'F01'].map((id, i) => ({
    id,
    kind: i ? 'fine' : 'coarse',
    start: 0,
    end: 11,
    parent: i ? 'S01' : '',
    reviewed: true,
    criterion: '读数出现',
    label: '确认读数',
    evidence: '显示面板',
  }));
  doc.windows = [
    {
      id: 'W01',
      start: 0,
      end: 12,
      action: 'wait',
      reason: '自然操作',
      startEvidence: ['oldA'],
      endEvidence: ['oldB'],
    },
  ];
  return doc;
}
function promptFor(doc) {
  return {
    ...makeGuide(doc, [2, 6], 2),
    modes: ['text', 'voice', 'arrow'],
    preferred: '语音＋箭头',
    voiceText: '请看这里',
    correction: '查看读数',
    cue: { type: 'arrow', role: 'locate', x: 0.1, y: 0.2, x2: 0.4, y2: 0.6, color: '#3089ee', width: 4 },
    frame: 2.5,
    displayEnd: 4,
    reason: '目标明确',
    stopWhen: '读取完成',
    direction: '指向屏幕',
  };
}
test('a guide can split an existing negative interval while preserving both outside portions', () => {
  const d = example(),
    original = structuredClone(d),
    w = promptFor(d);
  const { next, affected } = editGuidance(d, w, { confirmed: true });
  assert.equal(affected.length, 1);
  assert.deepEqual(d, original);
  assert.deepEqual(
    next.windows.map((x) => [x.start, x.end, x.action]),
    [
      [0, 2, 'wait'],
      [2, 6, 'guide'],
      [6, 12, 'wait'],
    ]
  );
  assert.equal(new Set(next.windows.map((x) => x.id)).size, 3);
  assert.deepEqual(next.windows[0].endEvidence, []);
  assert.deepEqual(next.windows[2].startEvidence, []);
  assert.equal(next.astra.reviews['guidance:' + w.id].status, '通过');
  assert.deepEqual(
    guideRows(readDoc(next, video)).map((w) => w.voiceText),
    ['请看这里']
  );
  assert.throws(() => editGuidance(next, { ...w, id: 'W002' }), /已有提示/);
});
test('the visual and the language have independent end times, and both survive Astra round-trip', async () => {
  const d = example(),
    w = promptFor(d);
  const { next } = editGuidance(d, w, { confirmed: true });
  const report = progress(next),
    row = toAstra(next, 'C001', report).guidance[1];
  assert.equal(row.text, '查看读数');
  assert.equal(row.voice_text, '请看这里');
  assert.equal(row.end_s, 6);
  assert.deepEqual(row.style.display_s, [2.5, 4]);
  assert.deepEqual(row.geometry, [0.1, 0.2, 0.4, 0.6]);
  const files = await zipEntries(makeZip(await exportCase(next, 'C001', report)));
  const restored = guideRows(await importCase(files, video, 'C001'))[0];
  assert.equal(restored.voiceText, w.voiceText);
  assert.equal(restored.cue.role, 'locate');
  assert.deepEqual(
    [2.4, 2.5, 3.1, 4, 5].map((t) => cueVisible(restored, t)),
    [false, true, true, false, false]
  );
  assert.throws(() => editGuidance(d, { ...w, displayEnd: 7 }), /撤下时间/);
});
test('a missing step or location may be drafted, never silently approved', () => {
  const d = example();
  d.events = [];
  const w = { ...makeGuide(d, [1, 3], 1), correction: '看这个位置', modes: ['text', 'point'] };
  assert.throws(() => editGuidance(d, w, { confirmed: true }), /目标步骤/);
  const { next } = editGuidance(d, w);
  assert.equal(progress(next).key, 'partial');
  const draft = guideRows(readDoc(next, video))[0];
  assert(promptIssues(draft).includes('画面定位'));
  assert(progress(next).missing.some((x) => x.tab === 'guide'));
  assert.equal(draft.cue, undefined);
});
test('editing a derived hint creates only one guidance row and preserves its error', () => {
  const d = example();
  d.windows = [];
  const error = {
    kind: 'error',
    id: 'E1',
    parent: 'F01',
    start: 0,
    end: 2,
    until: 5,
    evidence: '操作偏差',
    correction: '原建议',
    category: '其他',
    reviewed: false,
    label: '偏差',
  };
  d.events.push(error);
  const w = makeGuide(d, [], 2, guideRows(d)[0]);
  w.correction = '新建议';
  const { next } = editGuidance(d, w);
  assert.equal(guideRows(next).length, 1);
  assert.equal(guideRows(next)[0].correction, '新建议');
  assert.equal(next.events.at(-1).correction, '原建议');
  assert(next.events.at(-1).skipWindow);
  const removed = editGuidance(next, w, { remove: true }).next;
  assert.equal(guideRows(removed).length, 0);
  assert.equal(removed.events.length, 3);
});

test('manual arrows retain their display interval while tracked hints stop across occlusion', async () => {
  const { visualAt } = await import('./static/visual-track.mjs');
  const d = example(),
    w = promptFor(d);
  assert.equal(visualAt(w, 2), null);
  assert.equal(visualAt(w, 3.5).role, 'locate');
  assert.equal(visualAt(w, 4), null);
  const point = (x) => ({ type: 'point', x, y: 0.5, radius: 0.01 });
  const track = [
    { time: 2.5, cue: point(0.2) },
    { time: 3.5, cue: point(0.6) },
    { time: 4, cue: null },
    { time: 5, cue: point(0.9) },
  ];
  d.windows = [
    {
      ...w,
      action: 'guide',
      modes: ['text', 'voice', 'point'],
      preferred: '语音＋点',
      cueTrack: track,
      visualReviewed: true,
      cue: point(0.2),
      frame: 2.5,
      displayEnd: 6,
    },
  ];
  const draft = makeGuide(d, [], 0, d.windows[0]);
  draft.voiceText = '修改后的语音';
  const { next } = editGuidance(d, draft, { confirmed: true });
  assert.deepEqual(next.windows[0].cueTrack, track);
  assert.equal(next.windows[0].visualReviewed, true);
  assert.equal(visualAt(next.windows[0], 3).x, 0.4);
  assert.equal(visualAt(next.windows[0], 4.5), null);
  assert.throws(() => editGuidance(d, { ...draft, end: 4.9 }), /关键帧/);
  const files = await zipEntries(makeZip(await exportCase(next, 'C001', progress(next))));
  const back = await importCase(files, video, 'C001');
  assert.deepEqual(back.windows[0].cueTrack, track);
  assert.equal(back.windows[0].voiceText, '修改后的语音');
  assert.equal(back.windows[0].visualReviewed, true);
});
