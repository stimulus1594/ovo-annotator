import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeZip,
  zipEntries,
  catalog,
  mapping,
  textOf,
  waveInfo,
  audioClip,
} from './static/case-files.mjs';
import { blank, readDoc } from './static/core.mjs';
import { flowProblems, stateAt, dependencyGraph, planFor, ranges } from './static/behavior.mjs';
import { progress, coverage, gaps, invalidateReview } from './static/progress.mjs';
import { importCase, exportCase, toAstra, predictionDoc } from './static/astra-format.mjs';
import { job } from './static/online.mjs';
import { visualAt, visualSeconds } from './static/visual-track.mjs';

const video = {
  title: 'C001',
  id: 'astra-case',
  sha256: '1234',
  width: 3840,
  height: 2160,
  offset: 0,
  astra: true,
  duration: 10,
  tracks: {},
};
const node = (id, a, b) => ({
  id,
  start: a,
  end: b,
  kind: id === 'S01' ? 'coarse' : 'fine',
  parent: id === 'S01' ? '' : 'S01',
  label: '检查',
  criterion: '读数出现',
  evidence: '显示数字',
  reviewed: true,
  result: 'done',
});
function fixture() {
  return {
    ...blank(video, '测试'),
    goal: '核对',
    events: [node('S01', 0, 9), node('F01', 1, 3)],
    windows: [{ id: 'W001', action: 'wait', reason: '观察', start: 0, end: 10 }],
    dialogues: [
      { id: 'U001', role: '用户', text: '请看看', start: 0, end: 1 },
      { id: 'A001', role: '豆包', text: '好', start: 0.8, end: 1.1 },
    ],
    astra: {
      knownAt: 0,
      initial: '检查',
      syncNote: '操作声',
      outcome: '未解决',
      comparison: '未确认',
      review: true,
      guideReview: true,
      voiceReview: true,
      details: {
        events: [
          {
            event_id: 'V001',
            kind: '观察',
            start_s: 2,
            end_s: 3,
            frame_pts_s: 2,
            step_ids: ['F01'],
            utterance_ids: [],
            observation: '测试画面',
          },
        ],
      },
    },
  };
}
test('flat / nested files, alternate video names, authoritative mapping and incomplete media', async () => {
  const files = await zipEntries(
    makeZip([
      ['已完成/任务/演示样例.mp4', 'test'],
      ['已完成/任务/人声.wav', '16'],
      ['已完成/任务/豆包声.wav', '24'],
      ['已完成/缺文件/完整实例.mp4', 'x'],
      [
        '行为树标注_v1/仅审核_映射.json',
        JSON.stringify({
          C016: ['已完成/任务/演示样例.mp4', '已完成/任务/人声.wav', '已完成/任务/豆包声.wav'],
        }),
      ],
    ])
  );
  const rows = await catalog(files);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].errors.length, 2);
  assert.equal(rows[1].id, 'C016');
  assert.equal(mapping(rows).C016[0], '已完成/任务/演示样例.mp4');
  assert.equal(await textOf(rows[1].video), 'test');
  assert.throws(() => makeZip([['../abc', 'x']]));
  const broken = new Uint8Array(await makeZip([['data', 'abc']]).arrayBuffer());
  broken[34] ^= 1;
  const map = await zipEntries(new Blob([broken]));
  await assert.rejects(map.get('data').read(), /校验/);
});
test('red, yellow, green and reopened draft follow the content, including an unresolved outcome', () => {
  const d = fixture();
  assert.equal(progress(blank(video, 'A')).key, 'empty');
  assert.equal(progress(d).key, 'done');
  assert.equal(coverage(d).length, 8);
  assert.equal(coverage(d)[5].status, '不适用');
  d.windows[0].end = 4;
  assert.equal(progress(d).key, 'partial');
  assert.deepEqual(gaps(d), [[4, 10]]);
  assert(progress(d).missing.some((x) => x.label === '漏标 6 秒'));
  const raw = toAstra(d, 'C001', progress(d));
  assert.equal(raw.guidance[1].decision, 'UNKNOWN');
  assert.equal(raw.guidance[1].ovo_gap, true);
  d.windows[0].end = 10;
  d.astra.reviews = { 'states:1': { status: '需修订' } };
  assert.equal(progress(d).key, 'partial');
});
test('nested AND/OR and timed changes are reversible by seeking and checked for cycles at every revision', () => {
  const d = fixture();
  d.events.push(node('F02', 3, 4), node('F03', 4, 5), node('F04', 5, 6));
  const target = d.events.at(-1);
  target.versions = [
    { time_s: 1, reason: '新增规则', requires: { any: ['F03', { all: ['F01', 'F02'] }] } },
  ];
  assert.deepEqual(flowProblems(d), []);
  assert.equal(dependencyGraph(d, 0).edges.length, 0);
  assert.deepEqual(
    dependencyGraph(d, 1)
      .nodes.filter((n) => n.operator)
      .map((n) => n.operator),
    ['AND', 'OR']
  );
  assert(stateAt(d, 1).blocked.includes('F04'));
  assert(!stateAt(d, 4).blocked.includes('F04'));
  assert.deepEqual(planFor(d, 2, true).steps.at(-1).gates, [
    ['F03', 'F01'],
    ['F03', 'F02'],
  ]);
  assert(!stateAt(d, 0.5).blocked.includes('F04'));
  d.events[1].versions = [
    { time_s: 2, reason: '环', requires: { all: ['F04'] } },
    { time_s: 3, reason: '移除', requires: { all: [] } },
  ];
  assert(flowProblems(d).some((x) => x.msg.includes('循环')));
});
test('reference evidence, translations, speech overlaps, cue and report round trip', async () => {
  const d = fixture();
  d.windows = [
    {
      id: 'win',
      action: 'guide',
      start: 0,
      end: 10,
      reason: '定位',
      cue: { type: 'arrow', x: 0.2, y: 0.1, x2: 0.5, y2: 0.6 },
      modes: ['arrow', 'voice'],
      targets: ['F01'],
      correction: '往下',
      frame: 2,
      preferred: '箭头',
    },
  ];
  const zip = makeZip(await exportCase(d, 'C001', progress(d)));
  const files = await zipEntries(zip);
  const doc = await importCase(files, video, 'C001');
  assert.equal(doc.windows[0].cue.type, 'arrow');
  assert.equal(doc.events.length, 2);
  assert.equal(doc.events[0].reviewed, false);
  assert.equal(doc.dialogues[1].role, '豆包');
  assert.deepEqual(JSON.parse((await textOf(files.get('dialogue.jsonl'))).split('\n')[0]).overlap_ids, [
    'A001',
  ]);
  assert((await textOf(files.get('events.jsonl'))).includes('LA001'));
  assert.equal(doc.astra.audit.coverage.length, 8);
  await assert.rejects(importCase(files, video, 'C002'), /不匹配/);
  await assert.rejects(importCase(files, { ...video, sha256: 'other' }, 'C001'), /不匹配/);
  const raw = toAstra(d, 'C001', progress(d));
  assert.equal(raw.states.find((x) => x.time_s === 3).valid_F[0], 'F01');
});
test('new Astra guidance accepts points, boxes and language but rejects other shapes', () => {
  const d = fixture();
  const raw = toAstra(d, 'C001', progress(d));
  const payload = { profile: 'astra', start: 0, end: 10, frames: [{ time: 2 }] };
  const guide = (modalities, geometry, visual_track = []) =>
    predictionDoc(
      d,
      {
        ...payload,
        model: 'gpt-6.3-astra',
        astra: {
          ...raw.meta,
          dialogue: [],
          events: [],
          deviations: [],
          steps: raw.plan.reference_plan,
          guidance: [{
            id: 'W001', start_s: 0, end_s: 10, decision: 'GUIDE', target_ids: ['F01'],
            reason: '核对读数', text: '检查显示的数字', frame_pts_s: geometry.length ? 2 : null,
            modalities, geometry, visual_track,
          }],
        },
      },
      payload
    ).windows[0];
  assert.deepEqual(guide(['点'], [0.2, 0.3, 0.016]).cue, {
    type: 'point', x: 0.2, y: 0.3, radius: 0.016,
  });
  assert.deepEqual(guide(['框', '语音'], [0.1, 0.2, 0.5, 0.6]).cue, {
    type: 'box', x: 0.1, y: 0.2, x2: 0.5, y2: 0.6,
  });
  assert.deepEqual(guide(['文字'], []).modes, ['text']);
  const track = [{ time_s: 2, geometry: [0.2, 0.3, 0.016] }];
  assert.equal(guide(['点'], track[0].geometry, track).cueTrack[0].time, 2);
  assert.throws(
    () => guide(['点'], track[0].geometry, [...track, { time_s: 3, geometry: [] }]),
    /引用已提供的画面/
  );
  assert.throws(() => guide(['点'], [0.5, 0.3, 0.016], track), /首个可见关键帧/);
  assert.throws(() => guide(['箭头'], [0.1, 0.2, 0.5, 0.6]), /视觉模态仅允许/);
  assert.throws(() => guide(['点'], [0.1, 0.2, 0.5, 0.6]), /定位坐标必须/);
  assert.throws(() => guide(['文字'], [0.1, 0.2, 0.5, 0.6]), /定位坐标必须/);
});
test('visual keyframes and review survive an Astra review package round trip', async () => {
  const d = fixture();
  const cue = (x) => ({ type: 'point', x, y: 0.4, radius: 0.016 });
  d.windows = [{
    id: 'W001', action: 'guide', start: 0, end: 10, targets: ['F01'],
    modes: ['point'], correction: '检查读数', cue: cue(0.2), frame: 2, visualReviewed: true,
    cueTrack: [{ time: 2, cue: cue(0.2) }, { time: 4, cue: cue(0.6) }, { time: 6, cue: null }],
  }];
  const files = await zipEntries(makeZip(await exportCase(d, 'C001', progress(d))));
  const w = (await importCase(files, video, 'C001')).windows[0];
  assert.deepEqual(w.cueTrack, d.windows[0].cueTrack);
  assert.equal(w.visualReviewed, true);
  assert.equal(visualAt(w, 3), null);
  assert.equal(visualAt(w, 5), null);
  assert.equal(visualAt(w, 9), null);
});
test('linked visual annotation survives packaging without replacing a wait window', async () => {
  const d = fixture();
  d.windows.push({
    id: 'manual', action: 'guide', visualOnly: true, targets: ['F01'], start: 1.1, end: 2.8,
    cueTrack: [{ time: 1.1, cue: { type: 'point', x: 0.2, y: 0.4 } }, { time: 2.1, cue: null }],
    modes: ['point'], visualReviewed: true,
  });
  assert.deepEqual(visualSeconds(1.1, 2.8), [1.1, 2.1]);
  assert.deepEqual(visualSeconds(0.3, 2.3), [0.3, 1.3]);
  assert.deepEqual(flowProblems(d), []);
  assert.deepEqual(ranges(d).map((w) => w.action), ['wait']);
  const files = await zipEntries(makeZip(await exportCase(d, 'C001', progress(d))));
  assert.ok(files.has('visuals.jsonl'));
  const imported = await importCase(files, video, 'C001');
  const w = imported.windows.find((w) => w.visualOnly);
  assert.deepEqual(w.targets, ['F01']);
  assert.deepEqual(w.cueTrack.map((k) => k.time), [1.1, 2.1]);
  assert.equal(w.visualReviewed, true);
  assert.deepEqual(ranges(imported).map((w) => w.action), ['wait']);
  imported.events[1].start = 1.5;
  assert.ok(flowProblems(imported).some((p) => p.id === 'F01' && /视觉标注/.test(p.msg)));
});
test('failed, invalidated, recovered and non-applicable cases are distinguished', () => {
  const d = fixture();
  d.events[1].changes = [
    { time: 4, state: 'invalid', reason: '复位' },
    { time: 7, state: 'done', reason: '重新核对' },
  ];
  assert.equal(progress(d).key, 'partial');
  assert.equal(coverage(d)[5].status, '待补');
  assert.deepEqual(stateAt(d, 5).invalid, ['F01']);
  assert.equal(stateAt(d, 8).invalid.length, 0);
  const ev = { ...d.astra.details.events[0], event_id: 'V002', start_s: 6, end_s: 8, frame_pts_s: 7 };
  d.astra.details.events.push(ev);
  d.outside = [
    {
      id: 'D01',
      kind: 'retry',
      time: 4,
      target: 'F01',
      reason: '复位',
      astraDeviation: {
        completed_at_s: 3,
        invalidated_at_s: 4,
        recovered_at_s: 7,
        recovery_evidence: ['V002'],
        plan_change: '重试',
      },
    },
  ];
  assert.equal(coverage(d)[5].status, '已具备');
  assert.equal(progress(d).key, 'done');
  d.events[1].changes = [{ time: 2, state: 'failed', reason: '第一次失败' }];
  assert.deepEqual(stateAt(d, 2).failed, ['F01']);
});
test('prevent answers in the reference and hide dialogue and filenames in replay', () => {
  const d = fixture();
  assert.throws(() => job(d, 'given', false, 1));
  d.astra.safe = true;
  const j = job(d, 'given', false, 1);
  assert.deepEqual(j.dialogue, []);
  assert(!JSON.stringify(j).includes('C001'));
  assert.throws(
    () =>
      predictionDoc(
        d,
        {
          profile: 'astra',
          model: 'gpt-6.3-astra',
          start: 0,
          end: 10,
          astra: { dialogue: [{ speaker: '豆包', utterance_id: 'A001' }] },
        },
        { profile: 'astra', start: 0, end: 10, frames: [] }
      ),
    /语音/
  );
  d.astra.knownAt = 1;
  assert.throws(() => job(d, 'given', false, 1));
});
test('PCM 24-bit stereo is cropped to the selected interval and converted to 16k mono WAV', async () => {
  const x = new Uint8Array(44 + 48000 * 6),
    v = new DataView(x.buffer);
  for (const [tag, offset] of [
    ['RIFF', 0],
    ['WAVEfmt ', 8],
    ['data', 36],
  ])
    x.set(new TextEncoder().encode(tag), offset);
  for (const [off, n] of [
    [4, x.length - 8],
    [16, 16],
    [24, 48000],
    [28, 288000],
    [40, x.length - 44],
  ])
    v.setUint32(off, n, true);
  for (const [off, n] of [
    [20, 1],
    [22, 2],
    [32, 6],
    [34, 24],
  ])
    v.setUint16(off, n, true);
  const audio = new Blob([x]);
  assert.equal((await waveInfo(audio)).duration, 1);
  const part = await audioClip(audio, 0.1, 0.6, 0.1);
  const info = await waveInfo(new Blob([Buffer.from(part.split(',')[1], 'base64')]));
  assert.deepEqual([info.rate, info.bits, info.channels, info.duration], [16000, 16, 1, 0.5]);
});

test('one case review action has one tag while missing evidence remains actionable', () => {
  const d = fixture();
  d.astra.review = false;
  const labels = () => progress(d).missing.map((m) => m.label);
  assert.deepEqual(labels(), ['行为树与偏差复核']);
  assert.equal(coverage(d)[2].status, '待补');
  d.astra.details.events = [];
  assert.ok(labels().includes('1 个步骤缺画面或话语证据'));
  d.astra.review = true;
  assert.equal(progress(d).key, 'partial');
});

test('grouped evidence issues link to the affected row, including revisions without IDs', () => {
  const d = fixture();
  d.astra.details.revisions = [
    { time_s: 3, evidence_ids: ['V001'] },
    { time_s: 1, evidence_ids: ['V001'] },
    { time_s: 1.5, evidence_ids: ['V001'] },
  ];
  d.windows[0].startEvidence = ['V001'];
  const missing = () => progress(d).missing.filter((m) => m.label.endsWith('证据晚于判断时间'));
  assert.deepEqual(missing().map((m) => [m.tab, m.id]), [
    ['audit:revisions', '1'], ['audit:guidance', 'W001'],
  ]);
  d.astra.details.revisions[1].time_s = 2;
  assert.equal(missing()[0].id, '2');
});

test('dependency coverage uses all nine saved decisions independently of case sign-off', () => {
  const d = fixture();
  d.astra.review = false;
  d.astra.reviews = { 'rules:F01': { status: '通过' } };
  for (let i = 2; i <= 9; i++) {
    const id = 'F0' + i;
    const step = node(id, i - 1, i);
    step.gates = [['F0' + (i - 1)]];
    step.rationale = ['先完成上一步才有可用的输入'];
    d.events.push(step);
    d.astra.reviews['rules:' + id] = { status: '通过' };
  }
  const before = structuredClone(d);
  const item = coverage(d)[1];
  assert.equal(item.status, '已具备');
  assert.match(item.reason, /9\/9/);
  assert.equal(coverage(d)[4].status, '待补');
  const report = progress(d);
  assert.ok(report.missing.some((x) => x.label === '行为树与偏差复核'));
  assert.deepEqual(toAstra(d, 'C001', report).audit.coverage[1], item);
  assert.deepEqual(d, before);
  delete d.astra.reviews['rules:F03'];
  assert.equal(coverage(d)[1].status, '待补');
  assert.match(coverage(d)[1].reason, /8\/9/);
});

test('dependency coverage keeps legacy reviews, checks reasons and counts active versions only', () => {
  const d = fixture();
  d.events.push({ ...node('F02', 4, 5), gates: [['F01']], rationale: ['需先读数'] });
  assert.equal(coverage(d)[1].status, '已具备');
  d.astra.review = false;
  d.events.at(-1).versions = [{ time_s: 3, reason: '顺序调整', requires: { all: ['F01'] } }];
  d.astra.reviews = {
    'rules:F01': { status: '通过' }, 'rules:F02': { status: '通过' },
    'rules:F02@2': { status: '通过' }, 'rules:F02@3': { status: '需修订' },
  };
  assert.equal(coverage(d)[1].status, '待补');
  assert.match(coverage(d)[1].reason, /2\/3/);
  d.astra.reviews['rules:F02@3'].status = '通过';
  assert.equal(coverage(d)[1].status, '已具备');
  delete d.events.at(-1).versions;
  d.events.at(-1).rationale = [];
  assert.equal(coverage(d)[1].status, '待补');
  assert.match(coverage(d)[1].reason, /依据/);
  d.events.at(-1).gates = [];
  assert.equal(coverage(d)[1].status, '不适用');
});

test('unrelated edits preserve rule decisions while changing a prerequisite reopens only that rule', () => {
  const d = fixture();
  d.events.push({ ...node('F02', 4, 5), gates: [['F01']], rationale: ['需先读数'] });
  d.astra.reviews = { 'rules:F01': { status: '通过' }, 'rules:F02': { status: '通过' } };
  const after = structuredClone(d);
  after.events[1].evidence = '画面已复查';
  invalidateReview(d, after);
  assert.equal(after.astra.review, false);
  assert.equal(coverage(after)[1].status, '已具备');
  after.events.at(-1).gates = [];
  invalidateReview(d, after);
  assert.equal(after.astra.reviews['rules:F01'].status, '通过');
  assert.equal(after.astra.reviews['rules:F02'].status, '待审');
  assert.equal(coverage(after)[1].status, '待补');
});

test('unbound logic groups round trip through plan.json with remapped fine IDs', async () => {
  const d = fixture();
  d.events.push(node('new-step', 4, 6));
  d.junctions = [{id:'junction:pair', operator:'OR', inputs:['F01','new-step']}];
  const files = await zipEntries(makeZip(await exportCase(d,'C001',progress(d))));
  const imported = await importCase(files, video, 'C001');
  assert.deepEqual(imported.junctions, [{id:'junction:pair',operator:'OR',inputs:['F01','F02']}]);
  assert.equal(imported.events.filter(x => x.kind === 'fine').length, 2);
});
