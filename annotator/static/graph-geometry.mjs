// Diagram coordinates are in unscaled pixels. They never represent video time.
const gap = 10;
const clamp = (v, min, max) => Math.max(min, Math.min(v, max));

export function touches(a, b) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap &&
    Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;
}

export function snapPosition(box, x, y, others, snap = true) {
  const guides = {};
  const point = { ...box, x, y };
  for (const axis of ['x', 'y']) {
    const min = box[axis === 'x' ? 'w' : 'h'] / 2 + gap;
    let pos = clamp(Math.round(point[axis]), min, 100000);
    if (snap) {
      let dist = 7;
      for (const other of others) {
        const delta = Math.abs(other[axis] - point[axis]);
        if (delta < dist && other[axis] >= min) {
          guides[axis] = pos = other[axis];
          dist = delta;
        }
      }
    }
    point[axis] = pos;
  }
  return { point, guides };
}

// Reserve space for new actions and for diamonds introduced by rule edits.
// Prefer the closest free position to the intended drop, without moving neighbours.
export function freePosition(point, boxes, width) {
  const free = p => !boxes.some(other => touches(p, other));
  if (free(point)) return point;
  const candidates = [];
  for (const b of boxes) {
    const dx = (point.w + b.w) / 2 + gap, dy = (point.h + b.h) / 2 + gap;
    candidates.push({ ...point, x: b.x - dx }, { ...point, x: b.x + dx },
      { ...point, y: b.y - dy }, { ...point, y: b.y + dy });
  }
  const distance = p => Math.abs(point.x - p.x) + Math.abs(point.y - p.y);
  return candidates.filter(p => p.x >= point.w / 2 + gap && p.y >= point.h / 2 + gap &&
      (p.x === point.x || p.x + point.w / 2 + gap <= width))
    .sort((a, b) => distance(a) - distance(b)).find(free) || point;
}

function dock(node, horizontal, sign, offset = 0) {
  const delta = ((horizontal ? node.w : node.h) / 2 - (node.gate ? Math.abs(offset) : 0)) * sign;
  return horizontal ? [node.x + delta, node.y + offset] : [node.x + offset, node.y + delta];
}

function intersects(points, box) {
  const left = box.x - box.w / 2 - 3, right = box.x + box.w / 2 + 3;
  const top = box.y - box.h / 2 - 3, bottom = box.y + box.h / 2 + 3;
  return points.some(([x, y], i) => {
    if (!i) return false;
    const [px, py] = points[i - 1];
    return Math.max(px, x) > left && Math.min(px, x) < right &&
      Math.max(py, y) > top && Math.min(py, y) < bottom;
  });
}

function rounded(points) {
  const rows = points.filter(([x,y],i) => !i || x !== points[i - 1][0] || y !== points[i - 1][1]);
  let d = 'M' + rows[0].join(' ');
  for (let i = 1; i < rows.length - 1; i++) {
    const [x,y] = rows[i], [a,b] = rows[i - 1], [c,e] = rows[i + 1];
    const r = Math.min(7, Math.hypot(a-x,b-y) / 2, Math.hypot(c-x,e-y) / 2);
    d += ` L${x + r * Math.sign(a-x)} ${y + r * Math.sign(b-y)} Q${x} ${y} ${x + r * Math.sign(c-x)} ${y + r * Math.sign(e-y)}`;
  }
  return d + ' L' + rows.at(-1).join(' ');
}

// Reattach both ends when a card crosses above or beside its neighbour.
// For obstructed routes, try the outside lanes before drawing a line through a card.
export function manualPath(a, b, boxes = [], spread = 0) {
  const obstacles = boxes.filter(n => n.id !== a.id && n.id !== b.id);
  const horizontal = Math.abs(b.x - a.x) - (a.w + b.w) / 2;
  const vertical = Math.abs(b.y - a.y) - (a.h + b.h) / 2;
  const routes = [];
  const add = (h, first, last, lane) => {
    const start = dock(a, h, first), end = dock(b, h, last, spread);
    const axis = h ? 0 : 1;
    const mid = lane ?? (start[axis] + end[axis]) / 2;
    const u = [...start], v = [...end];
    u[axis] = v[axis] = mid;
    routes.push({ points: [start, u, v, end], h, last });
  };
  for (const h of [horizontal > vertical, horizontal <= vertical]) {
    if ((h ? horizontal : vertical) < 8) continue;
    const sign = Math.sign(h ? b.x - a.x : b.y - a.y);
    add(h, sign, -sign);
  }
  for (const h of [vertical >= horizontal, vertical < horizontal]) {
    const axis = h ? 'x' : 'y', size = h ? 'w' : 'h';
    for (const sign of [-1, 1]) {
      const lane = Math.max(sign * a[axis] + a[size] / 2, sign * b[axis] + b[size] / 2) + 9;
      if (sign * lane > 2) add(h, sign, sign, sign * lane);
    }
  }
  const { points, h, last } = routes.find(r => !obstacles.some(n => intersects(r.points, n))) || routes[0];
  const [x, y] = points.at(-1);
  points.at(-1)[h ? 0 : 1] += last * 4;
  const tip = h ? `M${x} ${y}l${last * 7} -4v8Z` : `M${x} ${y}l-4 ${last * 7}h8Z`;
  return { d: rounded(points), tip };
}
