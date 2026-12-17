import test from 'node:test';
import assert from 'node:assert/strict';
import { byId, dependencyGraph, flowProblems } from './static/behavior.mjs';
import { ruleAt, ruleKey } from './static/requirements.mjs';
import { proposeRule, reviewedDependency, reviewCounts, planRemoval, moveStep, changeConnection, reconnect } from './static/dependency-edit.mjs';
import { example, readDoc } from './static/core.mjs';
import { invalidateReview } from './static/progress.mjs';

const edit = (doc, node, command, time = 0) => reviewedDependency(doc, 'F29', time, {
  rule: proposeRule(doc, time, node, command), status: '已修改',
});

test('edit AND/OR, add to an OR, remove a single wire and remove the last condition', () => {
  const original = example('coffee');
  const alt = edit(original, 'logic:F29:AND', { toggle: true });
  assert.deepEqual(byId(alt, 'F29').gates, [['F28', 'F26']]);
  assert.deepEqual(byId(original, 'F29').gates, [['F28'], ['F26']]);
  const three = edit(alt, 'logic:F29:OR:1', { add: 'F10' });
  assert.deepEqual(byId(three, 'F29').gates, [['F28', 'F26', 'F10']]);
  const two = edit(three, 'logic:F29:OR:1', { from: 'F26' });
  const one = edit(two, 'logic:F29:OR:1', { from: 'F10' });
  assert.deepEqual(byId(one, 'F29').gates, [['F28']]);
  const none = edit(one, 'F29', { from: 'F28' });
  assert.deepEqual(byId(none, 'F29').gates, []);
  const restored = edit(none, 'F29', { add: 'F26' });
  assert.deepEqual(byId(restored, 'F29').gates, [['F26']]);
  assert.equal(restored.astra.reviews['rules:F29'].status, '已修改');
  assert.deepEqual(restored.astra.reviews['rules:F29'].original, byId(original, 'F29'));
  assert.deepEqual(flowProblems(readDoc(restored, restored.video)), []);
});

test('self references, invalid joins, duplicates and cycles are rejected before committing', () => {
  const doc = example('coffee');
  const before = structuredClone(doc);
  for (const [id, pattern] of [['F29', /自身/], ['F33', /循环/], ['F28', /重复/], ['absent', /缺失/]])
    assert.throws(() => proposeRule(doc, 20, 'F29', { add: id }), pattern);
  assert.throws(() => proposeRule(doc, 20, 'F29', { from: 'F12' }), /选择/);
  assert.deepEqual(doc, before);
});

test('nested rule change targets the visible version and keeps sibling groups, reasons and history', () => {
  const doc = example('coffee');
  const nested = { any: ['F26', { all: ['F28', { any: ['F13', 'F12'] }] }] };
  byId(doc, 'F29').versions = [
    { time_s: 29, requires: nested, reason: '第一次调整' },
    { time_s: 50, requires: { all: ['F10'] }, reason: '第二次调整' },
  ];
  const next = edit(doc, 'logic:F29:OR:2.2', { toggle: true }, 32);
  const step = byId(next, 'F29');
  assert.deepEqual(ruleAt(step, 28), ruleAt(byId(doc, 'F29'), 28));
  assert.deepEqual(ruleAt(step, 32), { any: ['F26', { all: ['F28', { all: ['F13', 'F12'] }] }] });
  assert.deepEqual(ruleAt(step, 50), { all: ['F10'] });
  assert.equal(step.versions[0].reason, '第一次调整');
  assert.deepEqual(ruleAt(byId(doc, 'F29'), 32), nested);
  assert.equal(next.astra.history.at(-1).key, ruleKey(step, 32));
  assert.notEqual(ruleKey(step, 32), ruleKey(step, 50));
  assert.ok(dependencyGraph(next, 32).nodes.some((n) => n.id === 'logic:F29:AND:2.2'));
  assert.throws(() => reviewedDependency(next, 'F29', 32, { reason: '', status: '通过' }), /依据/);
});

test('approval alone leaves action review and case checks alone, edits invalidate them', () => {
  const doc = example('coffee');
  doc.video = { ...doc.video, astra: true };
  doc.astra = { review: true, guideReview: true, reviews: { 'plan:F29': { status: '通过' } } };
  const ok = reviewedDependency(doc, 'F29', 0, { status: '通过', note: '已对照' });
  invalidateReview(doc, ok);
  assert.deepEqual(ok.events, doc.events);
  assert.equal(ok.astra.review, true);
  assert.equal(reviewCounts(ok, 0).passed, 1);
  const next = edit(ok, 'logic:F29:AND', { toggle: true });
  invalidateReview(ok, next);
  assert.equal(next.astra.review, false);
  assert.equal(next.astra.guideReview, false);
  assert.equal(next.astra.reviews['plan:F29'].status, '待审');
  assert.equal(next.astra.reviews['rules:F29'].note, '已对照');
  assert.equal(reviewCounts(next, 0).passed, 0);
});

test('dependency review advances in list order, skips approvals and stops when complete', () => {
  const doc = {
    events: ['a', 'b', 'c'].map((id) => ({ kind: 'fine', id, start: 4 })),
    astra: { reviews: { 'rules:b': { status: '通过' } } },
  };
  assert.equal(reviewCounts(doc, 'rules:a').next.id, 'c');
  assert.equal(reviewCounts(doc, 'rules:c').next.id, 'a');
  doc.astra.reviews['rules:a'] = { status: '通过' };
  doc.astra.reviews['rules:c'] = { status: '通过' };
  assert.equal(reviewCounts(doc, 'rules:c').next, undefined);
});

test('each timed version has its own review and playback position', () => {
  const doc = example('coffee');
  byId(doc, 'F29').versions = [{ time_s: 29 }, { time_s: 40 }];
  const current = (key) => reviewCounts(doc, 'rules:' + key).next;
  assert.equal(current('F28').time, 0);
  assert.equal(current('F29').time, 29);
  assert.equal(current('F29@29').time, 40);
  assert.equal(current('F29@40').id, 'F33');
});

test('create a logical node from existing inputs and remove its output without losing steps', () => {
  const doc = example('coffee');
  const change = changeConnection(doc, 35, 'F29', { operator: 'OR', inputs: ['F28', 'F26'] });
  assert.equal(change.id, 'F29');
  assert.deepEqual(byId(change.next, 'F29').gates, [['F28', 'F26']]);
  const gate = dependencyGraph(change.next, 35).nodes.find((n) => n.target === 'F29');
  const drop = changeConnection(change.next, 35, 'F29', { from: gate.id });
  assert.deepEqual(byId(drop.next, 'F29').gates, []);
  assert.equal(drop.next.events.length, doc.events.length);
  assert.deepEqual(byId(drop.next, 'F28'), byId(doc, 'F28'));
  assert.throws(() => changeConnection(doc, 35, 'F29', { operator: 'AND', inputs: ['F28'] }), /至少两个/);
  assert.throws(() => changeConnection(doc, 35, 'F29', { add: 'F33' }), /循环/);
  assert.throws(() => changeConnection(doc, 35, 'F29', { add: 'F26' }), /重复/);
});

test('deleting a step cleans every version and live review, retaining source and proof records', () => {
  const doc = example('coffee');
  const a = byId(doc, 'F29');
  a.versions = [
    { time_s: 28, reason: '新证据', requires: { any: ['F28', { all: ['F26', 'F10'] }] } },
    { time_s: 50, reason: '更新', requires: { all: ['F28'] } },
  ];
  doc.windows = [];
  doc.outside = [];
  doc.events = doc.events.filter((e) => e.kind !== 'error');
  doc.astra = {
    reviews: { 'rules:F28': { status: '需修订' }, 'rules:F29@28': { status: '通过' },
      'states:F28@0': { status: '通过' }, 'plan:F28': { status: '通过' },
      'rules:F29': { status: '通过' }, 'rules:F29@50': { status: '通过' } },
    details: { events: [{ event_id: 'V1', step_ids: ['F28', 'F26'], observation: '证据保留' }] },
    history: [{ key: 'rules:F28', status: '需修订' }],
  };
  const before = structuredClone(doc);
  const { next, impact } = planRemoval(doc, 'F28');
  assert.match(impact, /3 处依赖/);
  assert.equal(byId(next, 'F28'), undefined);
  assert.deepEqual(ruleAt(byId(next, 'F29'), 0), { all: ['F26'] });
  assert.deepEqual(ruleAt(byId(next, 'F29'), 30), { all: ['F26', 'F10'] });
  assert.deepEqual(ruleAt(byId(next, 'F29'), 51), { all: [] });
  assert.equal(next.astra.reviews['rules:F29@28'].status, '待审');
  assert.equal(next.astra.reviews['rules:F29'].status, '待审');
  assert.ok(!Object.keys(next.astra.reviews).some((k) => k.includes('F28')));
  assert.deepEqual(next.astra.details.events[0].step_ids, ['F26']);
  assert.equal(next.astra.details.events[0].observation, '证据保留');
  assert.deepEqual(next.astra.history, before.astra.history);
  assert.deepEqual(next.sourceRecord, before.sourceRecord);
  assert.deepEqual(doc, before);
  assert.deepEqual(flowProblems(readDoc(next, next.video)), []);
});

test('moving a step preserves timing, and protected annotations cannot be cascade-deleted', () => {
  const d = example('gpu');
  const step = byId(d, 'f4');
  assert.throws(() => moveStep(d, 'f4', 'c1'), /时间/);
  byId(d, 'c1').end = step.end;
  const next = moveStep(d, 'f4', 'c1');
  assert.deepEqual(byId(next, 'f4'), { ...step, parent: 'c1', reviewed: false });
  assert.throws(() => planRemoval(next, 'c1'), /子步骤/);
  assert.throws(() => planRemoval(next, 'f5'), /报错/);
  d.windows = [{ visualOnly: true, targets: ['f4'] }];
  assert.throws(() => planRemoval(d, 'f4'), /视觉/);
  d.windows = [{ action: 'guide', targets: ['f4'] }];
  assert.throws(() => planRemoval(d, 'f4'), /指导/);
});

test('dragging an input endpoint preserves the nested expression and other time versions', () => {
  const d = example('coffee'), step = byId(d, 'F29');
  const prior = { all: ['F26', { any: ['F28','F13'] }] };
  step.versions = [{time_s: 30, requires: prior, reason: '确认条件'}];
  const before = structuredClone(d);
  const edge = { from: 'F13', to: 'logic:F29:OR:2' };
  const { next } = reconnect(d, 34, edge, 'from', 'F12');
  assert.deepEqual(ruleAt(byId(next,'F29'), 34), { all: ['F26', { any: ['F28','F12'] }] });
  assert.deepEqual(ruleAt(byId(next,'F29'), 25), ruleAt(step, 25));
  assert.equal(byId(next,'F29').versions[0].reason, '确认条件');
  assert.throws(() => reconnect(d, 34, edge, 'from', 'F26'), /重复/);
  assert.throws(() => reconnect(d, 34, edge, 'from', 'F33'), /循环/);
  assert.throws(() => reconnect(d, 15, edge, 'from', 'F12'), /变化/);
  assert.deepEqual(d, before);
});

test('changing a destination is atomic and never silently drops a condition group', () => {
  const d = example('coffee'), before = structuredClone(d);
  const edge = { from:'F26', to:'logic:F29:AND' };
  const { next } = reconnect(d, 35, edge, 'to', 'F33');
  assert.deepEqual(byId(next,'F29').gates, [['F28']]);
  assert.deepEqual(byId(next,'F33').gates, [['F29'],['F26']]);
  assert.deepEqual(flowProblems(next), []);
  assert.throws(() => reconnect(d, 35, edge, 'to', 'F25'), /循环/);
  assert.throws(() => reconnect(d, 35, {from:edge.to,to:'F29'}, 'to', 'F33'), /输入连线/);
  assert.deepEqual(d, before);
});

test('direct AND/OR drops preserve the original branch, guards and time versions', () => {
  const d = example('coffee'), before = structuredClone(d);
  const join = (doc, target, source, operator, time = 35) =>
    changeConnection(doc, time, target, { add:source, operator }).next;
  assert.deepEqual(byId(join(d,'F33','F13','OR'),'F33').gates,[['F29','F13']]);
  const choice = join(d,'F29','F13','OR');
  assert.deepEqual(ruleAt(byId(choice,'F29'),35),{any:[{all:['F28','F26']},'F13']});
  const both = join(choice,'F29','F12','AND');
  assert.deepEqual(ruleAt(byId(both,'F29'),35),{all:[{any:[{all:['F28','F26']},'F13']},'F12']});
  assert.deepEqual(flowProblems(both),[]);
  assert.throws(() => join(d,'F29','F26','OR'), /重复/);
  assert.throws(() => join(d,'F29','F33','OR'), /循环/);
  assert.deepEqual(d,before);
  byId(d,'F29').versions = [{time_s:34, requires:{all:['F28']}, reason:'修订'}];
  const timed = join(d,'F29','F12','OR');
  assert.deepEqual(ruleAt(byId(timed,'F29'),25),ruleAt(byId(d,'F29'),25));
  assert.deepEqual(ruleAt(byId(timed,'F29'),35),{any:['F28','F12']});
});
