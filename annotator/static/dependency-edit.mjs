import { byId, dependencyGraph, flowProblems, ranges, stepsOf } from './behavior.mjs';
import { activeVersion, ruleAt, ruleKey, editRule, setRule, leaves, remap } from './requirements.mjs';
import { recordReview, recheckEvidence } from './progress.mjs';

export function ruleReason(step, time) {
  return activeVersion(step, time)?.reason ?? step.rationale?.join('，') ?? '';
}

function checkedGroup(next, id) {
  const issue = flowProblems(next)[0];
  if (issue) throw Error(issue.msg);
  return { next, id };
}

// Standalone gates retain their input IDs until the user explicitly connects
// an output. Creating one never assigns a new rule to either of its inputs.
export function createJunction(doc, operator, inputs) {
  if (!['AND','OR'].includes(operator) || inputs.length < 2 || new Set(inputs).size !== inputs.length)
    throw Error('请至少选择两个不同的步骤');
  if (doc.junctions?.some(j => j.operator === operator && j.inputs.length === inputs.length &&
      j.inputs.every(id => inputs.includes(id)))) throw Error('这些步骤已有相同的条件节点');
  const id = 'junction:' + crypto.randomUUID();
  const next = structuredClone(doc);
  (next.junctions ??= []).push({ id, operator, inputs: [...inputs] });
  return checkedGroup(next, id);
}

function editJunction(doc, id, command) {
  const next = structuredClone(doc);
  const group = next.junctions.find(j => j.id === id);
  if (command.delete) group.inputs = [];
  else if (command.toggle) group.operator = group.operator === 'OR' ? 'AND' : 'OR';
  else if (command.add) {
    if (group.inputs.includes(command.add)) throw Error('前置步骤重复');
    group.inputs.push(command.add);
  } else if (command.from && group.inputs.includes(command.from)) {
    const i = group.inputs.indexOf(command.from);
    if (command.replace) group.inputs[i] = command.replace;
    else group.inputs.splice(i, 1);
  } else throw Error('请选择有效的输入连线');
  if (group.inputs.length < 2) {
    next.junctions = next.junctions.filter(j => j.id !== id);
    return checkedGroup(next, null);
  }
  return checkedGroup(next, id);
}

// Dropping on a step combines its current rule as a whole with the new
// input. Only equal top-level operators can be flattened without changing it.
function joinInput(rule, operator, source) {
  if (!['AND', 'OR'].includes(operator)) throw Error('请选择与或关系');
  if (leaves(rule).includes(source)) throw Error('前置步骤重复');
  if (rule.all?.length === 0) return { all: [source] };
  const op = operator === 'AND' ? 'all' : 'any';
  const root = rule.all?.length === 1 ? rule.all[0] : rule;
  return { [op]: [...(root[op] || [root]), source] };
}

// Derive the input position from the same graph as the clicked wire. Layout
// order can differ from expression order after routing long edges.
export function proposeRule(doc, time, nodeId, command) {
  const graph = dependencyGraph(doc, time);
  const node = graph.nodes.find((n) => n.id === nodeId);
  if (!node || node.unbound) throw Error('依赖已变化，请重新选择');
  const step = byId(doc, node.target || node.id);
  if (step.id === command.add) throw Error('步骤不能依赖自身');
  const action = command.from
    ? { remove: graph.edges.filter((e) => e.to === nodeId).findIndex((e) => e.from === command.from) }
    : command;
  const prior = ruleAt(step, time);
  let rule;
  if (action.inputs) rule = groupInputs(prior, action.operator, action.inputs);
  else if (action.add && action.operator && node.kind === 'step')
    rule = joinInput(prior, action.operator, action.add);
  else rule = editRule(prior, node, action);
  const copy = structuredClone(step);
  setRule(copy, time, rule);
  const errors = flowProblems({ ...doc, events: doc.events.map((x) => x === step ? copy : x) });
  if (errors.length) throw Error(errors[0].msg);
  return rule;
}

export function reviewedDependency(doc, id, time, { rule, reason, status, note }) {
  const original = byId(doc, id);
  if (original?.kind !== 'fine') throw Error('请重新选择细步骤');
  const next = structuredClone(doc);
  const step = byId(next, id);
  const key = ruleKey(step, time);
  const reasonChanged = reason !== undefined && reason !== ruleReason(step, time);
  if (rule) setRule(step, time, rule);
  if (reasonChanged) {
    const version = activeVersion(step, time);
    if (version) version.reason = reason;
    else step.rationale = reason ? [reason] : [];
  }
  const errors = flowProblems(next);
  if (errors.length) throw Error(errors[0].msg);
  if (rule || reasonChanged) {
    step.reviewed = false;
    recheckEvidence(next, id);
  }
  recordReview(next, key, status, note ?? doc.astra?.reviews?.[key]?.note ?? '', original);
  return next;
}

export { reviewCounts } from './progress.mjs';

// A logical node belongs to one target and one version of its requirements.
// Grouping existing direct inputs must not duplicate them or flatten siblings.
export function groupInputs(rule, operator, ids) {
  if (!['AND', 'OR'].includes(operator) || new Set(ids).size !== ids.length || ids.length < 2)
    throw Error('请点选至少两个不同的前置步骤');
  const chosen = new Set(ids);
  const group = operator === 'AND' ? { all: ids } : { any: ids };
  const rest = (rule.all || [rule]).filter((term) => {
    if (typeof term === 'string') return !chosen.has(term);
    const members = leaves(term);
    if (!members.some((id) => chosen.has(id))) return true;
    if (!members.every((id) => chosen.has(id)))
      throw Error('部分输入已在其他条件组内，请先断开对应连线');
    return false;
  });
  return rest.length ? { all: [...rest, group] } : group;
}

// A wire or diamond only changes the active expression. Removing its output
// detaches the whole sub-expression, never any of the underlying annotations.
export function changeConnection(doc, time, targetId, command) {
  const graph = dependencyGraph(doc, time);
  const target = graph.nodes.find((node) => node.id === targetId);
  if (!target) throw Error('依赖已变化，请重新选择目标');
  const group = doc.junctions?.find(j => j.id === command.add);
  if (target.unbound) {
    if (group) throw Error('请把条件节点的输出连接到后续步骤');
    return editJunction(doc, targetId, command);
  }
  const id = target.target || target.id;
  if (group) {
    if (group.inputs.includes(id)) throw Error('步骤不能依赖自身');
    if (target.kind === 'logic') {
      const op = group.operator === 'OR' ? 'any' : 'all';
      command = { add: { [op]: group.inputs } };
    } else command = { inputs: group.inputs, operator: group.operator };
  }
  if (command.inputs?.includes(id)) throw Error('步骤不能依赖自身');
  const rule = proposeRule(doc, time, targetId, command);
  const step = byId(doc, id);
  if (JSON.stringify(ruleAt(step, time)) === JSON.stringify(rule))
    throw Error('已存在相同的条件');
  const next = reviewedDependency(doc, id, time, { rule, status: '已修改' });
  if (group) next.junctions = next.junctions.filter(j => j.id !== group.id);
  return { id, rule, next };
}

// An endpoint move is one transaction. Validate the whole result on copies;
// never disconnect the original wire before the replacement is known to work.
export function reconnect(doc, time, edge, end, replacement) {
  const graph = dependencyGraph(doc, time);
  const find = id => graph.nodes.find(n => n.id === id);
  if (!graph.edges.some(e => e.from === edge.from && e.to === edge.to))
    throw Error('连线已变化，请重新选择');
  if (find(edge.from)?.kind !== 'step') throw Error('请拖动条件组的输入连线');
  if (edge[end] === replacement) throw Error('连线未变化');
  const target = find(edge.to);
  const id = target.target || target.id;
  if (end === 'from') {
    if (find(replacement)?.kind !== 'step') throw Error('请选择新的前置步骤');
    if (replacement === id) throw Error('步骤不能依赖自身');
    if (target.unbound) return editJunction(doc, id, { from: edge.from, replace: replacement });
    const prior = ruleAt(byId(doc, id), time);
    if (leaves(prior).includes(replacement)) throw Error('前置步骤重复');
    const rule = remap(prior, input => input === edge.from ? replacement : input);
    return { id, next: reviewedDependency(doc, id, time, { rule, status: '已修改' }) };
  }
  const other = find(replacement);
  if (end !== 'to' || !other) throw Error('请选择新的后续节点');
  if ((other.target || other.id) === id) throw Error('同一步骤内请直接编辑条件组');
  const removed = changeConnection(doc, time, edge.to, { from: edge.from });
  return changeConnection(removed.next, time, replacement, { add: edge.from });
}

export function moveStep(doc, id, parent, expand = false) {
  const next = structuredClone(doc);
  const step = byId(next, id), stage = byId(next, parent);
  if (step?.kind !== 'fine' || stage?.kind !== 'coarse') throw Error('请选择一个步骤和一个阶段');
  if (step.parent === parent) throw Error('步骤已在这个阶段中');
  if (step.start < stage.start || step.end > stage.end) {
    if (!expand) throw Error('目标阶段没有覆盖这一步的时间');
    stage.start = Math.min(stage.start, step.start);
    stage.end = Math.max(stage.end, step.end);
    stage.reviewed = false;
  }
  step.parent = parent;
  step.reviewed = false;
  recheckEvidence(next, id);
  return next;
}

function withoutStep(rule, id) {
  function visit(term) {
    if (typeof term === 'string') return term === id ? null : term;
    const op = term.all ? 'all' : 'any';
    const children = term[op].map(visit).filter(Boolean);
    if (children.length < 2) return children[0] || null;
    return { [op]: children };
  }
  const result = visit(rule);
  if (!result) return { all: [] };
  return typeof result === 'string' ? { all: [result] } : result;
}

// Explicit guidance windows and secondary targets on error records can
// outlive a fine step. Standalone visual tracks require their original owner.
export function linkedGuidance(doc, id) {
  if (byId(doc, id)?.kind !== 'fine') return [];
  const linked = row => row.targets?.includes(id);
  return [
    ...(doc.windows || []).filter(w => !w.visualOnly && linked(w)),
    ...doc.events.filter(e => e.kind === 'error' && e.parent !== id && linked(e)),
  ].sort((a, b) => a.start - b.start);
}

function detachGuidance(next, id, replacement) {
  const rows = linkedGuidance(next, id);
  if (!rows.length) return;
  if (replacement && (replacement === id || byId(next, replacement)?.kind !== 'fine'))
    throw Error('请选择其他细步骤');
  const reopen = key => {
    const review = next.astra?.reviews?.[key];
    if (review?.status === '通过') review.status = '待审';
  };
  for (const row of rows) {
    const targets = row.targets.filter(t => t !== id);
    if (replacement && !targets.includes(replacement)) targets.push(replacement);
    if (row.kind === 'error') {
      // With no explicit targets the legacy renderer falls back to the
      // parent. Keep the old hint as a separate draft instead of retargeting it.
      if (!row.skipWindow && !targets.length && row.until > row.end) {
        const guide = ranges(next).find(w => w.id === row.id && w.action === 'guide');
        if (!guide) throw Error('请先核对该报错的纠正提示');
        (next.windows ??= []).push({ ...guide, targets: [], promptDraft: true });
        row.skipWindow = true;
      }
      row.reviewed = false;
      reopen('deviation:' + row.id);
    } else if (row.action === 'guide') {
      row.promptDraft = true;
    }
    row.targets = targets;
    reopen('guidance:' + row.id);
  }
  if (next.astra) next.astra.guideReview = next.astra.safe = false;
}

// Both the sidebar and the left graph use the same deletion plan. Only
// structural edges are disposable. Never cascade-delete a recording or hint.
export function planRemoval(doc, id, { keepGuidance = false, replacement = '' } = {}) {
  const item = byId(doc, id);
  if (!item) throw Error('找不到要删除的标注');
  const detach = keepGuidance && item.kind === 'fine';
  const protectedBy = new Set();
  for (const e of doc.events) {
    if (e.parent === id) protectedBy.add(e.kind === 'fine' ? '子步骤' : '报错或问答');
    if (e.targets?.includes(id) && !(detach && e.kind === 'error')) protectedBy.add('纠正提示');
  }
  for (const w of doc.windows || [])
    if (w.targets?.includes(id) && (!detach || w.visualOnly))
      protectedBy.add(w.visualOnly ? '逐秒视觉标注' : '指导窗口');
  for (const e of [...doc.events, ...(doc.outside || [])]) {
    if (e.target === id || e.astraDeviation?.blocked_ids?.includes(id))
      protectedBy.add('偏差与恢复');
  }
  if (protectedBy.size) throw Error('请先调整关联的' + [...protectedBy].join('、') + '，原标注已保留');
  const next = structuredClone(doc);
  if (detach) detachGuidance(next, id, replacement);
  next.events = next.events.filter((e) => e.id !== id);
  const reviews = next.astra?.reviews || {};
  let links = 0, proofs = 0;
  if (next.junctions) {
    for (const j of next.junctions) {
      if (j.inputs.includes(id)) links++;
      j.inputs = j.inputs.filter(input => input !== id);
    }
    next.junctions = next.junctions.filter(j => j.inputs.length >= 2);
  }
  for (const step of stepsOf(next)) {
    let affected = false;
    for (const t of [-1, ...(step.versions || []).map((v) => v.time_s)]) {
      const rule = ruleAt(step, t);
      if (!leaves(rule).includes(id)) continue;
      setRule(step, t, withoutStep(rule, id));
      const review = reviews[ruleKey(step, t)];
      if (review?.status === '通过') review.status = '待审';
      affected = true;
      links++;
    }
    if (affected) {
      step.reviewed = false;
      recheckEvidence(next, step.id);
    }
  }
  for (const row of next.astra?.details?.events || []) {
    if (!row.step_ids?.includes(id)) continue;
    row.step_ids = row.step_ids.filter((step) => step !== id);
    proofs++;
  }
  // The historical audit trail stays intact, only live decisions are removed.
  for (const key of Object.keys(reviews)) {
    if (['plan:', 'rules:', 'deviation:'].some((prefix) => key === prefix + id) ||
        key.startsWith('rules:' + id + '@') || key.startsWith('states:' + id + '@') ||
        (item.kind === 'error' && !item.skipWindow && key === 'guidance:' + id))
      delete reviews[key];
  }
  const error = flowProblems(next)[0];
  if (error) throw Error(error.msg);
  const impact = [
    links ? '断开 ' + links + ' 处依赖' : '',
    proofs ? '解除 ' + proofs + ' 条证据关联，保留证据' : '',
  ].filter(Boolean).join('，');
  return { next, impact };
}
