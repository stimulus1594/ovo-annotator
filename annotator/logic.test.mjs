import test from 'node:test';
import assert from 'node:assert/strict';
import { dependencyGraph, logicState, stateAt, prerequisites, planFor } from './static/behavior.mjs';
import { example, readDoc } from './static/core.mjs';

function graphFor(groups) {
  const step = (id) => ({ kind: 'fine', id, label: id });
  const events = [...'ABCDE'].map(step);
  const target = { ...step('out'), gates: groups };
  return dependencyGraph({ events: [...events, target] });
}

test('a serial edge connects two steps directly without an empty operator', () => {
  assert.deepEqual(graphFor([]).edges, []);
  const serial = graphFor([['A']]);
  assert.equal(serial.nodes.length, 6);
  assert.deepEqual(serial.edges, [{ from: 'A', to: 'out' }]);
});

test('each OR has its own inputs and output; an AND joins the alternatives and the required step', () => {
  const groups = [['A'], ['B', 'C'], ['D', 'E']];
  const graph = graphFor(groups);
  const joins = graph.nodes.filter((n) => n.kind === 'logic');
  assert.deepEqual(
    joins.map((n) => n.operator),
    ['OR', 'OR', 'AND']
  );
  const [first, second, both] = joins.map((n) => n.id);
  const inputs = (id) => graph.edges.filter((e) => e.to === id).map((e) => e.from);
  assert.deepEqual(inputs(first), ['B', 'C']);
  assert.deepEqual(inputs(second), ['D', 'E']);
  assert.deepEqual(inputs(both), ['A', first, second]);
  assert.deepEqual(inputs('out'), [both]);
  for (let mask = 0; mask < 32; mask++) {
    const done = [...'ABCDE'].filter((_, i) => mask & (1 << i));
    const st = logicState(graph, { done, invalid: [], phase: new Map() });
    assert.equal(st.get(both).passed, prerequisites({ gates: groups }, new Set(done)));
  }
});

test('one OR needs no AND, and losing one option is harmless while another is valid', () => {
  const graph = graphFor([['A', 'B']]);
  assert.deepEqual(
    graph.nodes.filter((n) => n.kind === 'logic').map((n) => n.operator),
    ['OR']
  );
  const states = logicState(graph, { phase: new Map(), done: ['B'], invalid: ['A'] });
  const [state] = states.values();
  assert.equal(state.count, 1);
  assert.ok(state.passed && !state.lost);
});

test('live operator status follows the timestamp without adding steps to scoring or saved events', () => {
  for (const [id, target, checks] of [
    [
      'coffee',
      'F29',
      [
        [33.162, 1, false],
        [34.4, 2, true],
      ],
    ],
    [
      'printer',
      'F14',
      [
        [12.701, 0, false],
        [14.777, 1, false],
        [17.7, 2, true],
      ],
    ],
  ]) {
    const doc = example(id),
      graph = dependencyGraph(doc);
    const gate = graph.nodes.find((n) => n.target === target);
    assert.equal(gate.operator, 'AND');
    for (const [at, count, passed] of checks) {
      const state = stateAt(doc, at);
      const st = logicState(graph, state).get(gate.id);
      assert.equal(st.count, count);
      assert.equal(st.passed, passed);
      assert.equal(state.ready.includes(target), passed);
      assert.ok(!planFor(doc, at, true).steps.some((e) => e.id === gate.id));
      if (at === 12.701) assert.ok(st.lost);
    }
    assert.deepEqual(readDoc({ ...doc, dependencyGraph: graph }, doc.video), doc);
  }
});
