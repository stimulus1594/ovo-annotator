import { $, click, bind, esc, notify, opts } from './ui.mjs';
import { time } from './core.mjs';
import { byId, stepsOf } from './behavior.mjs';
import { prettyRule, ruleAt, ruleKey } from './requirements.mjs';
import { createJunction, changeConnection, linkedGuidance, planRemoval, moveStep, reconnect, proposeRule } from './dependency-edit.mjs';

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
    if (step && ruleKey(step, time) !== ruleKey(step, media.now()))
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
    if (gate?.unbound) {
      const change = changeConnection(S.doc, media.now(), id, from ? { from } : { delete: true });
      const lastPair = from && !change.id;
      begin('remove', { label: from ? `断开 ${caption(from)} → ${gate.operator}` : `删除 ${gate.operator} 条件节点`,
        id: change.id, next: change.next,
        message: (lastPair ? '剩余输入不足两个，该条件节点也会移除。' : '') + '保留全部步骤标注。' });
      return;
    }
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
    removeStep(id);
  }
  function removeStep(id) {
    if (op || !guard()) return;
    const rows = linkedGuidance(S.doc, id);
    const { next, impact } = planRemoval(S.doc, id, { keepGuidance: rows.length > 0 });
    const node = byId(S.doc, id);
    if (rows.length) {
      begin('unlink', { stepId: id, rows, impact, replacement: '', next });
      box.scrollTop = 0;
      box.scrollIntoView({ block: 'nearest' });
      return;
    }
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

  function createGroup(operator, inputs) {
    const result = createJunction(S.doc, operator, [...inputs]);
    finish(result.next, result.id);
  }
  function startGroup(operator) {
    if (!guard()) return;
    if (op?.kind === 'group') {
      if (op.inputs.size >= 2 && (!op.operator || op.operator === operator))
        return createGroup(operator, op.inputs);
      op.operator = operator;
      return paint();
    }
    if (op) return;
    if (stepsOf(S.doc).length < 2) return notify('请先标注两个细步骤');
    activate('graph');
    begin('group', { operator, inputs: new Set() });
  }
  bind($('nodeActions'), '[data-group]', el => run(() => startGroup(el.dataset.group)));

  function pick(id) {
    if (!guard()) return;
    if (byId(S.doc, id)?.kind !== 'fine') return notify('请选择细步骤卡片');
    if (!op) {
      media.pause();
      op = { kind: 'group', doc: S.doc, rev: S.doc.revision, time: media.now(),
        operator: null, inputs: new Set() };
    }
    if (!op.inputs.delete(id)) op.inputs.add(id);
    if (!op.operator && !op.inputs.size) return cancel();
    paint();
  }

  function handleChoice(id, operator) {
    if (!guard()) return;
    const step = byId(S.doc, id);
    if (op.kind === 'group') {
      pick(id);
    } else if (op.kind === 'link') {
      if (!op.source) {
        if (step?.kind !== 'fine' && !view.graph.nodes.some(n => n.unbound && n.id === id))
          return notify('请先选一个细步骤或独立条件节点');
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
    const card = ev.target.closest('.verticalStep,.liveStep');
    if (!op && card && (ev.shiftKey || ev.metaKey || ev.ctrlKey || ev.target.closest('.inputPick'))) {
      ev.preventDefault();
      ev.stopPropagation();
      pick(card.dataset.liveEvent);
      return;
    }
    if (!op || ev.target.closest('[data-fold]')) return;
    ev.stopPropagation();
    const b = ev.target.closest('[data-live-event],[data-live-gate]');
    if (b) run(() => handleChoice(b.dataset.liveEvent || b.dataset.liveGate, ev.target.closest('[data-join]')?.dataset.join));
  }, true);

  body.addEventListener('keydown', ev => {
    if (ev.key !== ' ' || !ev.shiftKey || ev.repeat || (op && op.kind !== 'group')) return;
    const card = ev.target.closest('.verticalStep,.liveStep');
    if (!card) return;
    ev.preventDefault();
    ev.stopPropagation();
    pick(card.dataset.liveEvent);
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
    if (!step || drag || op || ev.shiftKey || ev.metaKey || ev.ctrlKey || ev.button !== 0 || !ev.isPrimary) return;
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
      if (op.kind === 'unlink') {
        const next = op.replacement ? planRemoval(S.doc, op.stepId, {
          keepGuidance: true, replacement: op.replacement,
        }).next : op.next;
        return finish(next, op.replacement || null);
      }
      if (op.kind === 'remove' || op.kind === 'expand') return finish(op.next, op.id);
      if (op.operator) createGroup(op.operator, op.inputs);
    }
  }
  function guidanceDetails() {
    const { stepId, rows, impact, replacement } = op;
    const actions = { guide: '提示', wait: '等待', stop: '撤下', unknown: '未确定' };
    const entries = rows.map((r, i) => {
      const type = r.kind === 'error' ? '纠正提示' : actions[r.action];
      const label = r.correction || r.voiceText || r.reason || r.label || r.id;
      return `<button type="button" data-show-window="${i}" title="回看这段视频">
        <time>${time(r.start)} – ${time(r.end)}</time><span>${type} · ${esc(label)}</span></button>`;
    }).join('');
    const candidates = stepsOf(S.doc).filter(e => e.id !== stepId)
      .map(e => [e.id, e.label + ' · ' + time(e.start)]);
    return `<b>删除「${name(stepId)}」？</b>
      <div>有 ${rows.length} 条关联记录，点下方时段可回看。</div>
      <div class="linkedWindows">${entries}</div>
      <label>这些记录的目标步骤
      <select id="replacementStep">${opts([['', '仅解除与本步骤的关联'], ...candidates], replacement)}</select></label>
      <div>保留原内容和其他目标。受影响的提示转为草稿，可在「提示」中补改。
      ${impact ? esc(impact) + '。' : ''}删除后可撤销。</div>`;
  }
  function paint() {
    const graph = view.graphMode;
    const selection = current();
    $('linkNodes').hidden = !view.paired && !graph;
    $('linkNodes').disabled = graphTools.busy() || !view.graph.nodes.length || !!(op && op.kind !== 'link');
    $('linkNodes').setAttribute('aria-pressed', String(op?.kind === 'link'));
    for (const el of $('nodeActions').querySelectorAll('[data-group]')) {
      el.hidden = !view.paired && !graph && op?.kind !== 'group';
      el.disabled = graphTools.busy() || !!(op && op.kind !== 'group');
      el.setAttribute('aria-pressed', String(op?.operator === el.dataset.group));
    }
    panel.classList.toggle('selectingInputs', op?.kind === 'group');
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
      const pick = el.querySelector('.inputPick');
      if (pick) pick.setAttribute('aria-checked', String(!!op?.inputs?.has(id)));
    }
    if (!op) return;
    let msg = '', actions = '';
    if (op.kind === 'unlink') {
      msg = guidanceDetails();
      actions = button('apply', '保留记录并删除步骤', 'danger');
    } else if (op.kind === 'new') {
      msg = '新建节点';
      actions = button('coarse', '阶段 · 粗标') + button('fine', '步骤 · 细标', 'tint');
    } else if (op.kind === 'group') {
      const count = op.inputs.size;
      const relation = op.operator === 'AND' ? ' 且 ' : op.operator === 'OR' ? ' 或 ' : '、';
      const inputs = [...op.inputs].map(name).join(relation);
      msg = `<b>已选 ${count} 个输入</b>　${count < 2 ? '请再选 ' + (2 - count) + ' 张步骤卡片' :
        op.operator ? '创建后可再连接后续步骤' : '点击上方 AND 或 OR 创建节点'}` + (inputs ? '<br>' + inputs : '');
      actions = op.operator ? button('apply', '创建 ' + op.operator, 'primary') : '';
    } else if (op.kind === 'remove' || op.kind === 'expand') {
      msg = `<b>${op.label}</b><br>${op.message}`;
      actions = op.kind === 'remove' ? button('apply', '确认删除', 'danger') :
        button('apply', '扩展并移动', 'primary');
    } else {
      msg = op.source ? `前置「${name(op.source)}」→ 请点后续步骤或菱形` : '先点前置步骤，再点后续步骤或条件组';
    }
    box.innerHTML = `<div>${msg}</div><div class="nodeChoices ${op.kind === 'new' ? 'nodeKinds' : ''}">${actions}${button('cancel', '取消')}</div>`;
    if (op.kind === 'group' && op.operator) box.querySelector('[data-node-action=apply]').disabled = op.inputs.size < 2;
    if (op.kind === 'unlink') {
      $('replacementStep').onchange = e => { op.replacement = e.target.value; };
      bind(box, '[data-show-window]', b => media.seek(op.rows[+b.dataset.showWindow].start));
    }
    bind(box, '[data-node-action]', (b) => run(() => perform(b.dataset.nodeAction)));
  }
  return {
    cancel,
    removeStep: id => run(() => removeStep(id)),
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
        else if (S.doc.junctions?.some(j => j.id === source || j.id === target))
          changeConnection(S.doc, time, target, { add: source, operator });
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
