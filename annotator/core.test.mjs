import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  score,
  example,
  trial,
  issues,
  readDoc,
  validCue,
  ratings,
  comparisonSpan,
} from './static/core.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const gpu = () => example('gpu');
const error = (d) => d.events.find((e) => e.kind === 'error');

test('example scopes, source ids and fresh immutable copies', () => {
  const d = gpu();
  assert.equal(error(d).start + d.video.offset, 177.999);
  assert.equal(error(d).end + d.video.offset, 179.587);
  assert.deepEqual(error(d).sourceIds, [101]);
  d.events[0].evidence = '';
  assert.ok(gpu().events[0].evidence);
  for (const id of ['gpu', 'gopro']) {
    const source = example(id);
    assert.deepEqual(
      issues(source),
      source.events
        .filter((e) => ['coarse', 'fine'].includes(e.kind))
        .map((e) => ({ id: e.id, msg: '请先写完成标准' }))
    );
  }
});

test('quality checks require completion criteria on stages and steps, including drafts', () => {
  const d = gpu();
  const ids = ['c1', 'f1', 'f2', 'f3', 'c2', 'f4', 'f5'];
  assert.deepEqual(
    issues(d),
    ids.map((id) => ({ id, msg: '请先写完成标准' }))
  );
  for (const e of d.events.filter((e) => ids.includes(e.id))) e.criterion = '结果可见';
  assert.deepEqual(issues(d), []);
  d.events[0].criterion = '  ';
  assert.deepEqual(issues(d), [{ id: 'c1', msg: '请先写完成标准' }]);
});

test('a duplicate prediction is a false positive, a wrong label is not a semantic hit', () => {
  const d = gpu();
  d.events.push({ ...error(d), id: 'extra' });
  d.events.find((e) => e.kind === 'fine').label = '无关动作';
  const stats = score(gpu(), d);
  assert.equal(stats.error.hits, 1);
  assert.equal(stats.error.precision, 0.5);
  assert.equal(stats.fine.recall, 1);
  assert.equal(stats.fine.exactName, 0.8);
});

test('overlap assignment can move an earlier hit to a second choice', () => {
  const a = gpu(),
    b = gpu();
  const base = a.events[0];
  a.events = [
    { ...base, start: 0, end: 4 },
    { ...base, id: 'B', start: 0, end: 2 },
  ];
  b.events = [
    { ...base, start: 0, end: 3 },
    { ...base, id: 'D', start: 2, end: 4 },
  ];
  assert.equal(score(a, b).coarse.hits, 2);
  assert.equal(score(a, b).fine.f1, null);
});

test('error category, prompt frame, placement and direction are evaluated separately', () => {
  const d = gpu(),
    e = error(d);
  assert.equal(score(gpu(), d).cue.f1, 1);
  e.cue.x += 0.09;
  assert.equal(score(gpu(), d).error.f1, 1);
  assert.equal(score(gpu(), d).cue.f1, 0);
  e.cue.x -= 0.09;
  e.end -= 0.55;
  assert.equal(score(gpu(), d).cue.f1, 0);
  e.category = '对象';
  assert.equal(score(gpu(), d).error.f1, 0);
  const a = gpu(),
    b = gpu();
  error(a).cue = { type: 'arrow', x: 0.1, y: 0.5, x2: 0.5, y2: 0.5 };
  error(b).cue = { ...error(a).cue, x: 0.9 };
  assert.equal(score(a, b).cue.f1, 0);
  error(b).cue.x = 0.2;
  assert.equal(score(a, b).cue.f1, 1);
  assert.equal(validCue({ ...error(b).cue, x: 0.5 }), false);
});

test('quality checks cover evidence, links, bounds, rationale, unresolved reports and bad overlays', () => {
  const d = gpu(),
    e = error(d);
  for (const node of d.events.filter((node) => ['coarse', 'fine'].includes(node.kind)))
    node.criterion = '结果可见';
  e.cueRating = 'misleading';
  assert.equal(ratings(d).misleading, 1);
  assert.equal(issues(d).length, 1);
  delete e.cueRating;
  delete e.cue;
  assert.equal(issues(d).length, 1);
  e.textOnlyReason = '画面被遮挡';
  assert.equal(issues(d).length, 0);
  e.parent = 'missing';
  d.events[0].end = 3;
  d.events[1].evidence = '';
  d.events.push({ ...e, kind: 'issue', id: 'u1', reviewed: false });
  assert.ok(issues(d).length >= 5);
});

test('import rejects cross-video, duplicate ids and invalid coordinates', () => {
  assert.throws(() => readDoc(gpu(), example('gopro').video));
  for (const change of [
    (d) => (error(d).cue.x = 1.01),
    (d) => d.events.push(error(d)),
    (d) => (error(d).end = 100),
    (d) => (error(d).until = 1),
    (d) => (error(d).sourceIds = 'fake'),
    (d) => (d.events[0].start = NaN),
  ]) {
    const d = gpu();
    change(d);
    assert.throws(() => readDoc(d, gpu().video));
  }
});

test('signed-in model trial receipts reproduce the two clip totals', () => {
  for (const [id, counts] of [
    ['gpu', [2, 4, 4, 11, 0, 0]],
    ['gopro', [3, 3, 4, 7, 0, 1]],
  ]) {
    const p = trial(id, read('./static/trial-' + id + '.json'));
    assert.equal(p.run.model, 'gpt-6.3-astra');
    assert.ok(p.events.every((e) => !e.reviewed));
    const s = score(example(id), p);
    assert.deepEqual(
      [s.coarse.hits, s.coarse.pred, s.fine.hits, s.fine.pred, s.error.hits, s.error.pred],
      counts
    );
  }
});

test('a selected model run can be scored without counting the rest of the video', () => {
  const d = read('./examples/requirement-gpu.json');
  const span = comparisonSpan(d);
  assert.deepEqual(span, [23.5, 29.5]);
  const stats = score(gpu(), d, span);
  assert.equal(stats.qa.ref, 0);
  assert.equal(stats.coarse.ref, 1);
  assert.equal(stats.error.hits, 0);
});
