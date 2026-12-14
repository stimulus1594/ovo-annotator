import { promptIssues, reviewedGuide, visualRequested } from './guidance.mjs';
import { leaves, ruleAt } from './requirements.mjs';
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

export function progress(doc, errors = [], flat = doc?.video.flat) {
  const missing = errors.map((label) => ({ label, tab: 'media' }));
  const need = (label, tab = 'check', id) => missing.push({ label, tab, id });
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
    if (!Number.isFinite(a.knownAt)) need('目标可知时间');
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
    const unchecked = prompts.filter((w) => !reviewedGuide(d, w) || w.promptDraft);
    if (places.length) need(places.length + ' 条提示待定位', 'guide', places[0].id);
    if (unchecked.length) need(unchecked.length + ' 条多模态提示待复核', 'guide', unchecked[0].id);
    if (!windows.length) need('指导窗口', 'window');
    else if (holes.length)
      need('漏标 ' + round(holes.reduce((sum, [x, y]) => sum + y - x, 0)) + ' 秒', 'window');
    if (windows.some((w, i) => i && windows[i - 1].end > w.start + 1e-6)) need('窗口重叠', 'window');
    if (windows.some((w) => !w.reason?.trim() || (w.action === 'guide' && !w.correction?.trim())))
      need('窗口依据或指导语', 'window');
    if (!a.review) need('行为树与偏差复核');
    if (!a.voiceReview) need('双轨复听');
    if (!a.guideReview) need('指导时机复核');
    if (doc && touched) {
      for (const row of coverage(d)) {
        const verified = row.number < 7 ? a.review : a.guideReview;
        if (
          row.status === '待补' &&
          row.number > 1 &&
          (verified || row.number === 3) &&
          (row.number < 7 || !holes.length)
        )
          need(row.reason, 'audit:' + row.tab);
      }
      for (const x of referenceProblems(d)) need(x.label, 'audit:' + x.tab);
      const needs = Object.entries(a.reviews || {}).filter(([, r]) => r.status === '需修订');
      if (needs.length) need(needs.length + ' 条需修订', 'audit:' + needs[0][0].split(':')[0]);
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

export function invalidateReview(before, after) {
  if (!after.video.astra || !after.astra) return;
  const diff = (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]);
  if (diff('events') || diff('goal') || diff('outside')) {
    after.astra.review = false;
    after.astra.guideReview = false;
  }
  if (diff('dialogues')) after.astra.voiceReview = after.astra.safe = false;
  if (diff('events') || diff('goal')) after.astra.safe = false;
  const guidance = (d) => JSON.stringify((d.windows || []).filter((w) => !w.visualOnly));
  if (guidance(before) !== guidance(after)) after.astra.guideReview = false;
  if (before.astra?.knownAt !== after.astra.knownAt && before.astra?.safe) after.astra.safe = false;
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
export function coverage(d) {
  const a = d?.astra || {},
    f = d ? stepsOf(d) : [],
    s = d ? stagesOf(d) : [],
    windows = d ? ranges(d) : [],
    guides = windows.filter((x) => x.action === 'guide');
  const data = a.details || {},
    visual = data.events || [];
  const errors = d?.events.filter((x) => x.kind === 'error') || [];
  const devs = [...errors, ...(d?.outside || [])];
  const losses = f.flatMap((n) =>
    historyFor(n)
      .filter((x) => x.state === 'invalid')
      .map((x) => ({ step: n, at: x.time }))
  );
  const validEvidence = new Set([
    ...visual.filter((x) => Number.isFinite(x.frame_pts_s)).map((x) => x.event_id),
    ...(d?.dialogues || []).filter((x) => ['用户', '操作者'].includes(x.role)).map((x) => 'L' + x.id),
  ]);
  const okRefs = (xs) => Array.isArray(xs) && xs.length > 0 && xs.every((x) => validEvidence.has(x));
  const anyLoss = losses.length || devs.some((x) => x.astraDeviation?.invalidated_at_s != null);
  const results = [];
  function flag(i, reason = '', na = false) {
    const [name, file, tab] = dimensions[i - 1];
    results.push({
      number: i,
      name,
      file,
      tab,
      status: na ? '不适用' : reason ? '待补' : '已具备',
      reason: reason || '结构检查通过',
    });
  }
  flag(
    1,
    !d?.goal || !a.initial?.trim() || !Number.isFinite(a.knownAt)
      ? '补目标、首次可知时间与初始计划'
      : !f.length || !s.length
        ? '补阶段和细步骤'
        : [...s, ...f].some((x) => !x.criterion?.trim())
          ? '补节点验收标准'
          : ''
  );
  const deps = f.filter((e) => leaves(ruleAt(e)).length);
  flag(
    2,
    !f.length
      ? '缺少细步骤'
      : deps.some((e) => !e.rationale?.some((x) => x.trim()) && !e.versions?.at(-1)?.reason)
        ? '说明依赖依据'
        : !a.review
          ? '复核必要前置与并行关系'
          : !deps.length
            ? '复核无必要前置'
            : '',
    !!f.length && a.review && !deps.length
  );
  const unsupported = f.filter(
    (n) =>
      !visual.some(
        (ev) => ev.step_ids?.includes(n.id) && Number.isFinite(ev.frame_pts_s) && ev.observation?.trim()
      ) && !okRefs(n.evidenceIds)
  );
  flag(
    3,
    !f.length
      ? '缺少步骤状态'
      : unsupported.length
        ? unsupported.length + ' 个步骤缺画面或话语证据'
        : !a.review
          ? '复核执行结果及未知状态'
          : ''
  );
  flag(
    4,
    !f.length
      ? '缺少步骤区间'
      : f.some((n) => n.start < (n.from || 0) || n.start < (s.find((x) => x.id === n.parent)?.from || 0))
        ? '动作早于步骤引入，请核对'
        : !a.review
          ? '核对执行区间及并行步骤'
          : ''
  );
  flag(
    5,
    !a.review
      ? '核对重试、新增、替代及错误'
      : !devs.length
        ? '复核无计划外操作'
        : devs.some((x) => !x.astraDeviation?.plan_change?.trim())
          ? '补充偏差对计划的影响'
          : '',
    a.review && !devs.length
  );
  const completeLoss =
    losses.length &&
    losses.every(
      ({ step, at }) =>
        historyFor(step).some((c) => c.time < at && c.state === 'done') &&
        devs.some((o) => {
          const det = o.astraDeviation;
          const reset = historyFor(step).find((c) => c.time > at && c.state === 'done');
          return (
            (o.parent || o.target) === step.id &&
            det?.invalidated_at_s === at &&
            Number.isFinite(det.completed_at_s) &&
            det.completed_at_s < at &&
            historyFor(step).some((c) => c.time === det.completed_at_s && c.state === 'done') &&
            (reset
              ? det.recovered_at_s === reset.time && okRefs(det.recovery_evidence)
              : det.recovered_at_s == null)
          );
        })
    );
  flag(
    6,
    !a.review
      ? '核对是否发生失效'
      : !anyLoss
        ? '复核无结果失效'
        : !completeLoss
          ? '对齐首次完成、失效、恢复及证据'
          : '',
    a.review && !anyLoss
  );
  flag(
    7,
    !windows.length || gaps(d).length
      ? '补齐全片指导决策'
      : windows.some((w) => !w.reason?.trim())
        ? '补判断依据'
        : guides.some(
              (w) =>
                !okRefs(w.startEvidence) ||
                (!w.truncated && !okRefs(w.endEvidence)) ||
                !w.stopWhen?.trim()
            )
          ? '补提醒起止证据与停止条件'
          : !a.guideReview
            ? '复核提醒与等待边界'
            : ''
  );
  const incomplete = guides.find((w) => promptIssues(w).length);
  flag(
    8,
    incomplete
      ? '补提示的' + promptIssues(incomplete).join('、')
      : guides.some((w) => w.cueTrack?.length && !w.visualReviewed)
        ? '复核逐秒视觉标注'
        : !windows.length || gaps(d).length
          ? '先补齐指导时段'
          : guides.some((w) => !reviewedGuide(d, w) || w.promptDraft)
            ? '逐条核对提示组合与定位'
            : !a.guideReview
              ? '先核对指导时机'
              : !guides.length
                ? '复核全片无需提醒'
                : '',
    a.guideReview && windows.length && !gaps(d).length && !guides.length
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
  const check = (tab, ids, t = d.video.duration) => {
    if (ids?.some((id) => !proofs.has(id))) errors.set(tab, '证据引用已失效');
    else if (ids?.some((id) => proofs.get(id) > t + 0.001)) errors.set(tab, '证据晚于判断时间');
  };
  for (const e of visual) {
    if (
      e.step_ids?.some((id) => !d.events.some((x) => x.id === id)) ||
      e.utterance_ids?.some((id) => !dialogs.some((x) => x.id === id))
    )
      errors.set('evidence', '核对画面关联步骤与原话');
  }
  for (const n of d.events) {
    check('plan', n.evidenceIds);
    for (const c of n.changes || []) check('states', c.evidenceIds, c.time);
  }
  for (const r of details.revisions || []) check('revisions', r.evidence_ids, r.time_s);
  for (const o of [...d.events, ...(d.outside || [])]) {
    const v = o.astraDeviation;
    if (v) {
      check('deviation', v.event_ids);
      check('deviation', v.recovery_evidence, v.recovered_at_s ?? d.video.duration);
      if (v.blocked_ids?.some((id) => !stepsOf(d).some((x) => x.id === id)))
        errors.set('deviation', '受阻步骤缺失');
    }
  }
  for (const w of ranges(d)) {
    check('guidance', w.startEvidence, w.start);
    check('guidance', w.endEvidence, w.end);
    if (
      [...(w.startEvidence || []), ...(w.endEvidence || [])].some((id) =>
        dialogs.some((x) => 'L' + x.id === id && ['豆包', '指导者'].includes(x.role))
      )
    )
      errors.set('guidance', '理想指导引用了豆包回答');
  }
  const parts = {
    states: '状态',
    guidance: '提示',
    plan: '任务树',
    revisions: '修订',
    deviation: '偏差',
    evidence: '画面',
  };
  return Array.from(errors, ([tab, label]) => ({ tab, label: parts[tab] + ' · ' + label }));
}
