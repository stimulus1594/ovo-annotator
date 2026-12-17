import { ruleAt, satisfied, prettyRule, clauses, checkRules } from './requirements.mjs';
import { visualSeconds } from './visual-track.mjs';
// Authored logic is separate from the source events and from all model responses.
// A node requires ALL clauses. One valid alternative satisfies a clause.
export const phaseNames = {
  unknown: '未知',
  ready: '可执行',
  active: '进行中',
  done: '已完成',
  invalid: '已失效',
  blocked: '受阻',
  pending: '待核验',
  failed: '失败',
  hidden: '尚未生效',
};
export const deviations = {
  retry: '重试',
  addition: '有效新增',
  alternative: '等价替代',
  unrelated: '无关动作',
  deviation: '操作偏差',
  uncertain: '待定',
  error: '错误',
};
export const modalities = { text: '文字', voice: '语音', point: '点', arrow: '箭头', box: '框' };
export const stepsOf = (d) => d.events.filter((e) => e.kind === 'fine');
export const stagesOf = (d) => d.events.filter((e) => e.kind === 'coarse');
export const byId = (d, id) => d.events.find((x) => x.id === id);
export const gates = (e) => e.gates || [];
export const compact = (x) => Math.round(x * 1000) / 1000;
export const expr = (e, label = (x) => x, t = Infinity) => prettyRule(ruleAt(e, t), label);
export const prerequisites = (e, done, t = Infinity) => satisfied(ruleAt(e, t), done);

// Expand the existing AND-of-ORs representation once for both the viewer and exports.
// Colons are outside the allowed step ID alphabet, so the two namespaces cannot collide.
export function dependencyGraph(doc, t = Infinity) {
  const steps = stepsOf(doc);
  const nodes = steps.map(({ id, label }) => ({ id, kind: 'step', label }));
  const edges = [];
  for (const step of steps) {
    function join(operator, inputs, group) {
      if (inputs.length === 1) return inputs[0];
      const id = `logic:${step.id}:${operator}${group == null ? '' : ':' + group}`;
      nodes.push({ id, kind: 'logic', operator, target: step.id, group });
      for (const from of inputs) edges.push({ from, to: id });
      return id;
    }
    function build(rule, group = null) {
      if (typeof rule === 'string') return rule;
      const inputs = (rule.all || rule.any).map((row, i) =>
        build(row, group === null ? i + 1 : group + '.' + (i + 1))
      );
      return inputs.length ? join(rule.all ? 'AND' : 'OR', inputs, group) : null;
    }
    const from = build(ruleAt(step, t));
    if (from) edges.push({ from, to: step.id });
  }
  // An input group is a real graph node before it has an outgoing edge.
  // It has no time interval and imposes no prerequisite on a step yet.
  for (const { id, operator, inputs } of doc.junctions || []) {
    nodes.push({ id, kind: 'logic', operator, unbound: true });
    for (const from of inputs) edges.push({ from, to: id });
  }
  return { nodes, edges };
}

// ORs are emitted before the AND that consumes them. An operator does not count as
// a completed action or as an independently executable step.
export function logicState(graph, snapshot) {
  const incoming = new Map(graph.nodes.map((n) => [n.id, []]));
  for (const edge of graph.edges) incoming.get(edge.to).push(edge.from);
  const results = new Map();
  const done = new Set(snapshot.done);
  const invalid = new Set([...snapshot.invalid, ...(snapshot.failed || [])]);
  for (const gate of graph.nodes) {
    if (gate.kind !== 'logic') continue;
    const inputs = incoming.get(gate.id);
    const count = inputs.filter((id) => done.has(id)).length;
    const hidden = snapshot.phase.get(gate.target) === 'hidden';
    const passed = !hidden && (gate.operator === 'OR' ? count > 0 : count === inputs.length);
    const lost = !hidden && !passed && inputs.some((id) => invalid.has(id));
    if (passed) done.add(gate.id);
    if (lost) invalid.add(gate.id);
    results.set(gate.id, { inputs, count, passed, lost, hidden });
  }
  return results;
}
export const eventsAt = (e) => (e.parts?.length ? e.parts : [{ start: e.start, end: e.end }]);
export const ranges = (d) =>
  d.events
    .filter((e) => e.kind === 'error' && !e.skipWindow && e.until > e.end)
    .map((e) => ({
      id: e.id,
      start: e.end,
      end: e.until,
      action: 'guide',
      targets: e.targets?.length ? e.targets : [e.parent],
      modes: e.modes?.length ? e.modes : e.cue ? [e.cue.type] : ['text', 'voice'],
      preferred: e.preferred || (e.cue ? '文字＋' + modalities[e.cue.type] : '文字'),
      frame: e.cue ? e.end : null,
      displayEnd: e.cue ? e.until : null,
      voiceText: e.voiceText || '',
      textOnlyReason: e.textOnlyReason,
      cueRating: e.cueRating,
      cue: e.cue,
      correction: e.correction,
      needsDialogue: e.needsDialogue || false,
      from: e.from || 0,
      area: e.area,
      reason: e.evidence,
    }))
    .concat((d.windows || []).filter((w) => !w.visualOnly))
    .sort((a, b) => a.start - b.start);
export const enabled = (entry, t, history) =>
  t >= (entry.from || 0) && (!entry.needsDialogue || history);
export const conversations = (d) =>
  [
    ...(d.sourceRecord?.events || [])
      .filter((e) => e.label === 'Conversation')
      .map((e) => ({
        id: e.id,
        start: e.start,
        end: e.end,
        role: e.attributes['Conversation Purpose']?.startsWith('student') ? '操作者' : '指导者',
        text: e.attributes.Transcription,
        intent: e.attributes['Conversation Purpose'],
      })),
    ...(d.dialogues || []),
  ].sort((a, b) => a.end - b.end);

export function flowProblems(d) {
  const notes = [],
    ids = new Set(stepsOf(d).map((n) => n.id)),
    D = d.video.duration;
  const problem = (id, msg) => notes.push({ id, msg });
  if (d.junctions !== undefined) {
    const seenGroups = new Set();
    if (!Array.isArray(d.junctions) || d.junctions.length > 5000)
      return [{ id: null, msg: '独立条件节点列表无效' }];
    for (const j of d.junctions) {
      if (typeof j?.id !== 'string' || !/^junction:[a-zA-Z0-9_-]{1,60}$/.test(j.id) ||
          seenGroups.has(j.id) || !['AND', 'OR'].includes(j.operator) ||
          !Array.isArray(j.inputs) || j.inputs.length < 2 || j.inputs.length > ids.size ||
          new Set(j.inputs).size !== j.inputs.length || j.inputs.some(i => !ids.has(i)))
        return [{ id: null, msg: '条件节点需要至少两个不同且有效的输入步骤' }];
      seenGroups.add(j.id);
    }
  }
  const range = (v) => Number.isFinite(v) && v >= 0 && v <= D;
  const nodes = stepsOf(d),
    graph = new Map(),
    visiting = new Set(),
    seen = new Set();
  for (const e of [...nodes, ...stagesOf(d)]) {
    if (e.from != null && !range(e.from)) problem(e.id, '生效时间越界');
    if (e.criterion != null && typeof e.criterion !== 'string') problem(e.id, '完成标准应为文字');
    if (e.kind !== 'fine') continue;
    if (
      !Array.isArray(gates(e)) ||
      gates(e).some((g) => !Array.isArray(g) || !g.length || g.some((id) => !ids.has(id)))
    ) {
      problem(e.id, '前置步骤缺失或条件组为空');
      continue;
    }
    const pre = gates(e).flat();
    graph.set(e.id, pre);
    if (new Set(pre).size !== pre.length) problem(e.id, '前置步骤重复');
    if (
      !Array.isArray(e.parts || []) ||
      eventsAt(e).some(
        (x) =>
          !x ||
          !range(x.start) ||
          !range(x.end) ||
          x.start >= x.end ||
          x.start < e.start ||
          x.end > e.end ||
          (x.result != null && !['done', 'pending', 'invalid'].includes(x.result))
      )
    )
      problem(e.id, '尝试证据超出步骤区间');
    if (
      !Array.isArray(e.changes || []) ||
      (e.changes || []).some(
        (x) =>
          !x ||
          !range(x.time) ||
          !['active', 'done', 'invalid', 'pending', 'unknown', 'failed'].includes(x.state) ||
          typeof x.reason !== 'string' ||
          !x.reason.trim()
      )
    )
      problem(e.id, '核对状态记录和证据');
    else if (new Set((e.changes || []).map((x) => x.time)).size !== (e.changes || []).length)
      problem(e.id, '同一时刻存在多条状态');
  }
  function visit(id) {
    if (visiting.has(id)) {
      problem(id, '存在循环依赖');
      return;
    }
    if (seen.has(id)) return;
    visiting.add(id);
    for (const p of graph.get(id) || []) visit(p);
    visiting.delete(id);
    seen.add(id);
  }
  for (const id of graph.keys()) visit(id);
  if (!notes.length && nodes.some((n) => n.versions || n.requirement)) {
    try {
      checkRules(nodes, D);
    } catch (error) {
      problem(null, error.message);
    }
  }
  for (const o of d.outside || [])
    if (
      !range(o.time) ||
      !Object.hasOwn(deviations, o.kind) ||
      !o.reason?.trim() ||
      (o.target && !ids.has(o.target))
    )
      problem(o.target, '核对计划外动作的时间、归因和目标');
  for (const a of d.dialogues || [])
    if (!range(a.start) || !range(a.end) || a.start >= a.end || !a.text?.trim())
      problem(null, '检查补充对话');
  for (const r of d.windows || []) {
    if (r.visualOnly) {
      const step = nodes.find((n) => n.id === r.targets?.[0]);
      if (
        r.action !== 'guide' ||
        r.targets?.length !== 1 ||
        !step ||
        !range(r.start) ||
        !range(r.end) ||
        r.start >= r.end ||
        r.end - r.start > 5000 ||
        r.start < step.start ||
        r.end > step.end
      )
        problem(step?.id, '视觉标注的时段必须在关联细标内');
      else {
        const times = new Set(visualSeconds(r.start, r.end));
        const track = r.cueTrack ?? [];
        if (
          !times.size ||
          !Array.isArray(track) ||
          track.length > times.size ||
          (r.cue && !track.some((key) => key?.time === r.frame && key.cue)) ||
          track.some(
            (key, i) =>
              !times.has(key?.time) ||
              (i && key.time <= track[i - 1].time) ||
              (key.cue && !['point', 'box'].includes(key.cue.type))
          ) ||
          (r.visualReviewed && new Set(track.map((key) => key.time)).size !== times.size)
        )
          problem(step.id, '核对逐秒视觉标注及复核状态');
      }
      continue;
    }
    if (
      !range(r.start) ||
      !range(r.end) ||
      r.start >= r.end ||
      !['guide', 'wait', 'stop', 'unknown'].includes(r.action)
    )
      problem(null, '检查指导窗口的起止时间');
    if (
      r.action === 'guide' &&
      (!Array.isArray(r.targets) ||
        (!r.targets.length && r.promptDraft !== true) ||
        !Array.isArray(r.modes) ||
        !r.modes.length ||
        r.targets.some((x) => !ids.has(x)) ||
        r.modes.some((x) => !Object.hasOwn(modalities, x)))
    )
      problem(null, '检查指导窗的动作和模态');
    if (
      r.action === 'guide' &&
      r.modes?.some((x) => ['point', 'arrow', 'box'].includes(x)) &&
      !r.area &&
      r.promptDraft !== true &&
      !r.cue
    )
      problem(null, '视觉指导需要目标区域或图示');
    if (r.cue && r.frame != null && (!range(r.frame) || r.frame < r.start || r.frame >= r.end))
      problem(null, '定位帧超出提示窗口');
    if (
      r.displayEnd != null &&
      (!range(r.displayEnd) || r.displayEnd <= (r.frame ?? r.start) || r.displayEnd > r.end)
    )
      problem(null, '图示撤下时间超出提示窗口');
    if (
      ['voiceText', 'preferred', 'direction', 'textOnlyReason', 'correction', 'reason', 'stopWhen'].some(
        (k) => r[k] != null && typeof r[k] !== 'string'
      )
    )
      problem(null, '提示文字格式错误');
    if (
      r.area &&
      (!Array.isArray(r.area) ||
        r.area.length !== 4 ||
        r.area.some((n) => !Number.isFinite(n) || n < 0 || n > 1) ||
        r.area[2] <= r.area[0] ||
        r.area[3] <= r.area[1])
    )
      problem(null, '视觉目标区域无效');
  }
  const windows = ranges(d);
  for (const w of windows) {
    if (windows.some((a) => a.action !== w.action && a.start < w.end && a.end > w.start))
      problem(null, '提醒与等待窗口冲突');
  }
  return notes;
}

export function historyFor(e) {
  const automatic = eventsAt(e).flatMap((p) => [
    {
      time: p.start,
      state: 'active',
      reason: p.sourceId ? '原始动作 #' + p.sourceId + ' 开始' : '动作开始',
    },
    {
      time: p.end,
      state: p.result || e.result || 'pending',
      reason: p.reason || e.evidence || '动作结束，待核验',
    },
  ]);
  const overrides = e.changes || [];
  return [...automatic.filter((a) => !overrides.some((c) => c.time === a.time)), ...overrides].sort(
    (a, b) => a.time - b.time
  );
}

// No completion survives a lost prerequisite. A new observation is needed to re-establish it.
export function stateAt(doc, t, history = true) {
  const all = stepsOf(doc),
    stages = stagesOf(doc),
    ready = new Set(),
    done = new Set(),
    invalid = new Set(),
    active = new Set(),
    blocked = new Set();
  const visible = all.filter(
    (n) => enabled(n, t, history) && enabled(byId(doc, n.parent) || {}, t, history)
  );
  const phase = new Map(all.map((n) => [n.id, 'hidden'])),
    changes = [],
    last = new Map();
  const log = [];
  for (const e of visible) {
    phase.set(e.id, 'unknown');
    const from = Math.max(e.from || 0, byId(doc, e.parent)?.from || 0);
    for (const change of historyFor(e)) {
      const at = Math.max(change.time, from);
      if (at <= t) changes.push({ ...change, id: e.id, at });
    }
  }
  for (const n of visible)
    for (const version of n.versions || []) {
      if (version.time_s <= t) changes.push({ recheck: true, at: version.time_s, time: -1 });
    }
  function propagate(at) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of visible)
        if ((done.has(n.id) || active.has(n.id)) && !prerequisites(n, done, at)) {
          done.delete(n.id);
          active.delete(n.id);
          phase.set(n.id, 'unknown');
          changed = true;
        }
    }
  }
  for (const c of changes.sort((a, b) => a.at - b.at || a.time - b.time)) {
    if (c.recheck) {
      propagate(c.at);
      continue;
    }
    const n = byId(doc, c.id);
    if (c.state === 'done' && !prerequisites(n, done, c.at)) {
      phase.set(c.id, 'pending');
      continue;
    }
    if (c.state === 'invalid') {
      invalid.add(c.id);
      log.push({ ...c, type: 'loss' });
    }
    if (c.state === 'done') {
      if (invalid.delete(c.id)) log.push({ ...c, type: 'restore' });
      done.add(c.id);
    } else done.delete(c.id);
    if (c.state === 'active') active.add(c.id);
    else active.delete(c.id);
    phase.set(c.id, c.state);
    last.set(c.id, c);
    propagate(c.at);
  }
  for (const n of visible) {
    if (!prerequisites(n, done, t)) {
      blocked.add(n.id);
      phase.set(n.id, 'blocked');
      continue;
    }
    if (!(done.has(n.id) || active.has(n.id))) {
      ready.add(n.id);
      if (phase.get(n.id) === 'unknown') phase.set(n.id, 'ready');
    }
  }
  const completed = [],
    current = [];
  for (const s of stages) {
    const part = visible.filter((n) => n.parent === s.id);
    const needed = part.filter((n) => !n.optional);
    if (!enabled(s, t, history)) phase.set(s.id, 'hidden');
    else if (needed.length && needed.every((n) => done.has(n.id))) {
      phase.set(s.id, 'done');
      completed.push(s.id);
    } else if (part.some((n) => active.has(n.id))) {
      phase.set(s.id, 'active');
      current.push(s.id);
    } else if (part.some((n) => invalid.has(n.id))) phase.set(s.id, 'invalid');
    else if (part.some((n) => phase.get(n.id) === 'failed')) phase.set(s.id, 'failed');
    else if (part.some((n) => phase.get(n.id) === 'pending')) phase.set(s.id, 'pending');
    else if (part.length && part.every((n) => blocked.has(n.id))) phase.set(s.id, 'blocked');
    else phase.set(s.id, 'unknown');
  }
  return {
    time: t,
    done: [...done],
    current,
    completed,
    ready: [...ready],
    active: [...active],
    blocked: [...blocked],
    invalid: [...invalid],
    failed: visible.filter((n) => phase.get(n.id) === 'failed').map((n) => n.id),
    phase,
    last,
    log,
    windows: ranges(doc).filter((x) => enabled(x, t, history) && x.start <= t && t < x.end),
  };
}

export function planFor(doc, t, history) {
  const allow = (e) => enabled(e, t, history);
  const stages = stagesOf(doc).filter(allow);
  const steps = stepsOf(doc).filter((e) => allow(e) && stages.some((s) => s.id === e.parent));
  const ids = new Set(steps.map((e) => e.id));
  const node = (e) => ({ id: e.id, label: e.label, criterion: e.criterion || '' });
  return {
    stages: stages.map(node),
    steps: steps.map((e) => ({
      ...node(e),
      parent: e.parent,
      optional: !!e.optional,
      gates: clauses(ruleAt(e, t))
        .map((g) => g.filter((id) => ids.has(id)))
        .filter((g) => g.length),
    })),
  };
}
export function planTimeline(doc, history) {
  const times = [
    ...new Set([
      0,
      ...doc.events.filter((e) => e.kind === 'fine' || e.kind === 'coarse').map((e) => e.from || 0),
      ...stepsOf(doc).flatMap((n) => (n.versions || []).map((x) => x.time_s)),
    ]),
  ].sort((a, b) => a - b);
  return times
    .filter(
      (t) =>
        !t ||
        doc.events.some(
          (e) => (e.from === t || e.versions?.some((v) => v.time_s === t)) && enabled(e, t, history)
        )
    )
    .map((t) => ({ at: t, ...planFor(doc, t, history) }));
}
