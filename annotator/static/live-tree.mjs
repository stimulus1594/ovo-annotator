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
import { graphCanvas } from './graph-canvas.mjs';
import { nodeTools } from './node-tools.mjs';
import { graphTools, wire } from './graph-tools.mjs';
import { layout, gateMeaning } from './diagram.mjs';
import { stageLayout, dependencyNodes } from './stage-layout.mjs';
import { baseRule, leaves } from './requirements.mjs';

const name = (e) => esc(e.label || '未命名');
const at = (e, t) => e.start <= t && t < e.end;
const isTask = (e) => e?.kind === 'fine' || e?.kind === 'coarse';

// Only the tree preview sees unsaved form values. The scoring and export documents stay untouched.
function previewDoc(doc, edit) {
  if (!edit || edit.kind === 'guide' || edit.kind === 'visual') return doc;
  const old = byId(doc, edit.id);
  if (
    old &&
    old.kind !== edit.kind &&
    (doc.junctions?.some(j => j.inputs.includes(old.id)) ||
    doc.events.some((n) => n.parent === old.id || leaves(baseRule(n)).includes(old.id) ||
      n.versions?.some((v) => leaves(v.requires).includes(old.id))))
  )
    return doc;
  if (!(edit.start >= 0 && edit.end > edit.start && edit.end <= doc.video.duration)) return doc;
  const e = { ...edit };
  if (e.parts?.length === 1) e.parts = [{ ...e.parts[0], start: e.start, end: e.end }];
  return { ...doc, events: order([...doc.events.filter((x) => x.id !== e.id), e]) };
}

// Project the complete dependency graph vertically, independently of the folded tree.
function verticalGraph(model, s, gates, flags, width, reviewMode) {
  // Before linking, independent steps occupy a wrapping grid. A long
  // list of new annotations must not push connected branches off screen.
  if (!model.layout) {
    const { connected, free } = dependencyNodes(model.graph);
    const view = connected.length ? layout({ nodes: connected, edges: model.graph.edges }) :
      { ranks: 0, tracks: 2, edges: [], vertices: new Map() };
    model.layout = { view, free };
  }
  const { view, free } = model.layout;
  const { ranks, tracks, pitch } = view;
  const lane = Math.max(tracks > 2 ? 76 : 98, Math.min(178, Math.floor((width - 12) / tracks)));
  const w = Math.max(width - 4, tracks * lane + 8);
  const columns = Math.max(1, Math.floor((width - 8) / lane));
  const h = (ranks + Math.ceil(free.length / columns)) * 90 + 4;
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
      to.prev.length > 1 ? (to.prev.indexOf(path.at(-2)) / (to.prev.length - 1) - 0.5) * (to.prev.length > 2 ? 36 : 20) : 0;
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
    const cross = model.owners.get(from.id) !== model.owners.get(to.id);
    const style = (reviewMode ? tint : '') + (cross ? ' cross' : '');
    return wire(from.id, to.id, style, d, `M${endX} ${endY}l-4 -7h8Z`, 1.7);
  });
  function card(v, left, top) {
    const pos = `style="left:${left}px;top:${top}px"`;
    if (v.kind === 'logic') return gateButton(v, gates.get(v.id), reviewMode, pos);
    const e = model.index.get(v.id);
    const state = reviewMode ? phaseNames[s.phase.get(e.id)] : (e.reviewed ? '已确认' : '草稿');
    const title = `${name(e)}　${e.start}–${e.end} 秒 · ${state}`;
    const timespan = `${e.start}–${e.end} s`;
    const info = reviewMode ? state : timespan.length * 6 < lane - 26 ? timespan : `${e.start} s`;
    return `<button ${pos} class="verticalStep ${flags(e)}" data-live-event="${esc(e.id)}" title="${title}">
      <span class="inputPick" role="checkbox" aria-checked="false" aria-label="选为条件输入" title="勾选多个输入，或按住 Shift 点选"></span>
      <b>${name(e)}</b><small>${info}</small>
      ${v.prev?.length ? '<span class="joinChoices" aria-hidden="true"><span data-join="AND">与</span><span data-join="OR">或</span></span>' : ''}
      <span class="connectPort" title="拖到后续节点连线，也可单击后再点目标" aria-hidden="true"></span></button>`;
  }
  const cards = Array.from(view.vertices.values(), (v) => card(v, x(v), y(v)));
  free.forEach((v, i) => {
    const row = Math.floor(i / columns);
    const count = Math.min(columns, free.length - row * columns);
    const left = w / 2 + (i % columns - (count - 1) / 2) * lane;
    cards.push(card(v, left, (ranks + row) * 90 + 46));
  });
  return `<div class="verticalGraph" style="width:${w}px;height:${h}px;--step-width:${lane - 12}px"><svg width="${w}" height="${h}" class="flowLines">${edges.join('')}</svg>${cards.join('')}</div>`;
}

function gateButton(g, state, reviewMode, position = '') {
  const count = state.hidden ? '未生效' : state.count + '/' + state.inputs.length;
  const label = `${g.operator}，${gateMeaning[g.operator]}` + (reviewMode ? '，' + count : '');
  return `<button class="liveLogic${g.unbound ? ' junction' : ''}" ${position} data-live-gate="${esc(g.id)}" data-op="${g.operator}"
    aria-label="${esc(label)}" title="${esc(label)}"><b>${g.operator}</b>${reviewMode ? '<small>' + count + '</small>' : ''}
      ${g.unbound ? '<span class="connectPort" title="拖到后续步骤，使条件生效" aria-hidden="true"></span>' : ''}</button>`;
}

function renderHierarchy(model, snapshot, gates, flags, related, collapsed, reviewMode) {
  const phase = (id) => snapshot.phase.get(id);
  function entry({ step, gates: inputs }) {
    const state = reviewMode ? phase(step.id) : step.reviewed ? 'done' : 'pending';
    const status = reviewMode ? (step.reviewed ? '已复核' : '待复核') : (step.reviewed ? '已确认' : '草稿');
    const conditions = inputs.map(g => gateButton(g, gates.get(g.id), reviewMode)).join('');
    const extras = (model.links.get(step.id) || []).map((r) =>
      `<button class="liveRelated ${r.kind} ${related?.id === r.id ? 'showing' : ''}" data-live-event="${esc(r.id)}" title="${name(r)}">
        ${icon(r.kind === 'error' ? 'flag' : 'qa', 13)}<span class="liveLabel">${name(r)}</span></button>`
    );
    return `${conditions}<button class="liveStep ${flags(step)}" data-live-event="${esc(step.id)}"
        title="${name(step)}　${step.start}–${step.end} 秒 · ${reviewMode ? phaseNames[state] + ' · ' : ''}${status} · 拖入其他阶段调整归属">
        <span class="treeGrip" aria-hidden="true"></span><i class="liveDot ${state}" aria-label="${reviewMode ? phaseNames[state] : status}"></i>
        <span class="liveLabel">${name(step)}</span>
        ${reviewMode ? `<span class="status${step.reviewed ? ' status-reviewed' : ''}">${status}</span>` : ''}
      </button>${extras.join('')}`;
  }
  return `<div class="stageList">${model.frames.map(({ id, number, steps }) => {
    const stage = model.index.get(id), closed = collapsed.has(id);
    const caption = stage ? name(stage) : '未归属阶段';
    const serial = String(number).padStart(2, '0');
    const done = steps.filter(({ step }) => phase(step.id) === 'done').length;
    const label = stage ? `<button class="stageName" data-live-event="${esc(id)}" title="阶段 ${serial} · ${caption}　${stage.start}–${stage.end} 秒">
        <span class="stageNumber">${serial}</span><b class="liveLabel">${caption}</b>
        <small>${reviewMode ? done + '/' + steps.length : steps.length + ' 步'}</small></button>`
      : `<b class="liveLabel">${caption}</b>`;
    return `<section class="liveBranch" data-stage="${esc(id)}" data-hue="${number ? (number - 1) % 6 : 'none'}"
        aria-label="${number ? '粗标 ' + serial + ' ' : ''}${caption}">
      <div class="stageLine ${stage ? flags(stage) : ''}">${label}
        <button class="fold" aria-expanded="${!closed}" aria-label="${closed ? '展开' : '折叠'}${caption}" data-fold="${esc(id)}">${icon(closed ? 'chev' : 'down', 14)}</button>
      </div>
      ${closed ? '' : `<div class="liveChildren">${steps.map(entry).join('') || '<small>暂无步骤，可新建或拖入</small>'}</div>`}
    </section>`;
  }).join('')}</div>`;
}

function prepare(doc, t) {
  const index = new Map(doc.events.map((e) => [e.id, e])),
    graph = dependencyGraph(doc, t);
  const groups = new Map(),
    links = new Map(),
    stages = order(stagesOf(doc)),
    owners = new Map(),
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
  for (const n of graph.nodes) {
    const parent = n.unbound
      ? index.get(doc.junctions.find(j => j.id === n.id).inputs[0])?.parent
      : index.get(n.target || n.id).parent;
    owners.set(n.id, index.get(parent)?.kind === 'coarse' ? parent : '');
  }
  const frames = stageLayout({ graph, stages, groups });
  return { doc, index, graph, frames, links, stages, owners, points: [...times].sort((a, b) => a - b) };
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

export function liveTree(S, media, side, commit, rememberLayout) {
  const panel = $('liveTree'),
    hierarchy = $('hierarchyPane'),
    diagram = $('dependencyPane'),
    details = $('liveEvidence'),
    wide = matchMedia('(min-width: 1180px)');
  const fitPanels = () => panel.parentNode.classList.toggle('paired', wide.matches);
  fitPanels();
  let mode = 'tree',
    expanded = false,
    pin = null,
    selected = null,
    model,
    source,
    rev,
    draft,
    visibleDialogue,
    band = -1,
    lastFollow = '',
    lastCurrent = '',
    selectedAt = null;
  function reveal(id) {
    for (const pane of [hierarchy, diagram]) {
      if (pane.hidden) continue;
      const button = Array.from(pane.querySelectorAll('button'))
        .find((b) => (b.dataset.liveEvent || b.dataset.liveGate) === id);
      if (!button) continue;
      const bounds = pane.getBoundingClientRect(), r = button.getBoundingClientRect();
      const margin = pane === diagram || button.classList.contains('stageName') ? 0 : 40;
      const inset = pane === hierarchy && pane.clientHeight > 150 ? 40 : 4;
      if (r.top < bounds.top + margin || r.bottom > bounds.bottom - inset)
        pane.scrollTop += r.top - bounds.top - (pane.clientHeight - r.height + margin) / 2;
      if (r.left < bounds.left || r.right > bounds.right)
        pane.scrollLeft += r.left - bounds.left - (pane.clientWidth - r.width) / 2;
    }
  }
  const tools = graphTools({
    reviewMode: S.reviewMode,
    commit,
    lock(id) {
      mode = 'graph';
      media.pause();
      pin = id;
    },
    allowed: (id) => side.dirty() || model.doc !== S.doc || (!byId(S.doc, id) && !S.doc.junctions?.some(j => j.id === id))
      ? '请先保存右侧的修改，再编辑依赖' : '',
    refresh: () => tick(media.now(), true),
    choose(node, seek, row) {
      mode = 'graph';
      pin = node.id;
      selected = node.target || node.id;
      if (wide.matches && seek) collapsed.delete(model.owners.get(selected));
      selectedAt = seek ? row?.time ?? model.index.get(node.id).start : media.now();
      media.pause();
      if (seek) media.seek(selectedAt);
      if (row) side.focusRule(row);
      tick(media.now(), true);
      if (seek) reveal(pin);
      if (!diagram.hidden) diagram.focus({ preventScroll: true });
    },
  });
  const nodes = nodeTools({
    S, media, side, graphTools: tools, commit,
    refresh: () => tick(media.now(), true),
    activate: (next) => { mode = next; },
    focus: (id) => id && S.doc.junctions?.some(j => j.id === id) ? focusGraph(id) : focusSaved(byId(S.doc, id)),
  });
  const surface = graphCanvas({
    S, pane: diagram, media, nodes, tools, side,
    remember: rememberLayout,
    select: focusGraph,
    refresh: () => tick(media.now(), true),
    isSelected: () => !!(pin || selected),
  });
  const busy = () => nodes.busy() || tools.busy() || surface.moving();
  const collapsed = new Set();
  const focusedEvent = (e) =>
    isTask(e) ? e : model.index.get(e?.kind === 'guide' ? e.targets?.[0] : e?.parent);

  function tick(t, force = false) {
    if (!S.doc || panel.hidden || (surface.moving() && !force)) return;
    const newSelection = draft !== S.edit;
    if (source !== S.doc || rev !== S.doc.revision || newSelection || !model) {
      if (source !== S.doc) {
        collapsed.clear();
        selected = null;
        lastCurrent = lastFollow = '';
      }
      source = S.doc;
      rev = source.revision;
      draft = S.edit;
      if (newSelection && isTask(draft)) selected = draft.id;
      if (selected && !isTask(byId(source, selected))) selected = null;
      pin = null;
      const preview = draft && (side.dirty() || !byId(source, draft.id));
      model = prepare(preview ? previewDoc(source, draft) : source, t);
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
    if ((wide.matches || mode === 'tree') && S.followTree && !busy() && current?.kind === 'fine' && current.id !== lastCurrent)
      collapsed.delete(model.owners.get(current.id));
    lastCurrent = current?.id;
    const mark = new Set(active.map((x) => x.id));
    if (current) mark.add(current.id);
    const phaseOf = (e) => s.phase.get(e.id);
    if (selected && S.followTree && !busy() && !draft && t !== selectedAt && !newSelection && !force) {
      if (pin && model.index.has(pin)) pin = null;
      if (!pin) selected = null;
    }
    if (selected) selectedAt = t;
    const flags = (e) =>
      [
        mark.has(e.id) ? 'liveNow' : '',
        (selected === e.id || pin === e.id) ? 'treeSelected' : '',
        editing?.id === e.id ? 'liveEditing' : '',
        S.reviewMode && mark.has(e.id) && phaseOf(e) === 'blocked' ? 'liveConflict' : '',
      ].join(' ');
    const paired = wide.matches;
    const graphMode = mode === 'graph';
    const steps = stepsOf(doc);
    const enlarged = paired && expanded;
    hierarchy.hidden = enlarged || (!paired && graphMode);
    diagram.hidden = !paired && !graphMode;
    panel.classList.toggle('enlarged', enlarged);
    $('graphExpand').setAttribute('aria-pressed', String(enlarged));
    $('graphExpand').title = enlarged ? '恢复并排显示' : '展开依赖图画布';
    $('graphExpand').setAttribute('aria-label', $('graphExpand').title);
    $('graphTip').hidden = diagram.hidden || !steps.length;
    panel.classList.toggle('showGraph', hierarchy.hidden);
    $('phaseCount').textContent = model.stages.length + ' 个阶段';
    $('edgeCount').textContent = model.graph.edges.length + ' 条连线';
    $('dependencyMode').setAttribute('aria-pressed', String(graphMode));
    $('hierarchyMode').setAttribute('aria-pressed', String(!graphMode));
    if (pin && S.followTree && !busy() && !force && !$('player').paused &&
        model.index.has(pin) && current?.id !== pin) pin = null;
    if (pin && !model.owners.has(pin)) pin = null;
    if (newSelection && draft?.kind === 'fine') collapsed.delete(model.owners.get(draft.id));
    const preview = draft && side.dirty() ? '编辑预览' : !S.showHistory ? '已隐藏对话' : '任务目标';
    $('liveGoal').innerHTML =
      `<div><small>${preview}</small>${S.reviewMode ? `<span>${s.done.length} / ${steps.length} 步完成</span>` : ''}</div>
      <b title="${esc(doc.goal)}">${esc(doc.goal || '点标题旁的铅笔设置任务目标')}</b>`;
    // Keep each pane's scroll position and keyboard focus independent. A step
    // can occur once in each pane, but both always use the same annotation ID.
    const focused = document.activeElement?.closest('#liveBranches button, #liveBranches .wire');
    const key = focused?.dataset, focusPane = focused?.closest('.taskPane');
    function fillPane(pane, content) {
      const { scrollLeft, scrollTop } = pane;
      pane.innerHTML = content;
      pane.scrollLeft = scrollLeft;
      pane.scrollTop = scrollTop;
    }
    if (hierarchy.hidden) hierarchy.replaceChildren();
    else if (!steps.length && !model.stages.length) {
      fillPane(hierarchy, `<div class="empty">${icon('hierarchy', 27)}<p>先标一个阶段，再添加细步骤。</p><button id="liveAdd">新增粗标</button></div>`);
      click('liveAdd', () => side.add('coarse'));
    } else fillPane(hierarchy, renderHierarchy(model, s, gates, flags, related, collapsed, S.reviewMode));

    const diagramScroll = { x: diagram.scrollLeft, y: diagram.scrollTop };
    if (diagram.hidden) diagram.replaceChildren();
    else if (!steps.length) {
      fillPane(diagram, `<div class="empty">${icon('graph', 24)}<p>保存细标后会自动生成节点。</p><button id="graphAdd">新建步骤</button></div>`);
      click('graphAdd', () => side.add('fine'));
    } else fillPane(diagram, verticalGraph(model, s, gates, flags, diagram.clientWidth, S.reviewMode));

    let focus = model.index.get(selected) || current || editing;
    if (diagram.hidden && focus?.kind === 'fine' && collapsed.has(model.owners.get(focus.id)))
      focus = model.index.get(model.owners.get(focus.id));
    const activeId = pin || (focus?.kind === 'fine' ? focus.id : null);
    const parent = editing?.kind === 'fine' ? model.index.get(editing.parent) : null;
    const invalid = draft && !(draft.start >= 0 && draft.end > draft.start && draft.end <= doc.video.duration);
    const warning = invalid ? '请检查起止时间，正在显示已保存的区间。'
      : draft?.kind === 'fine' && !parent ? '请给细动作选择所属阶段。'
      : draft?.kind === 'fine' && (draft.start < parent.start || draft.end > parent.end)
        ? '细动作的时间超出所属阶段，请核对两者边界。' : '';
    const conflict = S.reviewMode && focus && mark.has(focus.id) && phaseOf(focus) === 'blocked';
    const error = related?.kind === 'error' && focus?.id === related.parent;
    const note = warning || (conflict ? '前置冲突 · 动作已开始，请核对前置和时间。'
      : error ? related.label + '。' + (related.correction || related.evidence)
      : focus?.criterion || focus?.evidence || '');
    const changes = S.reviewMode && focus?.kind === 'fine'
      ? historyFor(focus).filter((c) => c.state === 'done' || c.state === 'invalid') : [];
    const evidence = (note ? `<p class="${warning || conflict ? 'warn' : ''}" title="${esc(note)}">${esc(note)}</p>` : '') +
      (changes.length > 1 ? `<div class="conditionChips">${changes.map((c) =>
        `<button data-live-time="${c.time}" class="${c.state === 'invalid' ? 'bad' : ''}">${c.time}s ${c.state === 'done' ? '完成' : '失效'}</button>`).join('')}</div>` : '');
    const pencil = (id) => `<button class="mini" data-configure="${esc(id)}" title="编辑标注" aria-label="编辑标注">${icon('pen', 14)}</button>`;
    if (!diagram.hidden && steps.length) {
      const target = model.graph.nodes.find((v) => v.id === activeId);
      tools.draw({
        doc, snapshot: s, graph: model.graph, focus: activeId, inspect: !!(pin || selected),
        canvas: diagram.firstElementChild, dock: details,
        evidence: !pin || pin === focus?.id ? evidence : '',
        extra: target && !target.unbound ? pencil(target.target || target.id) : '',
      });
    } else tools.reset();
    if (diagram.hidden || !activeId) {
      details.innerHTML = !hierarchy.hidden && focus && (S.reviewMode || selected || warning)
        ? `<div class="checkTitle"><b>${name(focus)}</b>${pencil(focus.id)}</div>${evidence}`
        : '';
    }
    nodes.update({
      graphMode: enlarged || graphMode, paired: paired && !enlarged, graph: model.graph,
      selected: activeId || (focus && byId(source, focus.id) ? focus.id : null),
    });
    surface.mount(diagramScroll);
    if (key && focusPane) {
      const attr = ['liveEvent', 'liveGate', 'fold'].find((k) => key[k] != null);
      if (key.from) Array.from(focusPane.querySelectorAll('.wire'))
        .find((el) => el.dataset.from === key.from && el.dataset.to === key.to)?.focus({ preventScroll: true });
      if (attr) Array.from(focusPane.querySelectorAll('button'))
        .find((b) => b.dataset[attr] === key[attr])?.focus({ preventScroll: true });
    }
    const focusId = selected || (newSelection && editing?.id) || current?.id;
    if (S.followTree && !pin && !nodes.busy() && focusId && (force || focusId !== lastFollow))
      reveal(focusId);
    lastFollow = focusId;
  }

  panel.addEventListener('click', (ev) => {
    const el = ev.target.closest('button');
    if (!el || !model) return;
    const { liveEvent, liveGate, fold, configure, liveTime } = el.dataset;
    if (tools.busy() && (liveEvent || fold !== undefined || configure))
      return notify('请先保存或取消图上的修改');
    if (liveEvent) {
      mode = 'tree';
      const e = model.index.get(liveEvent);
      tools.reset();
      pin = null;
      if (side.inPage() || (S.edit?.id === e.id && !['guide', 'visual'].includes(S.edit.kind))) {
        if (isTask(e)) selected = e.id;
        selectedAt = e.kind === 'error' ? e.end : e.start;
        media.seek(selectedAt);
        tick(media.now(), true);
      } else side.select(e.id);
    } else if (liveGate) {
      focusGraph(liveGate);
    } else if (fold !== undefined) {
      if (!collapsed.delete(fold)) {
        collapsed.add(fold);
        if (!wide.matches && model.owners.get(pin || selected) === fold) {
          tools.reset();
          pin = null;
          selected = fold || null;
        }
      }
      tick(media.now(), true);
    } else if (configure) {
      if (side.dirty()) return notify('请先保存当前编辑，再修改节点');
      side.select(configure);
    } else if (liveTime !== undefined) media.seek(+liveTime);
  });
  click('followTree', () => {
    if (busy()) return notify('请先完成或取消左侧操作');
    S.followTree = !S.followTree;
    $('followTree').setAttribute('aria-pressed', String(S.followTree));
    if (S.followTree) {
      collapsed.clear();
      selected = pin = null;
      tick(media.now(), true);
      side.timeChange(media.now(), true);
    }
  });
  function setMode(next) {
    if (mode === next) return;
    if (busy()) return notify('请先完成或取消左侧操作');
    tools.reset();
    mode = next;
    pin = null;
    if (mode === 'tree' && selected) collapsed.delete(model?.owners.get(selected));
    tick(media.now(), true);
    if (selected) reveal(selected);
  }
  click('graphExpand', () => {
    if (busy()) return notify('请先完成或取消当前操作');
    expanded = !expanded;
    mode = 'graph';
    tick(media.now(), true);
    if (pin || selected) reveal(pin || selected);
  });
  click('hierarchyMode', () => setMode('tree'));
  click('dependencyMode', () => setMode('graph'));
  function focusSaved(node) {
    if (!S.doc) return;
    selected = node?.id || null;
    pin = null;
    if (node?.kind === 'fine') collapsed.delete(node.parent || '');
    if (node?.kind === 'coarse') {
      collapsed.delete(node.id);
      expanded = false;
      setMode('tree');
    }
    tick(media.now(), true);
    if (selected && !panel.hidden) reveal(selected);
  }
  function focusGraph(id) {
    if (busy()) return;
    if (panel.hidden) show(true);
    setMode('graph');
    tools.reset();
    const vertex = model.graph.nodes.find(v => v.id === id);
    pin = vertex?.id || null;
    selected = vertex?.target || pin;
    tick(media.now(), true);
    if (pin) reveal(pin);
  }
  function show(visible) {
    if (!visible && busy()) return notify('请先保存或取消图上的修改');
    panel.hidden = !visible;
    $('showTree').hidden = visible;
    panel.parentNode.classList.toggle('noTree', !visible);
    if (visible) tick(media.now(), true);
  }
  click('hideTree', () => show(false));
  click('showTree', () => show(true));
  wide.addEventListener('change', () => {
    fitPanels();
    tick(media.now(), true);
    if (pin || selected) reveal(pin || selected);
  });
  let lastWidth = 0;
  new ResizeObserver(() => {
    if (!diagram.clientWidth || diagram.clientWidth === lastWidth) return;
    lastWidth = diagram.clientWidth;
    tick(media.now(), true);
  }).observe(diagram);
  return {
    tick,
    location: () => ({ mode, expanded, pin, selected, visible: !panel.hidden, follow: S.followTree, collapsed: [...collapsed] }),
    resume(place) {
      S.followTree = place.follow !== false;
      $('followTree').setAttribute('aria-pressed', String(S.followTree));
      mode = place.mode === 'graph' ? 'graph' : 'tree';
      expanded = !!place.expanded;
      show(true);
      collapsed.clear();
      if (Array.isArray(place.collapsed)) for (const id of place.collapsed) collapsed.add(id);
      pin = mode === 'graph' ? place.pin || null : null;
      selected = place.selected || null;
      tick(media.now(), true);
      if (pin || selected) reveal(pin || selected);
      if (place.visible === false) show(false);
    },
    busy,
    cancelOperation: () => surface.abort() || nodes.cancel(),
    removeStep(id) {
      if (busy()) return notify('请先完成或取消左侧操作');
      if (panel.hidden) show(true);
      nodes.removeStep(id);
    },
    restoreLayout: surface.restore,
    focusSaved,
    focusGraph,
    preview() {
      model = null;
      tick(media.now(), true);
    },
  };
}
