import { esc } from './ui.mjs';
import { dependencyGraph, logicState, phaseNames } from './behavior.mjs';

const pitch = 114,
  gap = 58,
  padding = 14,
  gateSize = 88,
  stepWidth = 158;
export const gateMeaning = { AND: '需全部满足', OR: '满足一项即可' };

// Place the longest chain left to right. Reserve an empty lane in intervening
// columns for long edges (e.g. a single prerequisite beside an OR branch).
export function layout(graph) {
  const vertices = new Map(
    graph.nodes.map((n) => [
      n.id,
      {
        ...n,
        rank: 0,
        prev: [],
        next: [],
        width: n.kind === 'logic' ? gateSize : stepWidth,
      },
    ])
  );
  const edges = graph.edges.map(({ from, to }) => ({ from: vertices.get(from), to: vertices.get(to) }));
  for (const { from, to } of edges) {
    from.next.push(to);
    to.prev.push(from);
  }
  const queue = [];
  for (const v of vertices.values()) {
    v.degree = v.prev.length;
    if (!v.degree) queue.push(v);
  }
  let maxRank = 0;
  for (const v of queue) {
    for (const child of v.next) {
      child.rank = Math.max(child.rank, v.rank + 1);
      maxRank = Math.max(maxRank, child.rank);
      if (--child.degree === 0) queue.push(child);
    }
  }
  if (queue.length !== vertices.size) throw Error('请先消除循环依赖');
  const columns = Array.from({ length: maxRank + 1 }, () => []);
  for (const v of vertices.values()) columns[v.rank].push(v);
  for (const edge of edges) {
    const { from, to } = edge;
    edge.path = [from];
    for (let rank = from.rank + 1; rank < to.rank; rank++) {
      const via = { rank, width: 0, prev: [], next: [] };
      columns[rank].push(via);
      edge.path.push(via);
    }
    edge.path.push(to);
    if (edge.path.length <= 2) continue;
    from.next[from.next.indexOf(to)] = edge.path[1];
    to.prev[to.prev.indexOf(from)] = edge.path.at(-2);
    for (let i = 1; i < edge.path.length - 1; i++) {
      edge.path[i].prev = [edge.path[i - 1]];
      edge.path[i].next = [edge.path[i + 1]];
    }
  }
  const height = Math.max(2, ...columns.map((c) => c.length)) * pitch + 16;
  let left = padding;
  const position = (col) => {
    col.forEach((v, i) => (v.y = height / 2 + (i - (col.length - 1) / 2) * pitch));
  };
  for (const col of columns) {
    const width = Math.max(...col.map((v) => v.width));
    for (const v of col) v.x = left + (width - v.width) / 2;
    position(col);
    left += width + gap;
  }
  // Keep siblings together and avoid criss-crossing otherwise independent paths.
  for (const direction of ['prev', 'next', 'prev']) {
    for (const col of direction === 'prev' ? columns : [...columns].reverse()) {
      const average = (v) =>
        v[direction].length ? v[direction].reduce((s, n) => s + n.y, 0) / v[direction].length : v.y;
      col.sort((a, b) => average(a) - average(b));
      position(col);
    }
  }
  for (const v of vertices.values()) v.prev.sort((a, b) => a.y - b.y);
  return {
    vertices,
    edges,
    width: left - gap + padding,
    height,
    pitch,
    tracks: (height - 16) / pitch,
    ranks: columns.length,
  };
}

function route(edge) {
  const { from, to, path } = edge;
  const index = to.prev.indexOf(path.at(-2));
  const offset = to.prev.length === 1 ? 0 : ((2 * index) / (to.prev.length - 1) - 1) * 14;
  const endX = to.x + (to.kind === 'logic' ? Math.abs(offset) + 1 : 0);
  const endY = to.y + offset;
  let x = from.x + from.width,
    y = from.y;
  let d = `M${x} ${y}`;
  for (const point of path.slice(1)) {
    const ex = point === to ? endX - 8 : point.x;
    const ey = point === to ? endY : point.y;
    const turn = Math.min((ex - x) * 0.54, 54);
    d += ` C${x + turn} ${y} ${ex - turn} ${ey} ${ex} ${ey}`;
    x = ex;
    y = ey;
  }
  return `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2"/><path fill="currentColor" d="M${endX} ${endY}l-9 -4.5v9Z"/>`;
}

export function renderDiagram(doc, snapshot, focus) {
  const graph = dependencyGraph(doc, snapshot.time),
    states = logicState(graph, snapshot);
  const { vertices, edges, width, height } = layout(graph);
  function name(id) {
    const n = vertices.get(id);
    return n.kind === 'step' ? n.label : n.operator === 'OR' ? '第 ' + n.group + ' 组 OR' : 'AND';
  }
  const colors = (id) => {
    const gate = states.get(id);
    if (gate?.passed || snapshot.done.includes(id)) return 'met';
    if (gate?.lost || snapshot.invalid.includes(id)) return 'lost';
    return 'pending';
  };
  const lines = edges.map((edge) => {
    const source = edge.from.id,
      target = edge.to.id;
    return `<g data-from="${esc(source)}" data-to="${esc(target)}" class="wire ${colors(source)}">${route(edge)}</g>`;
  });
  const cards = Array.from(vertices.values(), (v) => {
    const id = esc(v.id),
      state = snapshot.phase.get(v.id);
    const attrs = `data-node="${id}" aria-pressed="${v.id === focus}" style="left:${v.x}px;top:${v.y - 44}px;width:${v.width}px"`;
    if (v.kind === 'step') {
      return `<button class="flowCard" ${attrs} title="${esc(v.label)}"><small>${id}</small><b>${esc(v.label)}</b><span class="status status-${state}">${phaseNames[state]}</span></button>`;
    }
    const st = states.get(v.id);
    const txt = st.hidden ? '尚未生效' : st.passed ? '已满足' : '未满足';
    const description = `${v.operator}，${gateMeaning[v.operator]}。${st.inputs.map(name).join('、')}，${txt}，用于${name(v.target)}`;
    return `<button class="flowGate ${colors(v.id)}" data-op="${v.operator}" ${attrs}
        aria-label="${esc(description)}" title="${esc(description)}">
        <b>${v.operator}</b><span>${st.hidden ? '未生效' : (st.passed ? '✓ ' : '') + st.count + ' / ' + st.inputs.length}</span>
      </button>`;
  });
  const html = `<div id="flowPane" tabindex="0" aria-label="步骤和逻辑节点"><div id="flowContent" style="width:${width}px;height:${height}px">
    <svg width="${width}" height="${height}" aria-hidden="true">${lines.join('')}</svg>${cards.join('')}</div></div>`;
  return { html, vertices, width, states, colors, name };
}

export function focusDiagram(view, focus, fit) {
  const pane = document.getElementById('flowPane');
  const content = document.getElementById('flowContent');
  content.style.zoom = fit ? Math.min(1, (pane.clientWidth - 4) / view.width) : 1;
  if (fit) {
    pane.scrollLeft = 0;
    pane.scrollTop = 0;
    return;
  }
  const selected = view.vertices.get(focus);
  if (!selected) return;
  // Keep both input branches in view when opening the step after a junction.
  const v = selected.kind === 'step' && selected.prev[0]?.kind === 'logic' ? selected.prev[0] : selected;
  // Include its upstream branches and one successor where there is room.
  const right = v.x + v.width + gap + stepWidth + padding;
  const near = v.x + v.width / 2 - pane.clientWidth / 2;
  pane.scrollLeft = Math.max(near, Math.min(v.x - padding, right - pane.clientWidth));
  pane.scrollTop = selected.y - pane.clientHeight / 2;
}
