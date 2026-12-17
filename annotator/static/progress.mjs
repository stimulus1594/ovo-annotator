import { promptIssues, reviewedGuide, visualRequested } from './guidance.mjs';
import { auditRows, idOf, rowKey, rowStatus } from './audit-records.mjs';
import { baseRule, leaves } from './requirements.mjs';
import { issues, round } from './core.mjs';
import { stagesOf, stepsOf, ranges, historyFor } from './behavior.mjs';

export const statusNames = { empty: '未完成', partial: '部分完成', done: '已完成' };

// Gaps are distinct from a reviewed UNKNOWN decision.
export function gaps(d) {
  let end = 0;
  const holes = [];
  for (const w of ranges(d)) {
    if (w.start > end + 1e-6) holes.push([end, w.start]);
    end = Math.max(end, w.end);
  }
  if (end < d.video.duration - 1e-6) holes.push([end, d.video.duration]);
  return holes;
}

// Progress for annotators is based only on editable data. It cannot grant or
// revoke an independent reviewer decision, or turn a draft into a reviewed ZIP.
export function annotationProgress(doc, errors = []) {
  const missing = [...new Set(errors)].map((label) => ({ label, tab: 'media' }));
  const d = doc || { events: [] };
  const stages = stagesOf(d), steps = stepsOf(d);
  if (!d.goal?.trim()) missing.push({ label: '任务目标', tab: 'task' });
  if (!stages.length) missing.push({ label: '粗标阶段', tab: 'coarse' });
  if (!steps.length) missing.push({ label: '细标步骤', tab: 'fine' });
  const empty = stages.filter((s) => !steps.some((e) => e.parent === s.id));
  if (steps.length && empty.length)
    missing.push({ label: empty.length + ' 个阶段缺步骤', tab: 'fine', id: empty[0].id });
  if (doc) {
    const problems = new Map();
    for (const { id, msg } of issues(d)) if (id && !problems.has(id)) problems.set(id, msg);
    const pending = d.events.filter((e) => !e.reviewed || problems.has(e.id));
    if (pending.length) {
      const id = pending[0].id;
      missing.push({ label: problems.get(id) || pending.length + ' 条标注待确认', tab: 'event', id });
    }
    const windows = d.windows || [];
    const visuals = windows.filter((w) => (w.visualOnly || w.cueTrack?.length) && !w.visualReviewed);
    if (visuals.length)
      missing.push({ label: visuals.length + ' 条逐秒位置待完成', tab: 'visual', id: visuals[0].id });
    const prompts = windows.filter((w) => !w.visualOnly && w.action === 'guide' &&
      (w.promptDraft || promptIssues(w).length));
    if (prompts.length)
      missing.push({ label: prompts.length + ' 条提示待补', tab: 'guide', id: prompts[0].id });
  }
  const started = d.goal?.trim() || d.events.length || d.windows?.length || d.dialogues?.length;
  const key = !started ? 'empty' : missing.length ? 'partial' : 'done';
  return { key, label: statusNames[key], missing };
}

export function progress(doc, errors = [], flat = doc?.video.flat) {
  const missing = [...new Set(errors)].map((label) => ({ label, tab: 'media' }));
  const need = (label, tab = 'check', id) => {
    if (!missing.some((m) => m.label === label && m.tab === tab && m.id === id))
      missing.push({ label, tab, id });
  };
  const d = doc || { events: [] },
    a = d.astra || {},
    stages = stagesOf(d),
    steps = stepsOf(d),
    speech = d.dialogues || [];
  const touched = !!(
    d.goal?.trim() ||
    d.events.length ||
    speech.length ||
    d.windows?.length ||
    d.outside?.length ||
    a.syncNote ||
    a.outcome ||
    a.review ||
    a.noUser ||
    a.noAssistant ||
    a.initial ||
    a.comparison ||
    a.details?.events?.length ||
    a.details?.revisions?.length ||
    a.knownAt != null ||
    a.constraints ||
    a.limitations ||
    a.voiceReview ||
    a.guideReview
  );
  if (!d.goal?.trim()) need('任务目标', 'task');
  if (!stages.length) need('粗标阶段', 'new');
  if (!steps.length) need('细标步骤', 'new');
  const orphan = stages.filter((s) => !steps.some((e) => e.parent === s.id));
  if (steps.length && orphan.length) need(orphan.length + ' 个阶段缺步骤', 'tree', orphan[0].id);
  const criteria = [...stages, ...steps].filter((e) => !e.criterion?.trim());
  if (criteria.length) need(criteria.length + ' 项完成标准', 'tree', criteria[0].id);
  if (!flat) {
    if (!Number.isFinite(a.knownAt) || a.knownAt < 0 || a.knownAt > d.video.duration) need('目标可知时间');
    if (!a.initial?.trim()) need('初始计划');
    if (!a.syncNote?.trim()) need('音画同步依据');
    if (!speech.some((s) => ['用户', '操作者'].includes(s.role)) && !a.noUser)
      need('人声转写', 'speech');
    if (!speech.some((s) => ['豆包', '指导者'].includes(s.role)) && !a.noAssistant)
      need('豆包转写', 'speech');
    if (!a.outcome) need('任务结局');
    if (!a.comparison?.trim()) need('实际回答对照');
    const windows = doc ? ranges(doc) : [];
    const holes = doc ? gaps(d) : [];
    const prompts = windows.filter((w) => w.action === 'guide');
    const keyframes = prompts.filter((w) => w.cueTrack?.length && !w.visualReviewed);
    if (keyframes.length) need(keyframes.length + ' 条视觉轨待复核', 'visual', keyframes[0].id);
    const places = prompts.filter((w) => visualRequested(w) && !w.cue);
    const unlocated = new Set(places);
    const unchecked = prompts.filter((w) => !unlocated.has(w) && (!reviewedGuide(d, w) || w.promptDraft));
    if (places.length) need(places.length + ' 条提示待定位', 'guide', places[0].id);
    if (unchecked.length) need(unchecked.length + ' 条多模态提示待复核', 'guide', unchecked[0].id);
    if (!windows.length) need('指导窗口', 'window');
    else if (holes.length)
      need('漏标 ' + round(holes.reduce((sum, [x, y]) => sum + y - x, 0)) + ' 秒', 'window');
    const overlap = windows.find((w, i) => i && windows[i - 1].end > w.start + 1e-6);
    if (overlap) need('窗口重叠', 'window', overlap.id);
    const incomplete = windows.find((w) => !w.reason?.trim() || (w.action === 'guide' && !w.correction?.trim()));
    if (incomplete) need('窗口依据或指导语', 'window', incomplete.id);
    if (!a.review) need('行为树与偏差复核');
    if (!a.voiceReview) need('双轨复听');
    if (!a.guideReview) need('指导时机复核');
    if (doc && touched) {
      const references = referenceProblems(d);
      for (const row of reviewDashboard(d, references)) {
        if (row.status === '待补' && row.badge &&
            !missing.some((m) => m.tab === row.target.tab && m.id && m.id === row.target.id))
          need(row.reason, row.target.tab, row.target.id);
      }
      for (const x of references) need(x.label, 'audit:' + x.tab, x.id);
      const needs = Object.entries(a.reviews || {}).filter(([, r]) => r.status === '需修订');
      if (needs.length) {
        const [tab, id] = needs[0][0].split(':');
        need(needs.length + ' 条需修订', 'audit:' + tab, id);
      }
    }
  }
  if (doc) {
    const pendingVisuals = (d.windows || []).filter((w) => w.visualOnly && !w.visualReviewed);
    if (pendingVisuals.length)
      need(pendingVisuals.length + ' 条逐秒视觉标注待复核', 'visual', pendingVisuals[0].id);
    if (flat && d.windows?.some((w) => w.promptDraft))
      need('多模态提示草稿待确认', 'guide', d.windows.find((w) => w.promptDraft).id);
    const notes = issues(d).filter((x) => !['尚无标注', '写明操作目标'].includes(x.msg));
    for (const x of notes) if (!missing.some((m) => m.label === x.msg)) need(x.msg, 'evaluate', x.id);
    const pending = d.events.filter((e) => !e.reviewed);
    if (pending.length) need(pending.length + ' 条待确认', 'event', pending[0].id);
  }
  const key = !touched ? 'empty' : missing.length ? 'partial' : 'done';
  return { key, label: statusNames[key], missing };
}

// Compare the actual content of live records. An audit status is not a change
// to a step's evidence, nor is an unchanged automatic state a new event.
const content = (row) => JSON.stringify(row, (k, v) =>
  ['reviewed', 'edited', 'promptDraft', 'visualReviewed'].includes(k) ? undefined : v);

export function invalidateReview(before, after) {
  if (!after.video.astra || !after.astra) return;
  const a = after.astra;
  const eventsChanged = content(before.events) !== content(after.events);
  const goalChanged = before.goal !== after.goal;
  const outsideChanged = content(before.outside) !== content(after.outside);
  const dialogueChanged = content(before.dialogues) !== content(after.dialogues);
  const visualChanged = content(before.astra?.details?.events) !== content(a.details?.events);
  const guidanceChanged = content(ranges(before)) !== content(ranges(after));
  if (eventsChanged || goalChanged || outsideChanged || visualChanged) {
    a.review = false;
    a.guideReview = false;
  }
  if (dialogueChanged) a.voiceReview = a.safe = false;
  if (eventsChanged || goalChanged || before.astra?.knownAt !== a.knownAt) a.safe = false;
  if (guidanceChanged) a.guideReview = false;
  if (!a.reviews) return;

  const fresh = (a.history?.length || 0) > (before.astra?.history?.length || 0)
    ? a.history.at(-1).key : null;
  const reopen = (key) => {
    const review = a.reviews[key];
    if (key !== fresh && review?.status === '通过') review.status = '待审';
  };
  if (eventsChanged) {
    const old = new Map(stepsOf(before).map((step) => [step.id, step]));
    for (const step of stepsOf(after)) {
      const prior = old.get(step.id);
      if (prior && content(baseRule(prior)) !== content(baseRule(step))) {
        reopen('rules:' + step.id);
        recheckEvidence(after, step.id);
      }
    }
  }
  // A changed or removed proof affects only records that referred to it.
  const changedProofs = new Set();
  if (visualChanged || dialogueChanged) {
    for (const tab of ['dialogue', 'evidence']) {
      const updated = new Map(auditRows(after, tab).map((r) => [idOf(tab, r), content(r)]));
      for (const row of auditRows(before, tab)) {
        const id = idOf(tab, row);
        if (id && updated.get(id) !== content(row))
          changedProofs.add(tab === 'dialogue' ? 'L' + id : id);
      }
    }
  }
  if (!eventsChanged && !outsideChanged && !guidanceChanged && !changedProofs.size) return;
  for (const tab of ['plan', 'states', 'deviation', 'guidance', 'revisions', 'evidence']) {
    const old = new Map(auditRows(before, tab).map((r, i) => [rowKey(tab, r, i), r]));
    auditRows(after, tab).forEach((r, i) => {
      const key = rowKey(tab, r, i);
      if (a.reviews[key]?.status !== '通过' || key === fresh) return;
      const v = r.astraDeviation;
      const refs = [r.evidenceIds, r.evidence_ids, v?.event_ids, v?.recovery_evidence,
        r.startEvidence, r.endEvidence, r.utterance_ids?.map((id) => 'L' + id)];
      if (content(old.get(key)) !== content(r) ||
          refs.some((ids) => ids?.some((id) => changedProofs.has(id)))) reopen(key);
    });
  }
}

// Use the sidebar order even when consecutive steps start at the same time.
// A timed rule is reviewed separately from its original and its other versions.
export function reviewCounts(doc, afterKey) {
  let total = 0, passed = 0, recorded = 0, first, next, after = false;
  stepsOf(doc).forEach((step, index) => {
    const versions = step.versions || [];
    const firstChange = versions[0]?.time_s ?? Infinity;
    // A change at zero supersedes the original throughout playback.
    for (let version = firstChange === 0 ? 0 : -1; version < versions.length; version++) {
      const time = version < 0 ? (step.start < firstChange ? step.start : 0) : versions[version].time_s;
      const key = 'rules:' + step.id + (version < 0 ? '' : '@' + time);
      total++;
      const status = doc.astra?.reviews?.[key]?.status;
      if (status) recorded++;
      if (status === '通过') passed++;
      else if (key !== afterKey && !next) {
        const row = { id: step.id, index, version, time };
        first ??= row;
        if (after) next = row;
      }
      if (key === afterKey) after = true;
    }
  });
  return { total, passed, recorded, next: next || first };
}

export const dimensions = [
  ['任务分解', 'plan.json', 'plan'],
  ['依赖关系推理', 'plan.json', 'rules'],
  ['完成状态识别', 'states.jsonl + events.jsonl', 'evidence'],
  ['当前步骤定位', 'states.jsonl', 'states'],
  ['计划外操作判断', 'deviations.jsonl + plan.json', 'deviation'],
  ['结果失效与恢复', 'deviations.jsonl + states.jsonl', 'deviation'],
  ['提醒时机判断', 'guidance.jsonl', 'guidance'],
  ['提示模态选择', 'guidance.jsonl + evidence/', 'guidance'],
];
// Keep navigation metadata out of audit.json, CSV and the public coverage API.
export function coverage(doc) {
  return reviewDashboard(doc).map(({ target, badge, ...row }) => row);
}

// A case sign-off is a fallback for older drafts without item-level decisions.
// Missing rows and old history entries cannot count as approvals.
function tally(doc, tab, rows, include = () => true) {
  let total = 0, recorded = 0, passed = 0, first;
  rows.forEach((row, i) => {
    if (!include(row)) return;
    const status = rowStatus(doc, tab, row, i);
    total++;
    if (status) recorded++;
    if (status === '通过') passed++;
    else first ??= idOf(tab, row) || String(i);
  });
  return { tab, total, recorded, passed, first, done: total > 0 && passed === total };
}

export function reviewDashboard(doc, references) {
  const d = doc || { events: [] };
  const a = d.astra || {}, duration = d.video?.duration || 0;
  const f = stepsOf(d), stages = new Map(stagesOf(d).map((s) => [s.id, s]));
  const plan = auditRows(d, 'plan'), states = auditRows(d, 'states');
  const revisions = auditRows(d, 'revisions'), visual = auditRows(d, 'evidence');
  const devs = auditRows(d, 'deviation'), windows = ranges(d);
  const guides = windows.filter((w) => w.action === 'guide');
  const proofs = new Map([
    ...visual.filter((e) => Number.isFinite(e.frame_pts_s) && e.observation?.trim())
      .map((e) => [e.event_id, e.frame_pts_s]),
    ...(d.dialogues || []).filter((x) => x.id && ['用户', '操作者'].includes(x.role) && x.text?.trim())
      .map((x) => ['L' + x.id, x.end]),
  ]);
  const okRefs = (ids, time = duration) =>
    Array.isArray(ids) && ids.length > 0 && ids.every((id) => proofs.get(id) <= time + 0.001);
  const refs = new Map((references || (doc ? referenceProblems(d) : [])).map((r) => [r.tab, r]));
  const results = [];
  // badge=false means the case list already has a direct link for this action.
  const problem = (reason, tab, id, badge = true) =>
    ({ reason, target: { tab: 'audit:' + tab, id }, badge });
  const direct = (reason, tab, id, label = reason) =>
    ({ reason, target: { tab, id, label }, badge: false });
  const reference = (tab) => {
    const ref = refs.get(tab);
    return ref && problem(ref.label, tab, ref.id, false);
  };
  const count = (label, group) => label + ' ' + group.passed + '/' + group.total;
  const pending = (label, group, fallback) => {
    if (group.done || (!group.recorded && fallback)) return null;
    return problem(count(label, group) + ' · 待复核', group.tab, group.first, !!group.recorded);
  };
  function flag(number, issue, success = '结构检查通过', na = false) {
    const [name, file, tab] = dimensions[number - 1];
    results.push({
      number, name, file, tab,
      status: issue ? '待补' : na ? '不适用' : '已具备',
      reason: issue?.reason || success,
      target: issue?.target, badge: issue?.badge,
    });
  }

  const nodes = tally(d, 'plan', plan), changes = tally(d, 'revisions', revisions);
  const orphan = f.find((n) => !stages.has(n.parent));
  const empty = [...stages.values()].find((s) => !f.some((n) => n.parent === s.id));
  const incomplete = plan.find((n) => !n.label?.trim() || !n.criterion?.trim());
  const goalField = !d.goal?.trim() ? '任务目标' : !a.initial?.trim() ? '初始计划' :
    !Number.isFinite(a.knownAt) || a.knownAt < 0 || a.knownAt > duration ? '目标可知时间' : '';
  flag(1,
    (goalField && direct('核对' + goalField, goalField === '任务目标' ? 'task' : 'check', null, goalField)) ||
    ((!f.length || !stages.size) && direct('补阶段和细步骤', 'new')) ||
    (orphan && direct(orphan.id + ' 缺所属阶段', 'event', orphan.id)) ||
    (empty && direct(empty.id + ' 阶段缺步骤', 'tree', empty.id)) ||
    (incomplete && direct(incomplete.id + ' 缺名称或验收标准', 'tree', incomplete.id)) ||
    reference('plan') || reference('revisions') ||
    (changes.recorded && pending('计划修订', changes)) ||
    pending('任务节点', nodes, a.review),
    nodes.done ? count('任务节点', nodes) : '已完成案例复核'
  );

  const rules = reviewCounts(d);
  const hasBase = (e) => e.versions?.[0]?.time_s !== 0 && leaves(baseRule(e)).length > 0;
  const deps = f.filter((e) => hasBase(e) || e.versions?.some((v) => leaves(v.requires).length));
  const missingReason = deps.find((e) => hasBase(e) && !e.rationale?.some((x) => x.trim()));
  const reviewed = rules.recorded ? rules.passed === rules.total : !!a.review;
  const summary = rules.recorded || !reviewed ? count('依赖核验', rules) : '已完成案例复核';
  const next = rules.next;
  flag(2,
    !f.length ? direct('缺少细步骤', 'new') :
    missingReason ? problem(summary + ' · 请补充 ' + missingReason.id + ' 的依赖依据', 'rules', missingReason.id) :
    !reviewed ? problem(summary + ' · 复核必要前置与并行关系', 'rules',
      next && next.id + (next.version < 0 ? '' : '@' + next.time), !!rules.recorded) : null,
    summary + (deps.length ? '' : ' · 无必要前置'), !deps.length
  );

  const execution = tally(d, 'states', states);
  const stateReview = pending('执行状态', execution, a.review);
  const linked = new Set(f.flatMap((n) => n.evidenceIds || []));
  const stepIds = new Set(f.map((n) => n.id));
  const supported = new Set();
  for (const s of states) {
    for (const id of s.evidenceIds || []) linked.add(id);
    if (okRefs(s.evidenceIds, s.time)) supported.add(s.node);
  }
  for (const event of visual) {
    if (proofs.has(event.event_id))
      for (const id of event.step_ids || []) if (stepIds.has(id)) supported.add(id);
  }
  const evidence = tally(d, 'evidence', visual, (e) =>
    linked.has(e.event_id) || e.step_ids?.some((id) => stepIds.has(id)));
  const unsupported = f.filter((n) => !supported.has(n.id) && !okRefs(n.evidenceIds));
  const noSteps = !f.length && direct('缺少细步骤', 'new');
  flag(3, noSteps || reference('states') || reference('evidence') ||
    (unsupported.length && problem(unsupported.length + ' 个步骤缺画面或话语证据', 'evidence')) ||
    (evidence.recorded && pending('画面证据', evidence)) ||
    ((execution.recorded || !evidence.done) && stateReview),
    execution.done ? count('执行状态', execution) : evidence.done ? count('画面证据', evidence) : '已完成案例复核'
  );

  const early = f.find((n) => n.start < Math.max(n.from || 0, stages.get(n.parent)?.from || 0));
  const outside = f.find((n) => {
    const s = stages.get(n.parent);
    return !s || n.start < s.start || n.end > s.end || n.start >= n.end;
  });
  flag(4, noSteps ||
    (early && problem(early.id + ' 动作早于步骤引入，请核对', 'plan',
      early.start < (early.from || 0) ? early.id : early.parent)) ||
    (outside && direct(outside.id + ' 的动作区间或所属阶段有误', 'event', outside.id)) ||
    stateReview, execution.done ? count('执行状态', execution) : '已完成案例复核'
  );

  const absent = (what) => !a.review && direct('请在案例核对中确认无' + what,
    'check', null, '行为树与偏差复核');
  const deviations = tally(d, 'deviation', devs);
  const effect = devs.find((x) => !x.astraDeviation?.plan_change?.trim());
  const badTarget = devs.find((x) => !['unrelated', 'uncertain'].includes(x.kind) &&
    !stepIds.has(x.parent || x.target));
  flag(5, !devs.length ? absent('计划外操作') :
    reference('deviation') ||
    (badTarget && problem('核对偏差关联的步骤', 'deviation', badTarget.id)) ||
    (effect && problem('补充偏差对计划的影响', 'deviation', effect.id)) ||
    pending('计划外操作', deviations, a.review),
    !devs.length ? '已确认无计划外操作' : deviations.done ? count('计划外操作', deviations) : '已完成案例复核',
    !devs.length
  );

  const losses = states.filter((s) => s.state === 'invalid');
  const hasLoss = (x) => x.astraDeviation?.invalidated_at_s != null;
  const lossRows = devs.filter(hasLoss);
  const lossStates = new Set();
  const matches = new Set();
  for (const loss of losses) {
    const same = states.filter((s) => s.node === loss.node && s.state === 'done');
    const reset = same.find((s) => s.time > loss.time);
    const row = lossRows.find((x) => {
      const v = x.astraDeviation;
      return (x.parent || x.target) === loss.node && v.invalidated_at_s === loss.time &&
        v.completed_at_s < loss.time && same.some((s) => s.time === v.completed_at_s) &&
        (reset ? v.recovered_at_s === reset.time && okRefs(v.recovery_evidence, reset.time)
          : v.recovered_at_s == null);
    });
    if (!row) continue;
    matches.add(row);
    lossStates.add(loss.key);
    lossStates.add(loss.node + '@' + row.astraDeviation.completed_at_s);
    if (reset) lossStates.add(reset.key);
  }
  const recovery = tally(d, 'deviation', devs, hasLoss);
  const related = tally(d, 'states', states, (s) => lossStates.has(s.key));
  const anyLoss = !!(losses.length || lossRows.length);
  flag(6, !anyLoss ? absent('结果失效') :
    matches.size !== losses.length || matches.size !== lossRows.length
      ? problem('对齐首次完成、失效、恢复及证据', 'deviation', lossRows.find((o) => !matches.has(o))?.id)
      : (related.recorded && pending('相关执行状态', related)) ||
        pending('失效与恢复', recovery, a.review || related.done),
    !anyLoss ? '已确认无结果失效' : recovery.done ? count('失效与恢复', recovery) :
      related.done ? count('相关执行状态', related) : '已完成案例复核', !anyLoss
  );

  const decisions = tally(d, 'guidance', windows);
  const hints = tally(d, 'guidance', windows, (w) => w.action === 'guide');
  const overlap = windows.find((w, i) => i && windows[i - 1].end > w.start + 1e-6);
  const intervalFault = !windows.length || gaps(d).length
    ? direct('补齐全片指导决策', 'window')
    : overlap && direct('窗口重叠', 'window', overlap.id);
  const noReason = windows.find((w) => !w.reason?.trim());
  const boundaries = guides.find((w) => !okRefs(w.startEvidence, w.start) ||
    (w.truncated ? w.end !== duration : !okRefs(w.endEvidence, w.end)) || !w.stopWhen?.trim());
  const decisionReview = pending('指导决策', decisions, a.guideReview);
  flag(7, intervalFault || reference('guidance') ||
    (noReason && direct('补判断依据', 'window', noReason.id)) ||
    (boundaries && problem('补提醒起止证据与停止条件', 'guidance', boundaries.id)) ||
    decisionReview, decisions.done ? count('指导决策', decisions) : '已完成指导时机复核'
  );

  const badGuide = guides.find((w) => promptIssues(w).length);
  const promptFault = badGuide && direct('补提示的' + promptIssues(badGuide).join('、'), 'guide', badGuide.id);
  if (promptFault && reviewedGuide(d, badGuide) && !badGuide.promptDraft) promptFault.badge = true;
  const unconfirmed = guides.find((w) => !reviewedGuide(d, w) || w.promptDraft);
  const track = guides.find((w) => w.cueTrack?.length && !w.visualReviewed);
  flag(8, intervalFault ||
    promptFault ||
    (track && direct('复核逐秒视觉标注', 'visual', track.id)) ||
    (unconfirmed && direct(count('提示组合', hints) + ' · 核对提示组合与定位', 'guide', unconfirmed.id)) ||
    (!guides.length && decisionReview),
    guides.length ? count('提示组合', hints) : '已确认全片无需提醒', !guides.length
  );
  return results;
}

// IDs, not filenames, connect the private evidence timeline and the reference plan.
export function referenceProblems(d) {
  const errors = new Map(),
    details = d.astra?.details || {},
    dialogs = d.dialogues || [],
    visual = details.events || [];
  const proofs = new Map([
    ...visual.map((e) => [e.event_id, e.frame_pts_s ?? e.end_s]),
    ...dialogs.filter((x) => x.id).map((x) => ['L' + x.id, x.end]),
  ]);
  // One chip per category. Open its first affected record, then advance to
  // the next one after correction, even for imported rows without an ID.
  const flag = (tab, id, label) => {
    if (!errors.has(tab)) errors.set(tab, { id, label });
  };
  const check = (tab, id, ids, t = d.video.duration) => {
    if (ids?.some((k) => !proofs.has(k))) flag(tab, id, '证据引用已失效');
    else if (ids?.some((k) => proofs.get(k) > t + 0.001)) flag(tab, id, '证据晚于判断时间');
  };
  for (const [i, e] of visual.entries()) {
    if (
      e.step_ids?.some((id) => !d.events.some((x) => x.id === id)) ||
      e.utterance_ids?.some((id) => !dialogs.some((x) => x.id === id))
    )
      flag('evidence', e.event_id || e.id || String(i), '核对画面关联步骤与原话');
  }
  for (const n of d.events) {
    check('plan', n.id, n.evidenceIds);
    for (const c of n.changes || []) check('states', n.id + '@' + c.time, c.evidenceIds, c.time);
  }
  for (const [i, r] of (details.revisions || []).entries())
    check('revisions', r.id || r.key || String(i), r.evidence_ids, r.time_s);
  const deviations = [...d.events.filter((e) => e.kind === 'error'), ...(d.outside || [])];
  for (const [i, o] of deviations.entries()) {
    const v = o.astraDeviation;
    if (!v) continue;
    const id = o.id || String(i);
    check('deviation', id, v.event_ids);
    check('deviation', id, v.recovery_evidence, v.recovered_at_s ?? d.video.duration);
    if (v.blocked_ids?.some((k) => !stepsOf(d).some((x) => x.id === k)))
      flag('deviation', id, '受阻步骤缺失');
  }
  for (const [i, w] of ranges(d).entries()) {
    const id = w.id || String(i);
    check('guidance', id, w.startEvidence, w.start);
    check('guidance', id, w.endEvidence, w.end);
    if (
      [...(w.startEvidence || []), ...(w.endEvidence || [])].some((k) =>
        dialogs.some((x) => 'L' + x.id === k && ['豆包', '指导者'].includes(x.role))
      )
    )
      flag('guidance', id, '理想指导引用了豆包回答');
  }
  const parts = {
    states: '状态',
    guidance: '提示',
    plan: '任务树',
    revisions: '修订',
    deviation: '偏差',
    evidence: '画面',
  };
  return Array.from(errors, ([tab, { id, label }]) => ({ tab, id, label: parts[tab] + ' · ' + label }));
}

// Shared by the diagram and the full audit form so each decision has one trail.
export function recordReview(doc, key, status, note, original) {
  const a = (doc.astra ??= {});
  const prior = a.reviews?.[key];
  (a.reviews ??= {})[key] = { status, note, original: structuredClone(prior?.original ?? original) };
  (a.history ??= []).push({ time: new Date().toISOString(), key, status, note, author: doc.author });
  if (status === '需修订') {
    if (key.startsWith('guidance:')) a.guideReview = false;
    else if (key.startsWith('dialogue:')) a.voiceReview = false;
    else a.review = false;
  }
}

// A dependency change affects the target step and its linked decisions.
// Approval of an unrelated state or evidence row must not undo earlier approvals.
export function recheckEvidence(doc, stepId) {
  const reviews = doc.astra?.reviews;
  if (!reviews) return;
  for (const tab of ['plan', 'states', 'deviation', 'guidance']) {
    auditRows(doc, tab).forEach((row, i) => {
      const entry = reviews[rowKey(tab, row, i)];
      if (entry?.status !== '通过') return;
      if ((tab === 'plan' && row.id === stepId) || row.node === stepId ||
          row.parent === stepId || row.target === stepId || row.targets?.includes(stepId))
        entry.status = '待审';
    });
  }
}
