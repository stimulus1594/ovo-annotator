import assert from 'node:assert/strict';
import test from 'node:test';
import { dependencyGraph, stagesOf, stepsOf } from './static/behavior.mjs';
import { example, order } from './static/core.mjs';
import { stageLayout, neighbours, dependencyNodes } from './static/stage-layout.mjs';

function outline(doc, graph) {
  const stages = order(stagesOf(doc)), groups = new Map(stages.map((s) => [s.id, []]));
  for (const step of order(stepsOf(doc))) {
    if (groups.has(step.parent)) groups.get(step.parent).push(step);
    else groups.set('', [...(groups.get('') || []), step]);
  }
  return stageLayout({ graph, stages, groups });
}

test('every task appears once in its original phase, in time order', () => {
  for (const sample of ['printer', 'coffee', 'gpu', 'gopro']) {
    const d = example(sample);
    const copy = structuredClone(d);
    const g = dependencyGraph(d), seen = [];
    for (const frame of outline(d, g)) {
      const rows = frame.steps.map((entry) => entry.step);
      assert.deepEqual(rows, order(rows));
      for (const { step, gates } of frame.steps) {
        assert.equal(step.parent, frame.id);
        seen.push(step.id);
        for (const gate of gates) {
          assert.equal(gate.target, step.id);
          seen.push(gate.id);
        }
      }
    }
    assert.deepEqual(seen.sort(), g.nodes.map((n) => n.id).sort());
    assert.deepEqual(d, copy);
  }
});

test('only direct predecessors and successors are highlighted, including across groups', () => {
  const graph = dependencyGraph(example('coffee'));
  const around = neighbours(graph, 'F29');
  assert.deepEqual(around.inputs.map((i) => i.id), ['F28', 'F26']);
  assert.deepEqual(around.outputs.map((i) => i.id), ['F33']);
  assert.deepEqual(around.inputs[1].edge, { from: 'F26', to: 'logic:F29:AND' });
  assert.deepEqual(neighbours(graph, 'F33').outputs.map((i) => i.id), ['F40']);
  assert.deepEqual(neighbours(graph, null), { inputs: [], outputs: [] });
});

test('a nested timed gate stays by its target and retains the actual edge for deletion', () => {
  const d = { events: [
    ...['A','B','empty'].map((id) => ({ id, kind: 'coarse' })),
    ...['s1','s2','s3'].map((id) => ({ id, kind: 'fine', parent: 'A' })),
    { id: 'out', kind: 'fine', parent: 'B', versions: [
      { time_s: 4, requires: { all: ['s1', { any: ['s2','s3'] }] } },
    ] },
    { id: 'loose', kind: 'fine' },
  ] };
  assert.equal(neighbours(dependencyGraph(d, 3), 'out').inputs.length, 0);
  const graph = dependencyGraph(d, 4), frames = outline(d, graph);
  assert.equal(frames[1].steps[0].gates.length, 2);
  assert.equal(frames[2].steps.length, 0);
  assert.equal(frames[3].steps[0].step.id, 'loose');
  const { inputs } = neighbours(graph, 'out');
  assert.deepEqual(inputs.map((entry) => entry.id), ['s1','s2','s3']);
  assert.deepEqual(inputs[2].edge, { from: 's3', to: 'logic:out:OR:2' });
});

test('the dependency view includes cross-stage inputs, even when their stage is folded', () => {
  const d = example('coffee'), g = dependencyGraph(d);
  const { connected, free } = dependencyNodes(g);
  assert.equal(free.length, 0);
  const visible = new Set(connected.map(n => n.id));
  for (const { from, to } of g.edges) assert.ok(visible.has(from) && visible.has(to));
  assert.ok(g.edges.some((edge) => edge.from === 'F33' && edge.to === 'F40'));
  assert.equal(g.edges.length, 18);
});

test('wide and nested branches stay intact as timed dependencies change', () => {
  const d = { events: [
    { id: 'A', kind: 'coarse' },
    ...['a','b','c','d','e','f','g'].map((id) => ({ id, kind: 'fine', parent: 'A' })),
    { id: 'end', kind: 'fine', parent: 'A', versions: [
      { time_s: 5, requires: { all: ['a', 'b', 'c', { any: ['d','e'] }, { any: ['f','g'] }] } },
    ] },
  ] };
  const g = dependencyGraph(d, 5);
  const { connected, free } = dependencyNodes(g);
  assert.equal(new Set(connected.map(n => n.id)).size, g.nodes.length);
  assert.equal(connected.filter(n => n.operator === 'OR').length, 2);
  assert.equal(connected.filter(n => n.operator === 'AND').length, 1);
  assert.equal(free.length, 0);
  const early = dependencyNodes(dependencyGraph(d, 3));
  assert.equal(early.connected.length, 0);
  assert.equal(early.free.length, 8);
});
