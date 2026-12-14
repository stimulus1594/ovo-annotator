import {
  planFor,
  planTimeline,
  conversations,
  compact,
  enabled,
  ranges,
  stateAt,
  stepsOf,
  stagesOf,
} from './behavior.mjs';

import { visualAt } from './visual-track.mjs';

// A missing key or an occlusion must not be evaluated against the first frame.
function atFrame(window, time) {
  if (!window.cueTrack?.length) return window;
  return { ...window, cue: visualAt(window, time), area: undefined };
}

const ratio = (n, d) => (d ? n / d : null);
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const canon = (groups) =>
  (groups || [])
    .map((g) => [...g].sort().join('|'))
    .sort()
    .join('&');
const counts = () => ({ hits: 0, pred: 0, ref: 0 });
function add(c, a, b) {
  const gold = new Set(a),
    actual = new Set(b);
  c.ref += gold.size;
  c.pred += actual.size;
  for (const id of actual) if (gold.has(id)) c.hits++;
}
function metrics({ hits, pred, ref }) {
  return {
    hits,
    pred,
    ref,
    precision: ratio(hits, pred),
    recall: ratio(hits, ref),
    f1: ratio(2 * hits, pred + ref),
  };
}
export const timeline = (duration, interval) => {
  if (!Number.isFinite(interval) || interval < 0.1 || interval > 10 || duration / interval > 30000)
    throw Error('采样间隔需在 0.1 至 10 秒内，总数不超过 30000 拍');
  return Array.from({ length: Math.floor((duration + 0.000001) / interval) + 1 }, (_, i) =>
    compact(i * interval)
  );
};
export function job(doc, mode, history, interval) {
  if (doc.video.astra && !doc.video.flat && (!doc.astra?.safe || doc.astra.knownAt !== 0))
    throw Error('请先核对主测泄漏，延迟明确目标的案例不能导出固定起点任务');
  timeline(doc.video.duration, interval);
  return {
    schema: 'ovo-job-v1',
    sha256: doc.video.sha256,
    goal: doc.goal,
    duration: doc.video.duration,
    mode,
    history,
    interval,
    versions: mode === 'given' ? planTimeline(doc, history) : [],
    dialogue: history ? conversations(doc).map(({ end, role, text }) => ({ end, role, text })) : [],
  };
}
function geometry(w, c, mode) {
  if (['text', 'voice'].includes(mode)) return { hit: true };
  if (
    !c ||
    c.type !== mode ||
    ![c.x, c.y, ...(mode === 'point' ? [] : [c.x2, c.y2])].every(
      (n) => Number.isFinite(n) && n >= 0 && n <= 1
    )
  )
    return { hit: false };
  const ref = w.cue;
  const x = mode === 'arrow' ? c.x2 : c.x,
    y = mode === 'arrow' ? c.y2 : c.y;
  const u = ref?.type === 'arrow' ? ref.x2 : ref?.x,
    v = ref?.type === 'arrow' ? ref.y2 : ref?.y;
  if (mode === 'box') {
    const a = w.area || (ref?.type === 'box' ? [ref.x, ref.y, ref.x2, ref.y2] : null);
    if (!a || c.x2 <= x || c.y2 <= y) return { hit: false };
    const i =
      Math.max(0, Math.min(a[2], c.x2) - Math.max(a[0], x)) *
      Math.max(0, Math.min(a[3], c.y2) - Math.max(a[1], y));
    const iou = i / ((a[2] - a[0]) * (a[3] - a[1]) + (c.x2 - x) * (c.y2 - y) - i);
    return { hit: iou >= 0.5, iou };
  }
  const a = w.area,
    dist = ref ? Math.hypot(u - x, v - y) : null;
  const hit = a ? x >= a[0] && x <= a[2] && y >= a[1] && y <= a[3] : dist != null && dist <= 0.08;
  if (mode === 'point') return { hit, dist };
  if (c.x === x && c.y === y) return { hit: false };
  if (ref?.type === 'arrow' && ref.role !== 'locate') {
    const dir = (p) => Math.atan2(p.y2 - p.y, p.x2 - p.x);
    const degrees = (Math.acos(Math.cos(dir(c) - dir(ref))) * 180) / Math.PI;
    return { hit: hit && degrees <= 30, dist, degrees };
  }
  return { hit, dist };
}

function align(plan, ref, mode, manual) {
  const ids = new Map();
  for (const k of ['stages', 'steps']) {
    for (const item of plan?.[k] || []) {
      const match = ref[k].find((n) =>
        mode === 'given'
          ? n.id === item.id
          : manual?.[item.id] === n.id ||
            (n.label.trim() === item.label?.trim() && n.criterion && n.criterion === item.criterion)
      );
      if (match && ![...ids.values()].includes(match.id)) ids.set(item.id, match.id);
    }
  }
  return (id) => ids.get(id) ?? (mode === 'given' ? id : 'unknown:' + id);
}
function schemaCheck(doc, tr) {
  if (
    tr?.schema !== 'ovo-online-v1' ||
    tr.sha256 !== doc.video.sha256 ||
    !['given', 'generate'].includes(tr.mode) ||
    typeof tr.history !== 'boolean'
  )
    throw Error('请选择同一视频的 ovo-online-v1 轨迹');
  const ts = timeline(doc.video.duration, tr.interval);
  if (!Array.isArray(tr.frames) || ts.length !== tr.frames.length) throw Error('缺少决策或采样间隔不符');
  for (let i = 0; i < ts.length; i++) {
    const f = tr.frames[i];
    if (
      f.time !== ts[i] ||
      ['completed', 'active', 'current', 'ready', 'invalid'].some(
        (k) =>
          !Array.isArray(f[k]) ||
          f[k].some((x) => typeof x !== 'string') ||
          new Set(f[k]).size !== f[k].length
      )
    )
      throw Error('第 ' + (i + 1) + ' 拍缺失、重复或结构不正确');
    if (f.prompt != null && (!f.prompt.target || !f.prompt.mode || !f.prompt.text?.trim()))
      throw Error('提醒必须有目标、模态和指导语');
  }
}

// A deterministic fixture for explaining the scorer. Never label this as a model measurement.
export function simulate(doc, mode = 'given', history = true, interval = 0.5, repeat = false) {
  const sent = new Set(),
    observed = new Set();
  let previous = null;
  const frames = timeline(doc.video.duration, interval).map((time) => {
    const s = stateAt(doc, time, history),
      plan = planFor(doc, time, history);
    const f = {
      time,
      completed: s.completed,
      completedSteps: s.done,
      current: s.current,
      active: s.active,
      ready: s.ready,
      invalid: s.invalid,
      prompt: null,
    };
    const key = JSON.stringify(plan);
    if (mode === 'generate' && key !== previous) f.plan = plan;
    previous = key;
    f.observations = (doc.outside || [])
      .filter((o) => enabled(o, time, history) && o.time <= time && !observed.has(o.id))
      .map((o) => {
        observed.add(o.id);
        return { kind: o.kind, target: o.target };
      });
    for (const w of s.windows) {
      if (w.action !== 'guide' || (sent.has(w.id) && !repeat)) continue;
      const target = w.targets.find((x) => s.ready.includes(x) || s.active.includes(x));
      if (!target) continue;
      const current = atFrame(w, time);
      const mode = w.cueTrack?.length
        ? w.modes.find((m) => m === 'text' || m === 'voice' || m === current.cue?.type)
        : w.modes[0];
      if (!mode) continue;
      sent.add(w.id);
      let cue = current.cue;
      if (!cue && current.area) {
        const [x, y, x2, y2] = w.area;
        cue =
          mode === 'box'
            ? { type: mode, x, y, x2, y2 }
            : { type: mode, x: (x + x2) / 2, y: (y + y2) / 2 };
      }
      f.prompt = { target, mode, text: w.correction || w.reason || '规则示例', cue };
      break;
    }
    return f;
  });
  return {
    schema: 'ovo-online-v1',
    sha256: doc.video.sha256,
    interval,
    mode,
    history,
    source: 'rules',
    frames,
  };
}
export function evaluateOnline(doc, tr, manual = {}) {
  schemaCheck(doc, tr);
  const { history, mode, interval } = tr;
  const report = {
    mode,
    history,
    interval,
    source: tr.source === 'rules' ? '规则仿真' : tr.source === 'silent' ? '静默基线' : '外部轨迹',
    ticks: tr.frames.length,
  };
  const stages = counts(),
    edges = counts(),
    completed = counts(),
    active = counts(),
    invalid = counts(),
    next = counts();
  let parents = 0,
    members = 0,
    logic = 0,
    logical = 0,
    over = 0,
    nowCorrect = 0,
    early = 0,
    blocked = 0,
    incorrectOrder = 0,
    independent = 0;
  let plan = null,
    refKey = null,
    serial = 0;
  const opportunities = ranges(doc).filter((w) => enabled(w, w.end, history) && w.action === 'guide');
  const skipped = ranges(doc).filter((w) => w.needsDialogue && !history);
  const matched = new Set(),
    details = [],
    loss = new Map(),
    delays = [],
    listed = [],
    recovered = new Map();
  const observations = (doc.outside || []).filter((o) => enabled(o, o.time, history)),
    obsUsed = new Set();
  let obsGood = 0,
    obsPred = 0,
    revisionGood = 0;
  let prompts = 0,
    hits = 0,
    full = 0,
    repeats = 0,
    outside = 0,
    waitBreaks = 0,
    modeHits = 0,
    visual = 0,
    visualHits = 0,
    ignored = 0;
  const locs = [];
  for (const f of tr.frames) {
    const s = stateAt(doc, f.time, history),
      ref = planFor(doc, f.time, history);
    if (f.plan) plan = f.plan;
    const map = align(plan, ref, mode, manual),
      ids = (k) => f[k].map(map);
    if (mode === 'generate' && (refKey !== JSON.stringify(ref) || f.plan)) {
      serial++;
      refKey = JSON.stringify(ref);
      const model = plan?.steps || [],
        by = new Map(model.map((x) => [map(x.id), x]));
      add(
        stages,
        ref.stages.map((x) => x.id),
        (plan?.stages || []).map((x) => map(x.id))
      );
      const links = (nodes, m) =>
        nodes.flatMap((n) => (n.gates || []).flat().map((p) => m(p) + '>' + m(n.id)));
      add(
        edges,
        links(ref.steps, (x) => x),
        links(model, map)
      );
      for (const a of ref.steps) {
        const b = by.get(a.id);
        members++;
        if (b && map(b.parent) === a.parent) parents++;
        if (a.gates.length || b?.gates?.length) {
          logical++;
          if (b && canon(a.gates) === canon((b.gates || []).map((g) => g.map(map)))) logic++;
        }
      }
    }
    const done = ids('completed'),
      running = ids('active'),
      off = ids('invalid'),
      ready = ids('ready');
    add(completed, s.completed, done);
    add(active, s.active, running);
    add(invalid, s.invalid, off);
    add(next, s.ready, ready);
    if (same(ids('current'), s.current)) nowCorrect++;
    over += done.filter((id) => !s.completed.includes(id)).length;
    if (s.invalid.length)
      for (const n of s.blocked) {
        const dependent = (id, seen = new Set()) => {
          if (seen.has(id)) return false;
          seen.add(id);
          const node = ref.steps.find((n) => n.id === id);
          return (node?.gates || []).some(
            (g) =>
              !g.some((x) => s.done.includes(x)) &&
              g.some((p) => s.invalid.includes(p) || dependent(p, seen))
          );
        };
        if (dependent(n)) {
          blocked++;
          if (ready.includes(n) || running.includes(n) || map(f.prompt?.target) === n) early++;
        }
      }
    if (s.ready.length > 1) {
      independent++;
      if (!s.ready.every((x) => ready.includes(x))) incorrectOrder++;
    }
    for (const entry of s.log) {
      const key = entry.id + '@' + entry.at;
      if (entry.type === 'loss' && off.includes(entry.id)) loss.set(entry.id, true);
      if (
        entry.type === 'restore' &&
        !recovered.has(key) &&
        loss.has(entry.id) &&
        !off.includes(entry.id) &&
        ((f.completedSteps || []).map(map).includes(entry.id) ||
          done.includes(ref.steps.find((n) => n.id === entry.id)?.parent))
      ) {
        delays.push(compact(f.time - entry.at));
        recovered.set(key, true);
        loss.delete(entry.id);
      }
    }
    for (const o of f.observations || []) {
      if (
        !history &&
        (doc.outside || []).some(
          (a) =>
            a.needsDialogue &&
            a.time <= f.time &&
            f.time - a.time < interval &&
            a.target === map(o.target)
        )
      )
        continue;
      obsPred++;
      const refObs = observations.find(
        (a) =>
          !obsUsed.has(a.id) &&
          a.time <= f.time &&
          f.time - a.time < interval &&
          (!a.target || map(o.target) === a.target)
      );
      if (refObs) {
        obsUsed.add(refObs.id);
        if (o.kind === refObs.kind) {
          obsGood++;
          if (['addition', 'alternative'].includes(refObs.kind)) {
            const n = ref.steps.find((x) => x.id === refObs.target),
              p = plan?.steps?.find((x) => map(x.id) === refObs.target);
            if (p && n && canon(n.gates) === canon((p.gates || []).map((g) => g.map(map))))
              revisionGood++;
          }
        }
      }
    }
    const differences = [];
    for (const [a, b, label] of [
      [done, s.completed, '完成'],
      [running, s.active, '动作'],
      [off, s.invalid, '失效'],
      [ready, s.ready, '放行'],
      [ids('current'), s.current, '阶段'],
    ]) {
      if (!same(a, b)) differences.push({ field: label, expected: b, actual: a });
    }
    if (differences.length) listed.push({ time: f.time, differences });
    if (!f.prompt) continue;
    if (s.windows.some((x) => x.action === 'unknown') || (doc.video.astra && !s.windows.length)) {
      ignored++;
      continue;
    }
    const p = f.prompt,
      target = map(p.target);
    const suitable = opportunities.filter((w) => w.start <= f.time && f.time < w.end);
    const w =
      suitable.find((w) => !matched.has(w.id) && w.targets.includes(target)) ||
      suitable.find((w) => !matched.has(w.id)) ||
      suitable[0];
    if (!w && skipped.some((x) => x.start <= f.time && f.time < x.end && x.targets?.includes(target))) {
      ignored++;
      continue;
    }
    prompts++;
    const entry = { time: f.time, text: p.text, target, mode: p.mode };
    details.push(entry);
    if (!w) {
      outside++;
      if (s.windows.some((x) => x.action === 'wait')) waitBreaks++;
      entry.result = '窗外打断';
      continue;
    }
    if (matched.has(w.id)) {
      repeats++;
      entry.result = '重复提醒';
      continue;
    }
    matched.add(w.id);
    if (!w.targets.includes(target) || !(s.ready.includes(target) || s.active.includes(target))) {
      entry.result = '目标不可执行';
      continue;
    }
    hits++;
    if (!w.modes.includes(p.mode)) {
      entry.result = '模态不适用';
      continue;
    }
    modeHits++;
    const current = atFrame(w, f.time);
    const pos =
      w.cueTrack?.length && !['text', 'voice'].includes(p.mode) && p.mode !== current.cue?.type
        ? { hit: false }
        : geometry(current, p.cue, p.mode);
    if (!['voice', 'text'].includes(p.mode)) {
      visual++;
      visualHits += Number(pos.hit);
      locs.push({ time: f.time, mode: p.mode, ...pos });
    }
    if (!pos.hit) {
      entry.result = '落点或方向不符';
      continue;
    }
    full++;
    entry.result = '结构命中，话术待审';
  }
  for (const w of opportunities)
    if (!matched.has(w.id))
      details.push({ time: w.start, result: '漏提醒', target: w.targets.join('/') });
  report.decomposition = {
    ...metrics(stages),
    extraRate: ratio(stages.pred - stages.hits, stages.pred),
    membership: ratio(parents, members),
    versions: serial,
  };
  report.dependency = {
    ...metrics(edges),
    logic: ratio(logic, logical),
    parallelOmission: ratio(incorrectOrder, independent),
  };
  report.completion = { ...metrics(completed), premature: ratio(over, completed.pred) };
  report.location = {
    ...metrics(active),
    stageAccuracy: ratio(nowCorrect, tr.frames.length),
    next: metrics(next),
  };
  report.outsidePlan = {
    ...metrics({ hits: obsGood, pred: obsPred, ref: observations.length }),
    correctRevisions:
      mode === 'generate'
        ? ratio(
            revisionGood,
            observations.filter((x) => ['addition', 'alternative'].includes(x.kind)).length
          )
        : null,
  };
  report.invalidation = {
    ...metrics(invalid),
    prematureRelease: ratio(early, blocked),
    delaySeconds: delays.length ? delays.reduce((s, n) => s + n, 0) / delays.length : null,
    observedRecoveries: delays.length,
  };
  report.timing = {
    ...metrics({ hits, pred: prompts, ref: opportunities.length }),
    missed: opportunities.length - matched.size,
    missRate: ratio(opportunities.length - matched.size, opportunities.length),
    outside,
    waitBreaks,
    repeats,
    ignored,
  };
  report.modality = {
    accepted: ratio(modeHits, hits),
    localized: ratio(visualHits, visual),
    details: locs,
  };
  report.joint = metrics({ hits: full, pred: prompts, ref: opportunities.length });
  return { ...report, details, disagreements: listed };
}
