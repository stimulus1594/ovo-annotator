import test from 'node:test';
import assert from 'node:assert/strict';
import { example, readDoc, issues, score } from './static/core.mjs';
import {
  stateAt,
  byId,
  flowProblems,
  conversations,
  planFor,
  prerequisites,
} from './static/behavior.mjs';
import { evaluateOnline, simulate, job } from './static/online.mjs';

test('two source rows retain every fine event exactly once, plus all original conversations', () => {
  for (const [id, n, steps, turns] of [
    ['printer', 10, 7, 3],
    ['coffee', 18, 16, 19],
  ]) {
    const doc = example(id);
    assert.deepEqual(issues(doc), []);
    const fine = doc.events.filter((x) => x.kind === 'fine');
    assert.equal(fine.length, steps);
    assert.equal(conversations(doc).length, turns);
    assert.equal(doc.events.filter((x) => x.kind === 'coarse').length, 3);
    const ids = doc.events.filter((x) => ['fine', 'error'].includes(x.kind)).flatMap((x) => x.sourceIds);
    assert.equal(ids.length, n);
    assert.deepEqual(
      ids.sort(),
      doc.sourceRecord.events
        .filter((x) => x.label === 'Fine grained action')
        .map((x) => x.id)
        .sort()
    );
    assert.deepEqual(readDoc(JSON.parse(JSON.stringify(doc)), doc.video), doc);
  }
});
test('printer: same F9 completed, dropped, active during repair and restored, F14 waits for paper', () => {
  const d = example('printer'),
    at = (t) => stateAt(d, t);
  assert.deepEqual(byId(d, 'F9').sourceIds, [9, 11]);
  assert.equal(at(11.151).phase.get('F9'), 'done');
  assert.equal(at(12.701).phase.get('F9'), 'invalid');
  assert.deepEqual(at(12.701).completed, []);
  assert.ok(at(12.701).done.includes('F6'));
  assert.deepEqual(at(13.2).active, ['F9']);
  assert.ok(at(13.2).blocked.includes('F14'));
  assert.equal(at(14.777).phase.get('F9'), 'done');
  assert.ok(!at(14.777).ready.includes('F14'));
  assert.equal(at(14.777).windows[0].action, 'wait');
  assert.ok(at(17.7).ready.includes('F14'));
  assert.equal(at(31.799).phase.get('F18'), 'hidden');
  assert.equal(at(31.8).phase.get('F18'), 'pending');
  assert.equal(stateAt(d, 32, false).phase.get('F18'), 'hidden');
});
test('coffee: prepare two branches, do not treat a start as completion', () => {
  const d = example('coffee');
  assert.deepEqual(stateAt(d, 31.097).active, ['F26']);
  assert.ok(!stateAt(d, 31.097).done.includes('F26'));
  const s = stateAt(d, 33.162);
  assert.ok(s.done.includes('F26') && s.blocked.includes('F29') && s.active.includes('F28'));
  assert.ok(stateAt(d, 34.4).ready.includes('F29'));
  assert.deepEqual(stateAt(d, 55.3).completed, ['S_WATER', 'S_CAPSULE', 'S_BREW']);
  const w = stateAt(d, 28.617, true).windows[0];
  assert.ok(w.targets.includes('F25') && !w.targets.includes('F28'));
  assert.equal(stateAt(d, 28.617, false).windows.length, 0);
});
test('AND with nested alternatives, hypothesis stays separate, cycle fails', () => {
  const d = example('coffee'),
    n = byId(d, 'F29');
  n.gates = [['F28'], ['F26', 'F_READY']];
  assert.equal(prerequisites(n, new Set(['F_READY'])), false);
  assert.equal(prerequisites(n, new Set(['F_READY', 'F28'])), true);
  assert.equal(prerequisites(n, new Set(['F28', 'F26'])), true);
  assert.ok(flowProblems(d).length);
  n.gates = [['F28'], ['F26']];
  byId(d, 'F28').gates = [['F29']];
  assert.ok(flowProblems(d).some((x) => x.msg.includes('循环')));
});
test('prefix export omits answers and does not expose new requirements early', () => {
  const d = example('printer'),
    j = job(d, 'generate', false, 0.5);
  assert.deepEqual(j.versions, []);
  assert.deepEqual(j.dialogue, []);
  assert.ok(!JSON.stringify(j).includes('F9'));
  const k = job(d, 'given', true, 0.5);
  assert.equal(k.versions.length, 2);
  assert.ok(!JSON.stringify(k.versions[0]).includes('导纸板'));
  assert.equal(k.versions[1].at, 31.8);
  assert.ok(!('events' in planFor(d, 0, true)));
});
test('only the first prompt counts, stop on recovery, premature release is counted', () => {
  const d = example('printer'),
    tr = simulate(d, 'given', true, 0.25);
  d.events.find((x) => x.id === 'D7').skipWindow = true;
  tr.frames.filter((f) => f.time < 12).forEach((f) => (f.prompt = null));
  const first = tr.frames.find((f) => f.prompt);
  tr.frames.find((f) => f.time === 15).prompt = structuredClone(first.prompt);
  first.ready.push('F14');
  const s = evaluateOnline(d, tr);
  assert.equal(s.timing.f1, 2 / 3);
  assert.equal(s.timing.waitBreaks, 1);
  assert.ok(s.invalidation.prematureRelease > 0);
  assert.equal(s.dependency.f1, null);
  tr.frames.pop();
  assert.throws(() => evaluateOnline(d, tr));
});
test('distinguish arrow role, bad target, and rectangular region IoU', () => {
  const d = example('printer'),
    t = simulate(d, 'generate', true, 0.25);
  const p = t.frames.find((x) => x.prompt).prompt;
  p.cue = { ...p.cue, x: 0.2, y: 0.1 };
  assert.equal(evaluateOnline(d, t).joint.f1, 1);
  byId(d, 'D7').cue.role = 'movement';
  assert.ok(evaluateOnline(d, t).joint.f1 < 1);
  const a = example('coffee'),
    b = structuredClone(a);
  const c = { type: 'box', x: 0.22, y: 0.36, x2: 0.57, y2: 0.82 };
  byId(a, 'D24').cue = c;
  byId(b, 'D24').cue = { ...c, x: 0.48 };
  assert.equal(score(a, b).cue.hits, 1);
});
