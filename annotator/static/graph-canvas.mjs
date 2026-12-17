import { $, click, notify } from './ui.mjs';
import { freePosition, manualPath, snapPosition, touches } from './graph-geometry.mjs';

const nodeSelector = '.verticalStep, .liveLogic';
const idOf = el => el?.dataset.liveEvent || el?.dataset.liveGate;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const svgNS = 'http://www.w3.org/2000/svg';
function svgChild(root, tag, attrs) {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  root.append(el);
  return el;
}

// Presentation state is deliberately outside the annotation document. A move
// can be undone like a link, without creating a new annotation or review.
export function graphCanvas({ S, pane, media, nodes, tools, side, remember, refresh, isSelected, select }) {
  let key, owner, canvas, svg, drag, draftDrop, lastTap;
  let positions = new Map(), scale = 1;
  let points = new Map(), wires = [], natural;
  const tip = $('graphTip');
  const hint = 'Shift 多选步骤后点「与」或「或」 · 拖蓝点连线';
  const snapshot = () => ({ positions: [...positions] });
  function persist() {
    try {
      if (!positions.size && scale === 1) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify({ ...snapshot(), scale }));
    } catch {
      notify('本机存储空间不足，排版仅在本次打开时保留');
    }
  }
  function load() {
    const next = 'ovo:canvas:' + JSON.stringify([S.doc.video.id, S.doc.author]);
    if (key === next) {
      owner = S.doc;
      return;
    }
    key = next;
    if (owner === S.doc) return persist(); // First edit of a built-in sample creates a copy.
    owner = S.doc;
    draftDrop = null;
    positions = new Map();
    scale = 1;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Number.isFinite(saved?.scale)) scale = clamp(saved.scale, 0.4, 2);
      for (const [id, p] of saved?.positions || []) {
        if (typeof id === 'string' && p.x >= 0 && p.y >= 0 && p.x <= 100000 && p.y <= 100000 &&
            [p.x, p.y, p.w].every(Number.isFinite) && p.w >= 55 && p.w <= 200) positions.set(id, { x: p.x, y: p.y, w: p.w });
      }
    } catch { positions.clear(); }
  }
  function restore(saved) {
    const before = snapshot();
    positions = new Map(saved.positions);
    persist();
    refresh();
    return before;
  }
  function keepPositions() {
    positions = new Map([...points].map(([id, { x, y, w }]) => [id, { x, y, w }]));
    persist();
  }
  function scaleButtons() {
    $('graphScale').textContent = Math.round(scale * 100) + '%';
    $('graphMinus').disabled = scale <= 0.4;
    $('graphPlus').disabled = scale >= 2;
    $('graphArrange').disabled = !positions.size;
  }
  function zoom(next, pivot) {
    if (!canvas || drag || pane.hidden) return;
    const rect = pane.getBoundingClientRect();
    const x = pivot?.clientX ?? rect.left + rect.width / 2;
    const y = pivot?.clientY ?? rect.top + rect.height / 2;
    const anchor = pointAt(x, y);
    scale = clamp(Math.round(next * 10) / 10, 0.4, 2);
    canvas.style.zoom = scale;
    const box = canvas.getBoundingClientRect();
    pane.scrollLeft += box.left + anchor.x * scale - x;
    pane.scrollTop += box.top + anchor.y * scale - y;
    scaleButtons();
    persist();
  }
  click('graphMinus', () => zoom(scale - 0.1));
  click('graphPlus', () => zoom(scale + 0.1));
  click('graphScale', () => zoom(1));
  click('graphArrange', () => {
    if (!positions.size || drag || nodes.busy() || tools.busy()) return;
    remember(snapshot());
    restore({ positions: [] });
    notify('已自动排版，可撤销');
  });
  pane.addEventListener('wheel', event => {
    if (!(event.ctrlKey || event.metaKey) || !canvas) return;
    event.preventDefault();
    zoom(scale + (event.deltaY > 0 ? -0.1 : 0.1), event);
  }, { passive: false });

  function pointAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    return { x: (x - rect.left) / scale, y: (y - rect.top) / scale };
  }
  function position(p) {
    p.el.style.left = p.x + 'px';
    p.el.style.top = p.y + 'px';
    p.el.style.width = p.w + 'px';
  }
  function redraw() {
    const boxes = [...points.values()];
    const width = Math.max(natural.width, ...boxes.map(p => p.x + p.w / 2 + 12));
    const height = Math.max(natural.height, ...boxes.map(p => p.y + p.h / 2 + 18));
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    for (const line of wires) {
      const { d, tip } = manualPath(points.get(line.from), points.get(line.to), boxes, line.offset);
      line.el.children[0].setAttribute('d', d);
      line.el.children[1].setAttribute('d', d);
      line.el.children[2].setAttribute('d', tip);
    }
  }
  function addGrips() {
    const line = wires.find(w => w.el.getAttribute('aria-pressed') === 'true');
    if (!line || points.get(line.from).gate) return;
    const path = line.el.firstElementChild;
    const length = path.getTotalLength();
    for (const end of ['from', 'to']) {
      const p = path.getPointAtLength(end === 'from' ? 3 : length - 1);
      svgChild(line.el, 'circle', { class: 'wireGrip', 'data-grip': end, cx: p.x, cy: p.y, r: 5 });
    }
    points.get(line.from).el.classList.add('gripSource');
  }

  function mount(scroll) {
    if (drag) abort();
    load();
    canvas = pane.querySelector('.verticalGraph');
    for (const id of ['graphMinus','graphScale','graphPlus','graphArrange']) $(id).disabled = !canvas;
    if (!canvas) return;
    svg = canvas.querySelector('.flowLines');
    natural = { width: parseFloat(canvas.style.width), height: parseFloat(canvas.style.height) };
    const stepWidth = parseFloat(canvas.style.getPropertyValue('--step-width'));
    points = new Map();
    for (const el of canvas.querySelectorAll(nodeSelector)) {
      const id = idOf(el), gate = !!el.dataset.liveGate;
      points.set(id, { id, el, gate, x: parseFloat(el.style.left), y: parseFloat(el.style.top),
        w: gate ? 60 : stepWidth, h: 60 });
    }
    const incoming = new Map();
    wires = [...svg.querySelectorAll('.wire')].map(el => {
      const { from, to } = el.dataset;
      if (!incoming.has(to)) incoming.set(to, []);
      const line = { el, from, to, offset: 0 };
      incoming.get(to).push(line);
      return line;
    });
    for (const rows of incoming.values()) {
      if (rows.length < 2) continue;
      rows.sort((a, b) => points.get(a.from).x - points.get(b.from).x);
      rows.forEach((line, i) => line.offset = (i / (rows.length - 1) - 0.5) * 20);
    }
    if (draftDrop && !points.has(draftDrop.id)) draftDrop = null;
    if (positions.size || draftDrop) {
      const placed = [];
      for (const item of points.values()) {
        const saved = positions.get(item.id);
        if (saved) {
          Object.assign(item, saved);
          placed.push(item);
        }
      }
      for (const item of points.values()) {
        if (positions.has(item.id)) continue;
        let at = item.id === draftDrop?.id ? draftDrop : item;
        if (item.el.classList.contains('junction')) {
          const inputs = incoming.get(item.id).map(w => points.get(w.from));
          at = { x: inputs.reduce((sum,p) => sum + p.x, 0) / inputs.length,
            y: Math.max(...inputs.map(p => p.y)) + 90 };
        }
        const { point } = snapPosition(item, at.x, at.y, placed, false);
        if (item.el.classList.contains('junction')) {
          while (placed.some(p => touches(p, point))) point.y += 80;
          Object.assign(item, point);
        } else Object.assign(item, freePosition(point, placed, natural.width));
        placed.push(item);
      }
      for (const item of placed) position(item);
      redraw();
      if (draftDrop && S.doc.events.some(e => e.id === draftDrop.id)) {
        keepPositions();
        draftDrop = null;
      }
    }
    canvas.style.zoom = scale;
    scaleButtons();
    addGrips();
    tip.textContent = hint;
    pane.scrollLeft = scroll.x;
    pane.scrollTop = scroll.y;
  }

  let suppress = false, frame = 0;
  function preventClick() {
    suppress = true;
    setTimeout(() => { suppress = false; }, 0);
  }
  function highlight(target, invalid = false) {
    if (drag.target === target && drag.invalid === invalid) return;
    drag.target?.classList.remove('connectTarget', 'connectInvalid');
    drag.target = target;
    drag.invalid = invalid;
    target?.classList.add(invalid ? 'connectInvalid' : 'connectTarget');
  }
  function findTarget(event, cursor) {
    const direct = document.elementFromPoint(event.clientX, event.clientY)?.closest(nodeSelector);
    if (direct && canvas.contains(direct)) return points.get(idOf(direct));
    const bounds = pane.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) return null;
    let nearest = null, best = 13 / scale;
    for (const box of points.values()) {
      if (box.id === drag.source) continue;
      const dx = Math.max(0, Math.abs(box.x - cursor.x) - box.w / 2);
      const dy = Math.max(0, Math.abs(box.y - cursor.y) - box.h / 2);
      const d = Math.hypot(dx, dy);
      if (d < best) {
        nearest = box;
        best = d;
      }
    }
    return nearest;
  }
  function showMove(event, cursor) {
    const { item, other, origin, at } = drag;
    const stage = item.gate ? null : document.elementFromPoint(event.clientX, event.clientY)
      ?.closest('#hierarchyPane .liveBranch[data-stage]:not([data-stage=""])');
    highlight(stage || null);
    drag.stage = stage?.dataset.stage;
    const { point, guides } = snapPosition(item, origin.x + cursor.x - at.x,
      origin.y + cursor.y - at.y, other, !event.altKey);
    Object.assign(item, drag.stage ? origin : point);
    position(item);
    redraw();
    item.el.classList.toggle('colliding', !drag.stage && other.some(b => touches(item, b)));
    drag.overlay.replaceChildren();
    if (drag.stage) {
      tip.textContent = '松开移到「' + stage.querySelector('b').textContent + '」';
      return;
    }
    tip.textContent = '拖动排版 · 按住 Alt 暂停吸附 · Esc 取消';
    if (guides.x != null) svgChild(drag.overlay, 'line',
      { x1: item.x, x2: item.x, y1: 0, y2: '100%', class: 'snapGuide' });
    if (guides.y != null) svgChild(drag.overlay, 'line',
      { x1: 0, x2: '100%', y1: item.y, y2: item.y, class: 'snapGuide' });
  }
  function showLink(event, cursor) {
    const target = findTarget(event, cursor);
    const { edge, end, source } = drag;
    const origin = points.get(end === 'from' ? edge.to : source);
    // Checking only when the pointer enters a different node keeps pointer
    // movement cheap. The real drop always revalidates before committing.
    if (drag.target !== target?.el) {
      drag.target?.classList.remove('joinHover');
      if (!edge && !origin.gate && target && target.id !== source) target.el.classList.add('joinHover');
    }
    const zone = edge ? null : document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-join]');
    const operator = zone?.dataset?.join;
    if (drag.target !== target?.el || drag.operator !== operator) {
      drag.zone?.classList.remove('joinSelected');
      zone?.classList.add('joinSelected');
      drag.zone = zone;
      drag.operator = operator;
      drag.error = target ? nodes.linkError(drag, target.id) : '';
    }
    const bad = !!drag.error;
    highlight(target?.el, bad);
    tip.textContent = bad ? drag.error : target ? (operator ? '松开添加 ' + operator + ' 到「' : '松开连接「') +
      target.el.querySelector('b').textContent + '」' : '拖到目标节点松开 · Esc 取消';
    const endpoint = target || { ...cursor, w: 0, h: 0 };
    const a = end === 'from' ? endpoint : origin;
    const b = end === 'from' ? origin : endpoint;
    const path = manualPath(a, b);
    drag.overlay.setAttribute('class', 'previewLink' + (bad ? ' invalid' : target ? ' snapped' : ''));
    drag.overlay.firstElementChild.setAttribute('d', path.d);
    drag.overlay.lastElementChild.setAttribute('d', path.tip);
  }
  function updateDrag(event) {
    const at = pointAt(event.clientX, event.clientY);
    if (drag.type === 'move') showMove(event, at);
    else if (drag.type === 'link') showLink(event, at);
    else {
      pane.scrollLeft = drag.left + drag.x - event.clientX;
      pane.scrollTop = drag.top + drag.y - event.clientY;
    }
  }
  // Scroll while the pointer stays at an edge, so a distant step remains a
  // valid drop target even when playback is paused and follow is enabled.
  function scrollEdge() {
    if (!drag?.moving || drag.type === 'pan') return;
    const r = pane.getBoundingClientRect(), { event } = drag;
    const velocity = (n, lo, hi) => n < lo - 3 || n > hi + 3 ? 0 :
      n < lo + 24 ? -8 : n > hi - 24 ? 8 : 0;
    const dx = velocity(event.clientX, r.left, r.right);
    const dy = velocity(event.clientY, r.top, r.bottom);
    if (dx || dy) {
      const x = pane.scrollLeft, y = pane.scrollTop;
      pane.scrollBy(dx, dy);
      if (x !== pane.scrollLeft || y !== pane.scrollTop) updateDrag(event);
    }
    frame = requestAnimationFrame(scrollEdge);
  }

  pane.addEventListener('pointerdown', event => {
    suppress = false;
    if (event.target.closest('.inputPick') || event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (event.button !== 0 || !event.isPrimary || !canvas || drag || nodes.busy() || tools.busy()) return;
    const el = event.target.closest(nodeSelector);
    const port = event.target.closest('.connectPort');
    const grip = event.target.closest('[data-grip]');
    if (event.target.closest('.wire') && !grip) return;
    if (port || grip) {
      if (!nodes.guard()) return;
    }
    const item = points.get(idOf(el));
    const line = grip?.closest('.wire');
    const edge = line && { from: line.dataset.from, to: line.dataset.to };
    const type = port || grip ? 'link' : item ? 'move' : 'pan';
    drag = {
      type, item, edge, line, end: grip?.dataset.grip, source: edge?.from || item?.id,
      pointer: event.pointerId, x: event.clientX, y: event.clientY,
      at: pointAt(event.clientX, event.clientY), left: pane.scrollLeft, top: pane.scrollTop,
      time: media.now(), doc: S.doc, rev: S.doc.revision,
    };
    // Capture on press so the first motion may cross straight into the tree.
    // Keep ordinary clicks on the card itself for selection and keyboard focus.
    drag.capture = el || pane;
    drag.capture.setPointerCapture(event.pointerId);
    if (type === 'link') event.preventDefault();
  });
  pane.addEventListener('pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (!drag.moving) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
      drag.moving = true;
      media.pause();
      drag.time = media.now();
      pane.classList.add('canvasDragging', 'drag-' + drag.type);
      drag.overlay = svgChild(svg, 'g', { 'pointer-events': 'none' });
      if (drag.type === 'move') {
        drag.origin = { x: drag.item.x, y: drag.item.y };
        drag.other = [...points.values()].filter(b => b !== drag.item);
        drag.item.el.classList.add('movingCard');
      } else if (drag.type === 'link') {
        drag.line?.classList.add('rewiring');
        svgChild(drag.overlay, 'path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2 });
        svgChild(drag.overlay, 'path', { fill: 'currentColor' });
      }
      frame = requestAnimationFrame(scrollEdge);
    }
    drag.event = event;
    updateDrag(event);
    event.preventDefault();
  });
  function finish() {
    const state = drag;
    drag = null;
    cancelAnimationFrame(frame);
    if (state.capture.hasPointerCapture(state.pointer)) state.capture.releasePointerCapture(state.pointer);
    pane.classList.remove('canvasDragging', 'drag-' + state.type);
    state.overlay?.remove();
    state.line?.classList.remove('rewiring');
    state.target?.classList.remove('connectTarget', 'connectInvalid', 'joinHover');
    state.zone?.classList.remove('joinSelected');
    state.item?.el.classList.remove('movingCard', 'colliding');
    tip.textContent = hint;
    return state;
  }
  function abort() {
    if (!drag) return false;
    const state = finish();
    if (state.moving) {
      preventClick();
      if (state.type === 'move' && canvas.isConnected) refresh();
      pane.scrollLeft = state.left;
      pane.scrollTop = state.top;
    }
    return true;
  }
  pane.addEventListener('pointerup', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (drag.moving) updateDrag(event);
    const state = finish();
    const { source, type, item, edge, end, time, target, stage } = state;
    if (state.doc !== S.doc || state.rev !== S.doc.revision) return;
    if (!state.moving) {
      if (type === 'link') {
        preventClick();
        if (!edge) nodes.startLink(source);
      }
      return;
    }
    preventClick();
    lastTap = null;
    if (type === 'pan') return;
    if (type === 'link') {
      if (!target) return;
      if (time !== media.now()) return notify('播放位置已变化，请重新连线');
      if (state.invalid) return notify(state.error);
      nodes.drop({ source, target: idOf(target), time, edge, end, operator: state.operator });
      return;
    }
    if (stage) {
      refresh();
      nodes.drop({ source, stage, time });
      return;
    }
    const point = freePosition(item, state.other, natural.width);
    if (point.x === state.origin.x && point.y === state.origin.y) return refresh();
    remember(snapshot());
    Object.assign(item, point);
    position(item);
    redraw();
    keepPositions();
    scaleButtons();
    select(item.id);
    pane.focus({ preventScroll: true });
  });
  pane.addEventListener('lostpointercapture', event => {
    if (drag?.pointer === event.pointerId) abort();
  });
  pane.addEventListener('pointercancel', abort);
  window.addEventListener('blur', abort);
  window.addEventListener('pointerup', event => {
    if (drag?.pointer === event.pointerId) abort();
  });

  // Selecting a step seeks and redraws the diagram. Recognize a second click
  // by node identity even when the original DOM element has been replaced.
  pane.addEventListener('click', event => {
    if (suppress || event.target.closest('.connectPort, .wireGrip')) {
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    if (nodes.busy() || tools.busy() || event.shiftKey || event.ctrlKey || event.metaKey) return;
    const el = event.target.closest('.verticalStep');
    const id = el?.dataset.liveEvent;
    if (id && event.detail && lastTap?.id === id && event.timeStamp - lastTap.time < 420) {
      event.stopPropagation();
      lastTap = null;
      if (nodes.guard()) side.select(id);
    } else lastTap = id ? { id, time: event.timeStamp } : null;
  }, true);
  pane.addEventListener('dblclick', event => {
    if (event.target.closest('button,.wire') || nodes.busy() || tools.busy() || !nodes.guard()) return;
    const at = canvas ? pointAt(event.clientX, event.clientY) : null;
    side.add('fine');
    if (at && S.edit?.kind === 'fine') {
      draftDrop = { ...at, id: S.edit.id };
      refresh();
    }
  });
  pane.addEventListener('keydown', event => {
    if (nodes.busy() || tools.busy() || !isSelected()) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.stopPropagation();
      event.preventDefault();
      $('deleteNode').click();
      $('nodeOperation').querySelector('[data-node-action=apply]')?.focus({ preventScroll: true });
    }
  });
  return { mount, restore, abort, moving: () => !!drag?.moving };
}
