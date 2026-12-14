import { $, click, esc, icon, notify } from './ui.mjs';
import {
  byId,
  stateAt,
  eventsAt,
  phaseNames,
  logicState,
  dependencyGraph,
  historyFor,
  stepsOf,
  stagesOf,
} from './behavior.mjs';
import { order } from './core.mjs';
import { layout, gateMeaning } from './diagram.mjs';

const name = (e) => esc(e.label || '未命名');
const stateTag = (phase) => `<span class="status status-${phase}">${phaseNames[phase]}</span>`;
const at = (e, t) => e.start <= t && t < e.end;
const isTask = (e) => e?.kind === 'fine' || e?.kind === 'coarse';

// Only the tree preview sees unsaved form values. The scoring and export documents stay untouched.
function previewDoc(doc, edit) {
  if (!edit || edit.kind === 'guide' || edit.kind === 'visual') return doc;
  const old = byId(doc, edit.id);
  if (
    old &&
    old.kind !== edit.kind &&
    doc.events.some((n) => n.parent === old.id || n.gates?.flat().includes(old.id))
  )
    return doc;
  if (!(edit.start >= 0 && edit.end > edit.start && edit.end <= doc.video.duration)) return doc;
  const e = { ...edit };
  if (e.parts?.length === 1) e.parts = [{ ...e.parts[0], start: e.start, end: e.end }];
  return { ...doc, events: order([...doc.events.filter((x) => x.id !== e.id), e]) };
}

// Map the same dependency layout into narrow, top-down columns. Routing waypoints
// are preserved so a long dependency never passes through an unrelated step.
function verticalGraph(model, s, gates, flags, width) {
  const view = (model.layout ??= layout(model.graph));
  const lane = 124;
  const { ranks, tracks, pitch } = view;
  const w = Math.max(width - 4, tracks * lane + 8),
    h = ranks * 90 + 4;
  const x = (v) => w / 2 + ((v.y - view.height / 2) * lane) / pitch;
  const y = (v) => v.rank * 90 + 46;
  const edges = view.edges.map(({ from, to, path }) => {
    const pass = gates.get(from.id);
    const tint =
      pass?.passed || s.done.includes(from.id)
        ? 'met'
        : pass?.lost || s.invalid.includes(from.id)
          ? 'lost'
          : 'pending';
    const spread =
      to.prev.length > 1 ? (to.prev.indexOf(path.at(-2)) / (to.prev.length - 1) - 0.5) * 20 : 0;
    const endX = x(to) + spread;
    const endY = y(to) - 30 + (to.kind === 'logic' ? Math.abs(spread) + 1 : 0);
    let a = x(from),
      b = y(from) + 30,
      d = `M${a} ${b}`;
    for (const v of path.slice(1)) {
      const c = v === to ? endX : x(v),
        f = v === to ? endY - 6 : y(v),
        mid = (b + f) / 2;
      d += ` C${a} ${mid} ${c} ${mid} ${c} ${f}`;
      a = c;
      b = f;
    }
    return `<g class="wire ${tint}"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M${endX} ${endY}l-4 -7h8Z" fill="currentColor"/></g>`;
  });
  const cards = Array.from(view.vertices.values(), (v) => {
    const pos = `style="left:${x(v)}px;top:${y(v)}px"`;
    if (v.kind === 'logic') return gateButton(v, gates.get(v.id), pos);
    const e = model.index.get(v.id);
    return `<button ${pos} class="verticalStep ${flags(e)}" data-live-event="${esc(e.id)}" title="${name(e)}　${e.start} 秒">
      <b>${name(e)}</b>${stateTag(s.phase.get(e.id))}</button>`;
  });
  return `<div class="verticalGraph" style="width:${w}px;height:${h}px"><svg width="${w}" height="${h}" aria-hidden="true">${edges.join('')}</svg>${cards.join('')}</div>`;
}

function gateButton(g, st, position = '') {
  const count = st.hidden ? '未生效' : (st.passed ? '✓ ' : '') + st.count + '/' + st.inputs.length;
  const label = st.hidden ? '尚未生效' : st.passed ? '已满足' : '未满足';
  return `<button class="liveLogic ${st.passed ? 'met' : st.lost ? 'lost' : ''}" ${position} data-live-gate="${esc(g.id)}" data-op="${g.operator}" title="${g.operator}，${gateMeaning[g.operator]}，${label}">
      <b>${g.operator}</b><small>${count}</small></button>`;
}

function prepare(doc, t) {
  const index = new Map(doc.events.map((e) => [e.id, e])),
    graph = dependencyGraph(doc, t);
  const groups = new Map(),
    links = new Map(),
    logic = new Map(),
    times = new Set([0]);
  const attach = (map, id, e) => {
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(e);
  };
  for (const e of order(doc.events)) {
    for (const v of [e.start, e.end, e.from, e.until]) if (Number.isFinite(v)) times.add(v);
    if (e.kind === 'fine') {
      attach(groups, index.get(e.parent)?.kind === 'coarse' ? e.parent : '', e);
      for (const c of historyFor(e)) times.add(c.time);
      for (const rev of e.versions || []) times.add(rev.time_s);
    } else if (!isTask(e) && e.parent) attach(links, e.parent, e);
  }
  for (const n of graph.nodes) if (n.kind === 'logic') attach(logic, n.target, n);
  return { doc, index, graph, groups, links, logic, points: [...times].sort((a, b) => a - b) };
}

function interval(points, t) {
  let a = 0,
    b = points.length;
  while (a < b) {
    const mid = (a + b) >>> 1;
    if (points[mid] <= t) a = mid + 1;
    else b = mid;
  }
  return a;
}

export function liveTree(S, media, side, openPanel) {
  const panel = $('liveTree'),
    body = $('liveBranches'),
    details = $('liveEvidence');
  let mode = 'tree',
    pin = null,
    model,
    source,
    rev,
    draft,
    visibleDialogue,
    band = -1,
    lastFollow = '';
  const collapsed = new Set();
  const focusedEvent = (e) =>
    isTask(e) ? e : model.index.get(e?.kind === 'guide' ? e.targets?.[0] : e?.parent);

  function tick(t, force = false) {
    if (!S.doc || panel.hidden) return;
    const newSelection = draft !== S.edit;
    if (source !== S.doc || rev !== S.doc.revision || newSelection || !model) {
      if (source !== S.doc) {
        collapsed.clear();
        lastFollow = '';
      }
      source = S.doc;
      rev = source.revision;
      draft = S.edit;
      pin = null;
      model = prepare(previewDoc(source, draft), t);
      force = true;
    }
    const cursor = interval(model.points, t);
    if (!force && cursor === band && S.showHistory === visibleDialogue) return;
    if (band !== cursor && model.doc.events.some((e) => e.versions?.length))
      model = prepare(model.doc, t);
    band = cursor;
    visibleDialogue = S.showHistory;
    const doc = model.doc,
      s = stateAt(doc, t, visibleDialogue);
    const gates = logicState(model.graph, s);
    const editing = focusedEvent(draft);
    const related =
      doc.events.find((e) => e.kind === 'error' && at(e, t)) ||
      doc.events.find((e) => e.kind === 'qa' && at(e, t)) ||
      doc.events.find((e) => e.kind === 'error' && e.end <= t && t < e.until);
    const active = stepsOf(doc).filter((n) => eventsAt(n).some((p) => at(p, t)));
    const current =
      active.find((e) => e.id === editing?.id) ||
      active[0] ||
      focusedEvent(related) ||
      stagesOf(doc).find((n) => at(n, t));
    if (S.followTree && current?.kind === 'fine' && current.id !== lastFollow)
      collapsed.delete(current.parent);
    const mark = new Set(active.map((x) => x.id));
    if (current) mark.add(current.id);
    const phaseOf = (e) => s.phase.get(e.id);
    const flags = (e) =>
      [
        mark.has(e.id) ? 'liveNow' : '',
        editing?.id === e.id ? 'liveEditing' : '',
        mark.has(e.id) && phaseOf(e) === 'blocked' ? 'liveConflict' : '',
      ].join(' ');
    const graphAvailable = !!model.graph.edges.length;
    const vertical = mode === 'graph' && graphAvailable;
    $('dependencyMode').disabled = !graphAvailable;
    $('dependencyMode').title = graphAvailable
      ? '查看前置和与或节点'
      : '在“编辑行为树”中添加前置后可查看';
    $('dependencyMode').setAttribute('aria-pressed', String(vertical));
    $('hierarchyMode').setAttribute('aria-pressed', String(!vertical));
    const steps = stepsOf(doc),
      stages = order(stagesOf(doc));
    const preview = draft && side.dirty() ? '编辑预览' : !S.showHistory ? '主测视角' : '任务目标';
    $('liveGoal').innerHTML =
      `<div><small>${preview}</small><span>${s.done.length} / ${steps.length} 步完成</span></div>
     <b title="${esc(doc.goal)}">${esc(doc.goal || '点标题旁的铅笔设置任务目标')}</b>`;
    function step(e) {
      const refs = model.logic.get(e.id) || [];
      return `${refs.map((g) => gateButton(g, gates.get(g.id))).join('')}
        <button class="liveStep ${flags(e)}" data-live-event="${esc(e.id)}" title="${name(e)}　${e.start}–${e.end} 秒">
        <span class="liveDot ${phaseOf(e)}" title="动作状态 · ${phaseNames[phaseOf(e)]}"></span><span class="liveLabel">${name(e)}</span>
        <span class="status${e.reviewed ? ' status-reviewed' : ''}">${e.reviewed ? '已复核' : '待复核'}</span></button>
        ${(model.links.get(e.id) || [])
          .map(
            (
              r
            ) => `<button class="liveRelated ${r.kind} ${related?.id === r.id ? 'showing' : ''}" data-live-event="${esc(r.id)}">
        ${icon(r.kind === 'error' ? 'flag' : 'qa', 13)}<span class="liveLabel">${name(r)}</span></button>`
          )
          .join('')}`;
    }
    function branch(stage) {
      const id = stage?.id || '',
        children = model.groups.get(id) || [];
      const open = !collapsed.has(id);
      return `<section class="liveBranch"><div class="stageLine ${stage ? flags(stage) : ''}"><button class="fold" aria-expanded="${open}" aria-label="${open ? '折叠' : '展开'}${stage ? name(stage) : '未归属'}" data-fold="${esc(id)}">${icon(open ? 'down' : 'chev', 14)}</button>
       ${stage ? `<button class="stageName" data-live-event="${esc(id)}" title="${name(stage)}　${stage.start}–${stage.end} 秒"><b class="liveLabel">${name(stage)}</b><small>${children.filter((x) => phaseOf(x) === 'done').length}/${children.length}</small></button>` : '<b>未关联阶段</b>'}</div>
       ${open ? `<div class="liveChildren">${children.map(step).join('') || '<small>还没有细动作</small>'}</div>` : ''}</section>`;
    }
    const lastY = body.scrollTop,
      lastX = body.scrollLeft;
    const key = document.activeElement?.closest('#liveBranches button')?.dataset;
    body.classList.toggle('mapOpen', vertical);
    if (!steps.length && !stages.length) {
      body.innerHTML = `<div class="empty">${icon('hierarchy', 27)}<p>先标一个阶段，再添加细动作。</p><button id="liveAdd">新增粗标</button></div>`;
      click('liveAdd', () => side.add('coarse'));
    } else {
      body.innerHTML = vertical
        ? verticalGraph(model, s, gates, flags, body.clientWidth)
        : stages.map(branch).join('') + (model.groups.has('') ? branch(null) : '');
    }
    body.scrollTop = lastY;
    body.scrollLeft = lastX;
    if (key)
      Array.from(body.querySelectorAll('button'))
        .find((b) => Object.entries(key).every(([k, v]) => b.dataset[k] === v))
        ?.focus({ preventScroll: true });
    const focus = current || editing;
    for (const el of body.querySelectorAll('[data-live-gate]'))
      el.setAttribute('aria-pressed', String(pin === el.dataset.liveGate));
    const parent = editing?.kind === 'fine' ? model.index.get(editing.parent) : null;
    const invalidDraft =
      draft && !(draft.start >= 0 && draft.end > draft.start && draft.end <= doc.video.duration);
    const previewWarning = invalidDraft
      ? '请检查起止时间，正在显示已保存的区间。'
      : draft?.kind === 'fine' && !parent
        ? '请给细动作选择所属阶段。'
        : draft?.kind === 'fine' && (draft.start < parent.start || draft.end > parent.end)
          ? '细动作的时间超出所属阶段，请核对两者边界。'
          : '';
    const gate = pin && gates.get(pin);
    const target = gate ? model.graph.nodes.find((n) => n.id === pin) : null;
    if (previewWarning) {
      details.innerHTML = `<div class="checkTitle"><b>编辑检查</b></div><p class="warn">${previewWarning}</p>`;
    } else if (gate) {
      const chips = gate.inputs.map((id) => {
        const input = model.index.get(id);
        const passed = gates.get(id)?.passed || s.done.includes(id);
        return `<button class="${passed ? 'yes' : ''}" ${input ? 'data-live-event' : 'data-live-gate'}="${esc(id)}">${passed ? '✓' : '○'} ${input ? name(input) : model.graph.nodes.find((x) => x.id === id)?.operator + ' 条件组'}</button>`;
      });
      details.innerHTML = `<div class="checkTitle"><b>${target.operator}　${gateMeaning[target.operator]}</b><button class="mini" id="unpin" title="回到当前步骤">${icon('close', 16)}</button></div>
      <div class="conditionChips">${chips.join('')}</div>
      <button class="jumpLink" data-configure="${esc(target.target)}">编辑「${name(model.index.get(target.target))}」前置</button>`;
      click('unpin', () => {
        pin = null;
        tick(media.now(), true);
      });
    } else if (focus) {
      const warn = mark.has(focus.id) && phaseOf(focus) === 'blocked';
      const showError = related?.kind === 'error' && focus.id === related.parent;
      const message = warn
        ? '动作已进入标注区间，但必要前置尚未满足。请核对时间或依赖。'
        : showError
          ? related.label + '。' + (related.correction || related.evidence)
          : focus.criterion || focus.evidence || '尚未填写完成标准';
      const changes =
        focus.kind === 'fine'
          ? historyFor(focus).filter((c) => c.state === 'done' || c.state === 'invalid')
          : [];
      details.innerHTML = `<div class="checkTitle"><b>${warn ? '前置冲突' : showError ? (related.skipWindow ? '候选提示，待复核' : '纠正提示') : '核对依据'}</b>
        <button class="jumpLink" data-configure="${esc(focus.id)}">查看节点 ${icon('chev', 13)}</button></div>
        <p class="${warn ? 'warn' : ''}" title="${esc(message)}">${esc(message)}</p>
        ${changes.length > 1 ? `<div class="conditionChips">${changes.map((c) => `<button data-live-time="${c.time}" class="${c.state === 'invalid' ? 'bad' : ''}">${c.time}s ${c.state === 'done' ? '完成' : '失效'}</button>`).join('')}</div>` : ''}`;
    } else {
      details.innerHTML = `<div class="checkTitle"><b>可开始</b></div><p>${esc(s.ready.map((id) => model.index.get(id)?.label).join('、') || '暂无可执行步骤')}</p>`;
    }
    const focusId =
      (newSelection && editing?.id) ||
      (vertical && current?.kind === 'coarse'
        ? s.ready.find((id) => model.index.get(id)?.parent === current.id)
        : current?.id);
    if (S.followTree && !gate && focusId && (force || focusId !== lastFollow)) {
      const el = Array.from(body.querySelectorAll('[data-live-event]')).find(
        (n) => n.dataset.liveEvent === focusId
      );
      if (el) {
        const bounds = body.getBoundingClientRect(),
          r = el.getBoundingClientRect();
        const margin = Math.min(72, body.clientHeight * 0.2);
        if (r.top < bounds.top + margin || r.bottom > bounds.bottom - margin)
          body.scrollTop += r.top - bounds.top - (body.clientHeight - r.height) / 2;
        if (vertical && (r.left < bounds.left || r.right > bounds.right))
          body.scrollLeft += r.left - bounds.left - (body.clientWidth - r.width) / 2;
      }
    }
    lastFollow = focusId;
  }

  panel.addEventListener('click', (ev) => {
    const el = ev.target.closest('button');
    if (!el || !model) return;
    const { liveEvent, liveGate, fold, configure, liveTime } = el.dataset;
    if (liveEvent) {
      const e = model.index.get(liveEvent);
      pin = null;
      if (S.edit?.id === e.id && !['guide', 'visual'].includes(S.edit.kind)) {
        media.seek(e.kind === 'error' ? e.end : e.start);
        tick(media.now(), true);
      } else side.select(e.id);
    } else if (liveGate) {
      pin = liveGate === pin ? null : liveGate;
      tick(media.now(), true);
    } else if (fold !== undefined) {
      if (!collapsed.delete(fold)) collapsed.add(fold);
      tick(media.now(), true);
    } else if (configure) {
      if (side.dirty()) return notify('请先保存当前编辑，再修改节点');
      openPanel('tree', configure);
    } else if (liveTime !== undefined) media.seek(+liveTime);
  });
  click('followTree', () => {
    S.followTree = !S.followTree;
    $('followTree').setAttribute('aria-pressed', String(S.followTree));
    if (S.followTree) {
      collapsed.clear();
      pin = null;
      tick(media.now(), true);
      side.timeChange(media.now(), true);
    }
  });
  const setMode = (v) => {
    mode = v;
    pin = null;
    body.scrollTop = body.scrollLeft = 0;
    tick(media.now(), true);
  };
  click('hierarchyMode', () => setMode('tree'));
  click('dependencyMode', () => setMode('graph'));
  function show(visible) {
    panel.hidden = !visible;
    $('showTree').hidden = visible;
    panel.parentNode.classList.toggle('noTree', !visible);
    if (visible) tick(media.now(), true);
  }
  click('hideTree', () => show(false));
  click('showTree', () => show(true));
  new ResizeObserver(() => {
    if (mode === 'graph') tick(media.now(), true);
  }).observe(body);
  return {
    tick,
    preview() {
      model = null;
      tick(media.now(), true);
    },
  };
}
