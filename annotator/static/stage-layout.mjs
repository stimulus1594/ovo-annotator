// Stage membership is independent of dependency order. A condition belongs
// to its target, even if the inputs are in different or collapsed stages.
export function stageLayout({ graph, stages, groups }) {
  const gates = new Map();
  for (const g of graph.nodes) {
    if (g.kind !== 'logic' || g.unbound) continue;
    if (!gates.has(g.target)) gates.set(g.target, []);
    gates.get(g.target).push(g);
  }
  function phase(id, number) {
    const steps = (groups.get(id) || []).map((step) => ({ step, gates: gates.get(step.id) || [] }));
    return { id, number, steps };
  }
  const result = stages.map((s, i) => phase(s.id, i + 1));
  if (groups.has('')) result.push(phase('', 0));
  return result;
}

// Keep every connected node in the same DAG, including cross-stage inputs.
// Independent actions wrap separately without inventing chronological edges.
export function dependencyNodes({ nodes, edges }) {
  const ids = new Set(edges.flatMap(({ from, to }) => [from, to]));
  const connected = [], free = [];
  for (const node of nodes) (ids.has(node.id) ? connected : free).push(node);
  return { connected, free };
}

// Project one level of step relationships, walking through AND/OR operators
// only. Keep the original edge endpoints so unlink always edits the right rule.
export function neighbours(graph, focus) {
  const vertices = new Map(graph.nodes.map((node) => [node.id, node]));
  const incoming = new Map();
  for (const edge of graph.edges) {
    if (!incoming.has(edge.to)) incoming.set(edge.to, []);
    incoming.get(edge.to).push(edge);
  }
  const inputs = [], outputs = [];
  function visit(id) {
    for (const edge of incoming.get(id) || []) {
      const node = vertices.get(edge.from);
      if (node.kind === 'logic') visit(node.id);
      else inputs.push({ id: node.id, edge });
    }
  }
  visit(focus);
  for (const edge of graph.edges) {
    if (edge.from !== focus) continue;
    const target = vertices.get(edge.to);
    outputs.push({ id: target.target || target.id, edge });
  }
  return { inputs, outputs };
}
