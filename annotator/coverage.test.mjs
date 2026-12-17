import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewedCase } from './coverage-fixture.mjs';
import { annotationProgress, coverage, progress, invalidateReview } from './static/progress.mjs';
import { toAstra } from './static/astra-format.mjs';

const item = (d, n) => coverage(d)[n - 1];

test('all eight decisions survive without broad sign-off, including export', () => {
  const d = reviewedCase(), before = structuredClone(d);
  assert.deepEqual(coverage(d).map((r) => r.status), Array(8).fill('已具备'));
  const report = progress(d);
  assert.deepEqual(report.missing.map((m) => m.label), ['行为树与偏差复核', '指导时机复核']);
  assert.deepEqual(toAstra(d, 'C001', report).audit.coverage, coverage(d));
  assert.deepEqual(d, before);
});

test('unresolved decisions override global checkboxes only in their own scopes', () => {
  for (const [key, affected] of [
    ['plan:F02', [1]], ['rules:F01', [2]], ['evidence:V1', [3]],
    ['states:F02@10', [3, 4]], ['deviation:D01', [5, 6]],
    ['guidance:W1', [7]], ['guidance:W2', [7, 8]],
  ]) {
    const d = reviewedCase();
    d.astra.review = d.astra.guideReview = true;
    d.astra.reviews[key].status = '需修订';
    const pending = coverage(d).filter((r) => r.status === '待补').map((r) => r.number);
    assert.deepEqual(pending, affected, key);
    assert.equal(progress(d).key, 'partial');
  }
});

test('case checks never mask missing evidence, early steps, overlaps, or unlinked results', () => {
  const d = reviewedCase();
  d.astra.review = d.astra.guideReview = true;
  d.astra.details.revisions = [{ id: 'R1', time_s: 1, evidence_ids: ['V1'] }];
  d.events[2].from = 9;
  d.events[1].changes[0].evidenceIds = ['V3'];
  d.outside[0].astraDeviation.plan_change = '';
  d.outside[0].astraDeviation.recovery_evidence = ['V4'];
  d.windows[1].startEvidence = ['V3'];
  const rows = coverage(d);
  for (const n of [1, 3, 4, 5, 6, 7]) assert.equal(rows[n - 1].status, '待补', 'row ' + n);
  assert.match(rows[3].reason, /F02/);
  assert.equal(rows[7].status, '已具备');
  d.windows[1].startEvidence = ['V2'];
  d.windows[0].end = 4.2;
  assert.match(item(d, 7).reason, /重叠/);
  assert.notEqual(item(d, 8).status, '已具备');
});

test('inapplicable decisions require confirmation, not empty lists or stale rows', () => {
  const d = reviewedCase();
  d.events[1].changes = [];
  d.outside = [];
  d.windows = [{ id: 'W0', action: 'wait', start: 0, end: 10, reason: '等' }];
  for (const n of [5,6,7,8]) assert.equal(item(d, n).status, '待补', 'row ' + n);
  d.astra.reviews['guidance:W0'] = { status: '通过' };
  assert.equal(item(d, 7).status, '已具备');
  assert.equal(item(d, 8).status, '不适用');
  d.astra.review = true;
  assert.equal(item(d, 5).status, '不适用');
  assert.equal(item(d, 6).status, '不适用');
});

test('a full set of step states accepts valid state-level evidence and rejects missing links', () => {
  const d = reviewedCase();
  d.astra.details.events.at(-1).step_ids = [];
  d.events[2].evidenceIds = [];
  d.events[2].changes = [{ time: 10, state: 'done', reason: '盖好', evidenceIds: ['V4'] }];
  assert.equal(item(d, 3).status, '已具备');
  d.events[2].changes[0].evidenceIds = [];
  assert.match(item(d, 3).reason, /证据/);
  assert.equal(item(d, 3).status, '待补');
});

test('unknown decisions count for timing but an unfinished visual track still blocks modality', () => {
  const d = reviewedCase();
  d.windows[0].action = 'unknown';
  d.windows[1].cueTrack = [{ time: 4, cue: null }];
  assert.equal(item(d, 7).status, '已具备');
  assert.equal(item(d, 8).status, '待补');
  d.windows[1].visualReviewed = true;
  assert.equal(item(d, 8).status, '已具备');
  delete d.astra.reviews['guidance:W3'];
  assert.match(item(d, 7).reason, /2\/3/);
  assert.equal(item(d, 8).status, '已具备');
});

test('edits reopen only affected records and a pure verdict preserves sibling decisions', () => {
  const d = reviewedCase();
  d.astra.review = d.astra.guideReview = true;
  const after = structuredClone(d);
  after.astra.details.events[1].observation = '重新核对水箱位置';
  invalidateReview(d, after);
  const r = after.astra.reviews;
  for (const key of ['evidence:V2', 'states:F01@4', 'deviation:D01', 'guidance:W2'])
    assert.equal(r[key].status, '待审', key);
  for (const key of ['states:F01@1', 'states:F02@10', 'guidance:W1', 'guidance:W3', 'evidence:V3'])
    assert.equal(r[key].status, '通过', key);
  const again = structuredClone(d);
  again.astra.reviews['states:F01@1'].note = '只记审核备注';
  invalidateReview(d, again);
  assert.equal(again.astra.review, true);
  assert.equal(again.astra.guideReview, true);
  assert.equal(again.astra.reviews['states:F01@4'].status, '通过');
});

test('an approved but incomplete prompt cannot turn the case green', () => {
  const d = reviewedCase();
  d.astra.review = d.astra.guideReview = true;
  assert.equal(progress(d).key, 'done');
  d.windows[1].preferred = '';
  assert.equal(item(d, 8).status, '待补');
  assert.equal(progress(d).key, 'partial');
});

test('annotation progress excludes review requirements and never changes the review record', () => {
  const d = {
    video: { duration: 12 }, goal: '加入胶囊',
    events: [
      { kind: 'coarse', id: 'C', start: 0, end: 12, label: '装填', evidence: '胶囊入仓', criterion: '到位', reviewed: true },
      { kind: 'fine', id: 'F', parent: 'C', start: 1, end: 3, label: '提拉杆', evidence: '杆抬起', criterion: '抬到顶', reviewed: true },
    ],
    astra: { reviews: { 'rules:F': { status: '需修订', note: '旧记录' } } },
  };
  const before = structuredClone(d);
  assert.equal(annotationProgress(null).key, 'empty');
  assert.equal(annotationProgress(d).key, 'done');
  assert.equal(progress(d).key, 'partial');
  assert.deepEqual(d, before);
  assert.equal(annotationProgress(d, ['缺少人声.wav']).key, 'partial');
  d.events[1].reviewed = false;
  assert.deepEqual(annotationProgress(d).missing.map(m => m.id), ['F']);
  d.events[1].reviewed = true;
  d.windows = [
    { id: 'V', action: 'guide', start: 1, end: 2, targets: ['F'], visualOnly: true, cueTrack: [] },
    { id: 'G', action: 'guide', start: 1, end: 2, targets: ['F'], modes: ['text'], promptDraft: true },
  ];
  assert.deepEqual(annotationProgress(d).missing.map(m => m.tab), ['visual','guide']);
});
