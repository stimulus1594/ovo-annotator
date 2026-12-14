import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeDrafts, nodeForm, changeEventKind, hasTypeDataLoss } from './static/editor-state.mjs';
import { example, issues } from './static/core.mjs';
import { stateAt } from './static/behavior.mjs';

test('node drafts survive revisiting nodes without mutating saved annotations', () => {
  const doc = example('gpu');
  const a = doc.events.find((e) => e.id === 'f1');
  const b = doc.events.find((e) => e.id === 'f2');
  const original = structuredClone(doc);
  const drafts = new NodeDrafts();
  const edit = { ...drafts.get(a), standard: '机箱转向操作者', available: '3', groups: [['f2']] };
  drafts.set(a, edit);
  drafts.set(b, { ...drafts.get(b), standard: '握紧显卡' });
  assert.deepEqual(drafts.get(a), edit);
  assert.deepEqual(doc, original);
  const copy = drafts.get(a);
  copy.groups[0].push('f3');
  assert.deepEqual(drafts.get(a).groups, [['f2']]);
  drafts.delete(a.id);
  assert.equal(drafts.dirty, true); // Saving one node must not discard another node's draft.
  assert.equal(drafts.get(b).standard, '握紧显卡');
  drafts.set(b, nodeForm(b));
  assert.equal(drafts.dirty, false);
  drafts.set(a, edit);
  drafts.clear();
  assert.deepEqual(drafts.get(a), nodeForm(a));
});

test('switching action kinds preserves completion criteria and source provenance', () => {
  const e = { kind: 'fine', criterion: '卡扣锁紧', sourceIds: [38], label: '固定显卡', evidence: '已锁紧', parent: 'c1' };
  assert.equal(hasTypeDataLoss(e, 'coarse'), false);
  changeEventKind(e, 'coarse');
  changeEventKind(e, 'fine');
  assert.equal(e.criterion, '卡扣锁紧');
  assert.deepEqual(e.sourceIds, [38]);
  assert.equal(e.label, '固定显卡');
  assert.equal(e.evidence, '已锁紧');
});

test('type-specific results and dependencies are detected before being discarded', () => {
  const e = { kind: 'fine', criterion: '卡扣锁紧', gates: [['f1']], changes: [{ time: 3, state: 'done' }], result: 'done' };
  assert.equal(hasTypeDataLoss(e, 'coarse'), true);
  changeEventKind(e, 'coarse');
  assert.equal(e.criterion, '卡扣锁紧');
  assert.equal(e.gates, undefined);
  assert.equal(e.changes, undefined);
  assert.equal(hasTypeDataLoss(e, 'qa'), true);
  changeEventKind(e, 'qa');
  assert.equal(e.criterion, undefined);
});

test('missing criteria are quality issues even when an imported annotation is reviewed', () => {
  const d = example('gpu');
  const e = d.events.find((e) => e.id === 'f1');
  e.reviewed = true;
  for (const value of [undefined, '', '   ']) {
    e.criterion = value;
    assert.ok(issues(d).some((x) => x.id === e.id && x.msg.includes('完成标准')));
  }
  e.criterion = '机箱显卡侧朝向操作者';
  assert.equal(issues(d).some((x) => x.id === e.id), false);
});

test('review approval and time-dependent action results remain independent', () => {
  const d = example('gpu');
  const e = d.events.find((e) => e.id === 'f1');
  e.reviewed = true;
  assert.equal(stateAt(d, e.end).phase.get(e.id), 'pending');
  e.result = 'done';
  assert.equal(stateAt(d, e.start).phase.get(e.id), 'active');
  assert.equal(stateAt(d, e.end).phase.get(e.id), 'done');
  e.reviewed = false;
  assert.equal(stateAt(d, e.end).phase.get(e.id), 'done');
});
