import { $, click, bind, esc, notify } from './ui.mjs';
import { byId, stepsOf } from './behavior.mjs';
import { prettyRule, ruleAt, ruleKey } from './requirements.mjs';
import { changeConnection, planRemoval, moveStep, reconnect, proposeRule } from './dependency-edit.mjs';

// The canvas owns selection only. Every completed edit goes through the same
// document, history and validation as an edit in the annotation list.
export function nodeTools({ S, media, side, graphTools, commit, refresh, focus, activate }) {
  const panel = $('liveTree'), body = $('liveBranches'), box = $('nodeOperation');
  let view, op, drag;
  const name = (id) => esc(byId(S.doc, id)?.label || id);
  const caption = (id) => view.graph.nodes.find((v) => v.id === id)?.operator || name(id);
  function current() {
    const selection = graphTools.selection();
    return view.graphMode || (view.paired && selection.id) ? selection : { id: view.selected };
  }
  const button = (key, label, style = '') =>
    `<button data-node-action="${key}" class="${style}">${label}</button>`;
  function guard() {
    if (!S.doc || !view) return false;
    if (graphTools.busy()) return notify('请先保存或取消正在核验的依赖');
    if (side.dirty() || (S.edit && !byId(S.doc, S.edit.id) && !['guide', 'visual'].includes(S.edit.kind)))
      return notify('请先保存或退出右侧编辑，原稿仍保留');
    return true;
  }
  function run(fn) {
    try { fn(); } catch (err) { notify(err.message); }
  }
  function cancel() {
    if (drag) { endDrag(); return true; }
    if (!op) return false;
    op = null;
    refresh();
    return true;
  }
  function begin(kind, data = {}) {
    media.pause();
    op = { kind, doc: S.doc, rev: S.doc.revision, time: media.now(), ...data };
    refresh();
  }
  function finish(next, id) {
    if (!guard()) return;
    op = null;
    graphTools.reset();
    commit((doc) => Object.assign(doc, next));
    focus(id);
  }
  function link(source, target, time, operator) {
    const dest = view.graph.nodes.find((v) => v.id === target);
    if (!dest) throw Error('请点选后续步骤或条件组');
    const step = byId(S.doc, dest.target || dest.id);
    if (ruleKey(step, time) !== ruleKey(step, media.now()))
      throw Error('已切换时间版本，请重新连线');
    const { next, id } = changeConnection(S.doc, time, target, { add: source, operator });
    finish(next, id);
  }
  function move(source, parent) {
    const step = byId(S.doc, source), stage = byId(S.doc, parent);
    if (stage?.kind !== 'coarse') throw Error('请选择目标阶段');
    if (step.start >= stage.start && step.end <= stage.end)
      return finish(moveStep(S.doc, source, parent), source);
    const next = moveStep(S.doc, source, parent, true);
    const { start, end } = byId(next, parent);
    begin('expand', {
      id: source, next,
      label: `将「${name(source)}」移到「${name(parent)}」？`,
      message: `目标阶段需从 ${stage.start}–${stage.end} 秒扩展至 ${start}–${end} 秒，步骤时间保持不变。`,
    });
  }
  function remove() {
    if (!guard()) return;
    const { id, from } = current();
    if (!id) return notify('请先选中节点或连线');
    const gate = view.graph.nodes.find((v) => v.kind === 'logic' && v.id === id);
    if (from || gate) {
      const edge = from ? { from, to: id } : view.graph.edges.find((e) => e.from === id);
      const change = changeConnection(S.doc, media.now(), edge.to, { from: edge.from });
      const target = byId(S.doc, change.id);
      const show = (rule) => esc(prettyRule(rule, (input) => byId(S.doc, input)?.label || input));
      const label = from ? `断开 ${caption(from)} → ${caption(id)}` : `删除 ${gate.operator} 条件组`;
      begin('remove', { label, id: change.id, next: change.next,
        message: `「${name(change.id)}」前置由 ${show(ruleAt(target, media.now()))} 改为 ${show(change.rule)}。保留所有标注。` });
      return;
    }
    const { next, impact } = planRemoval(S.doc, id);
    const node = byId(S.doc, id);
    begin('remove', {
      label: `删除「${name(id)}」？`,
      message: `同步删除对应${node.kind === 'coarse' ? '粗标' : '细标'}。${esc(impact)}${impact ? '。' : ''}可用时间轴撤销。`,
      next, id: view.graphMode ? null : node.parent,
    });
  }
  click('newNode', () => {
    if (op) return cancel();
    if (!guard()) return;
    const { id } = current();
    const gate = view.graph.nodes.find((v) => v.id === id && v.kind === 'logic');
    begin('new', { target: gate?.target || id });
  });
  click('linkNodes', () => {
    if (op) return cancel();
    if (!guard()) return;
    activate('graph');
    begin('link');
  });
  click('deleteNode', () => run(remove));

  function inputsFor(id) {
    const incoming = view.graph.edges.find(e => e.to === id);
    if (!incoming) return new Set();
    const group = view.graph.nodes.find(n => n.id === incoming.from);
    if (group.kind === 'step') return new Set([group.id]);
    const direct = view.graph.edges.filter(e => e.to === group.id).map(e => e.from);
    // A nested branch must stay intact. Never preselect its leaves for flattening.
    return new Set(direct.filter(key => byId(S.doc, key)?.kind === 'fine'));
  }
  function startGroup(operator) {
    if (!guard()) return;
    if (op?.kind === 'group') {
      if (op.operator === operator) return cancel();
      op.operator = operator;
      return paint();
    }
    if (op) return;
    if (stepsOf(S.doc).length < 3) return notify('创建条件组需要一个目标和至少两个前置步骤');
    const { id } = current();
    const v = view.graph.nodes.find(n => n.id === id);
    const target = v?.target || v?.id;
    activate('graph');
    begin('group', { operator, target, inputs: inputsFor(target) });
  }
  bind($('nodeActions'), '[data-group]', el => run(() => startGroup(el.dataset.group)));

  function handleChoice(id, operator) {
    if (!guard()) return;
    const step = byId(S.doc, id);
    if (op.kind === 'group') {
      if (step?.kind !== 'fine' || id === op.target) return notify('请选择目标以外的细步骤');
      if (!op.target) {
        op.target = id;
        op.inputs = inputsFor(id);
      } else if (!op.inputs.delete(id)) op.inputs.add(id);
      paint();
    } else if (op.kind === 'link') {
      if (!op.source) {
        if (step?.kind !== 'fine') return notify('请先选择一个细步骤');
        op.source = id;
        paint();
      } else {
        link(op.source, id, op.time, operator);
      }
    }
  }
  body.addEventListener('click', (ev) => {
    if (suppressClick && ev.detail) {
      suppressClick = false;
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    if (!op || ev.target.closest('[data-fold]')) return;
    ev.stopPropagation();
    const b = ev.target.closest('[data-live-event],[data-live-gate]');
    if (b) run(() => handleChoice(b.dataset.liveEvent || b.dataset.liveGate, ev.target.closest('[data-join]')?.dataset.join));
  }, true);

  // The whole stage accepts a step, including children and folded headers.
  // Only an explicit drop on a node in the dependency pane changes a rule.
  const tree = $('hierarchyPane');
  let scrollFrame = 0, suppressClick = false;
  function endDrag() {
    const state = drag;
    if (!state) return;
    drag = null;
    cancelAnimationFrame(scrollFrame);
    state.target?.classList.remove('dropTarget');
    state.step.classList.remove('movingStep');
    state.ghost?.remove();
    if (state.step.hasPointerCapture(state.pointer)) state.step.releasePointerCapture(state.pointer);
    return state;
  }
  function hoverTarget() {
    const { x, y, parent } = drag;
    const hit = document.elementFromPoint(x, y);
    const stage = hit?.closest('#hierarchyPane .liveBranch[data-stage]');
    const dest = stage?.dataset.stage && stage.dataset.stage !== parent ? stage :
      hit?.closest('#dependencyPane .verticalStep, #dependencyPane .liveLogic');
    if (dest !== drag.target) {
      drag.target?.classList.remove('dropTarget');
      drag.target = dest;
      dest?.classList.add('dropTarget');
    }
    const ghost = drag.ghost;
    ghost.textContent = dest?.dataset.stage ? '移到「' + dest.querySelector('.stageName b').textContent + '」'
      : dest ? '连接到「' + dest.querySelector('b').textContent + '」' : drag.label;
    ghost.style.left = Math.min(x + 14, innerWidth - 210) + 'px';
    ghost.style.top = Math.min(y + 14, innerHeight - 44) + 'px';
  }
  function scrollTree() {
    if (!drag?.ghost) return;
    const r = tree.getBoundingClientRect();
    if (drag.x >= r.left && drag.x <= r.right && drag.y >= r.top && drag.y <= r.bottom) {
      const dy = drag.y < r.top + 26 ? -7 : drag.y > r.bottom - 26 ? 7 : 0;
      if (dy) {
        const top = tree.scrollTop;
        tree.scrollTop += dy;
        if (tree.scrollTop !== top) hoverTarget();
      }
    }
    scrollFrame = requestAnimationFrame(scrollTree);
  }
  body.addEventListener('pointerdown', ev => {
    suppressClick = false;
    const step = ev.target.closest('.liveStep');
    if (!step || drag || op || ev.button !== 0 || !ev.isPrimary) return;
    const source = step.dataset.liveEvent;
    const row = byId(S.doc, source);
    if (row?.kind !== 'fine') return;
    drag = { step, source, parent: row.parent, label: row.label, pointer: ev.pointerId,
      x: ev.clientX, y: ev.clientY, doc: S.doc, rev: S.doc.revision };
    step.setPointerCapture(ev.pointerId);
  });
  tree.addEventListener('pointermove', ev => {
    if (!drag || ev.pointerId !== drag.pointer) return;
    if (!drag.ghost) {
      if (Math.hypot(drag.x - ev.clientX, drag.y - ev.clientY) < 5) return;
      suppressClick = true;
      if (!guard()) return endDrag();
      media.pause();
      drag.time = media.now();
      drag.step.classList.add('movingStep');
      drag.ghost = document.createElement('div');
      drag.ghost.className = 'stepGhost';
      document.body.append(drag.ghost);
      scrollFrame = requestAnimationFrame(scrollTree);
    }
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    hoverTarget();
    ev.preventDefault();
  });
  tree.addEventListener('pointerup', ev => {
    if (!drag || ev.pointerId !== drag.pointer) return;
    if (!drag.ghost) return endDrag();
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    hoverTarget();
    const { target, source, time, doc, rev } = endDrag();
    if (!target || doc !== S.doc || rev !== doc.revision || !guard()) return;
    const { stage, liveEvent, liveGate } = target.dataset;
    activate(stage ? 'tree' : 'graph');
    run(() => stage ? move(source, stage) : link(source, liveEvent || liveGate, time));
  });
  tree.addEventListener('pointercancel', endDrag);
  tree.addEventListener('lostpointercapture', endDrag);
  window.addEventListener('blur', endDrag);

  function perform(action) {
    if (!op || action === 'cancel') return cancel();
    if (!guard()) return;
    if (action === 'coarse' || action === 'fine') {
      const chosen = byId(S.doc, op.target);
      const parent = chosen?.kind === 'coarse' ? chosen.id : chosen?.parent;
      cancel();
      side.add(action, parent);
    } else if (action === 'apply') {
      if (op.kind === 'remove' || op.kind === 'expand') return finish(op.next, op.id);
      const step = byId(S.doc, op.target);
      if (ruleKey(step, op.time) !== ruleKey(step, media.now()))
        throw Error('已切换时间版本，请重新选择条件组');
      const { next, id } = changeConnection(S.doc, op.time, op.target, {
        operator: op.operator, inputs: [...op.inputs],
      });
      finish(next, id);
    }
  }
  function paint() {
    const graph = view.graphMode;
    const selection = current();
    $('linkNodes').hidden = !view.paired && !graph;
    $('linkNodes').disabled = graphTools.busy() || !view.graph.nodes.length || !!(op && op.kind !== 'link');
    $('linkNodes').setAttribute('aria-pressed', String(op?.kind === 'link'));
    for (const el of $('nodeActions').querySelectorAll('[data-group]')) {
      el.hidden = !view.paired && !graph;
      el.disabled = graphTools.busy() || !!(op && op.kind !== 'group');
      el.setAttribute('aria-pressed', String(op?.operator === el.dataset.group));
    }
    panel.classList.toggle('pickDestination', !!(op?.kind === 'link' && op.source));
    $('newNode').disabled = graphTools.busy() || !!(op && op.kind !== 'new');
    $('newNode').setAttribute('aria-expanded', String(op?.kind === 'new'));
    $('deleteNode').disabled = !!op || graphTools.busy() || !selection.id;
    $('deleteNode').title = selection.from ? '移除选中的连线' : '删除选中的节点';
    panel.classList.toggle('nodeWorking', !!op);
    box.hidden = !op;
    for (const el of body.querySelectorAll('[data-live-event]')) {
      const id = el.dataset.liveEvent;
      el.classList.toggle('chosenInput', !!op && (op.source === id || !!op.inputs?.has(id)));
      el.classList.toggle('chosenTarget', op?.target === id);
    }
    if (!op) return;
    let msg = '', actions = '';
    if (op.kind === 'new') {
      msg = '新建节点';
      actions = button('coarse', '阶段 · 粗标') + button('fine', '步骤 · 细标', 'tint');
    } else if (op.kind === 'group') {
      const rule = op.operator === 'AND' ? '全部满足' : '满足一项即可';
      const inputs = [...op.inputs].map(name).join(op.operator === 'AND' ? ' 且 ' : ' 或 ');
      msg = !op.target ? '先点需要设置条件的后续步骤' :
        `<b>${name(op.target)}</b> · ${rule}<br>${inputs || '点选前置步骤'}${op.inputs.size < 2 ? '（再选 ' + (2 - op.inputs.size) + ' 个）' : ''}`;
      actions = button('apply', '应用 ' + op.operator, 'primary');
    } else if (op.kind === 'remove' || op.kind === 'expand') {
      msg = `<b>${op.label}</b><br>${op.message}`;
      actions = op.kind === 'remove' ? button('apply', '确认删除', 'danger') :
        button('apply', '扩展并移动', 'primary');
    } else {
      msg = op.source ? `前置「${name(op.source)}」→ 请点后续步骤或菱形` : '先点前置步骤，再点后续步骤或条件组';
    }
    box.innerHTML = `<div>${msg}</div><div class="nodeChoices ${op.kind === 'new' ? 'nodeKinds' : ''}">${actions}${button('cancel', '取消')}</div>`;
    if (op.kind === 'group') box.querySelector('[data-node-action=apply]').disabled = op.inputs.size < 2;
    bind(box, '[data-node-action]', (b) => run(() => perform(b.dataset.nodeAction)));
  }
  return {
    cancel,
    busy: () => !!op || !!drag?.ghost,
    guard,
    startLink(source) {
      if (op || !guard()) return;
      activate('graph');
      begin('link', { source });
    },
    linkError({ source, time, edge, end, operator }, target) {
      try {
        if (edge) reconnect(S.doc, time, edge, end, target);
        else proposeRule(S.doc, time, target, { add: source, operator });
        return '';
      } catch (err) {
        return err.message;
      }
    },
    drop({ source, target, time, edge, end, stage, operator }) {
      if (op || !guard()) return;
      run(() => {
        activate(stage ? 'tree' : 'graph');
        if (stage) return move(source, stage);
        if (!edge) return link(source, target, time, operator);
        if (edge[end] === target) return;
        const result = reconnect(S.doc, time, edge, end, target);
        finish(result.next, result.id);
      });
    },
    update(state) {
      if (drag && !drag.step.isConnected) endDrag();
      view = state;
      if (op && (op.doc !== S.doc || op.rev !== S.doc.revision)) op = null;
      paint();
    },
  };
}
