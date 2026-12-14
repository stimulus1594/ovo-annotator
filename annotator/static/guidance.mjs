import { visualAt } from './visual-track.mjs';
import { between, round, uid, validCue } from './core.mjs';
import { ranges, stepsOf, modalities, flowProblems } from './behavior.mjs';

export const visualModes = ['point', 'arrow', 'box'];
export const guideRows = (doc) => ranges(doc).filter((w) => w.action === 'guide');
export const visualRequested = (w) => w.modes?.some((m) => visualModes.includes(m));
export const modeLabel = (w) =>
  (w.modes || [])
    .map((x) => modalities[x])
    .filter(Boolean)
    .join(' + ') || '待选模态';
export const promptLabel = (w) => w.correction || w.voiceText || w.reason || '待补提示语';
export const reviewedGuide = (doc, w) => doc.astra?.reviews?.['guidance:' + w.id]?.status === '通过';
export function cueVisible(w, t) {
  if (w?.kind === 'error') return !!w.cue && Math.abs(t - w.end) <= 0.017;
  return !!visualAt(w, t);
}
export function promptIssues(w) {
  const missing = [];
  if (!w.targets?.length) missing.push('目标步骤');
  if (!w.modes?.length) missing.push('提示模态');
  if (!w.correction?.trim()) missing.push('指导语');
  if (!w.preferred?.trim()) missing.push('首选组合');
  if (
    visualRequested(w) &&
    (!w.cue ||
      !w.modes.includes(w.cue.type) ||
      !validCue(w.cue) ||
      !between(w.frame, w.start, w.end) ||
      w.frame >= w.end)
  )
    missing.push('画面定位');
  if (
    w.cue &&
    w.displayEnd != null &&
    (!between(w.displayEnd, w.frame ?? w.start, w.end) || w.displayEnd <= (w.frame ?? w.start))
  )
    missing.push('图示撤下时间');
  if (!w.reason?.trim()) missing.push('提醒依据');
  if (!w.stopWhen?.trim()) missing.push('停止条件');
  if (w.cueRating === 'misleading') missing.push('需纠正图示');
  return missing;
}
export function makeGuide(doc, range, now, existing) {
  if (existing) {
    const w = structuredClone(existing);
    const modes = new Set(w.modes || []);
    if (w.cue) modes.add(w.cue.type);
    // Legacy error-derived windows had a cue but no explicit text mode.
    if (w.correction && !modes.has('voice') && !modes.has('text')) modes.add('text');
    w.modes = [...modes];
    w.preferred ||= modeLabel(w);
    return { ...w, kind: 'guide', frame: w.frame ?? w.start, displayEnd: w.displayEnd ?? w.end };
  }
  const d = doc.video.duration;
  const start =
    range[0] ??
    (range[1] != null ? Math.max(0, round(range[1] - 3)) : Math.min(now, Math.max(0, round(d - 0.1))));
  const next = ranges(doc).find((w) => w.start > start);
  const end = range[1] > start ? range[1] : Math.min(d, round(start + 3), next?.start ?? d);
  const target = stepsOf(doc).find((n) => n.start <= start && start < n.end);
  return {
    kind: 'guide',
    action: 'guide',
    id: uid(),
    start,
    end,
    frame: start,
    displayEnd: end,
    targets: target ? [target.id] : [],
    modes: ['text'],
    preferred: '文字',
    reason: '',
    correction: '',
    stopWhen: '',
  };
}

// Keep one timeline for manual, imported and AI-generated windows. Splitting
// an existing non-guide interval invalidates its shared boundary evidence.
export function editGuidance(doc, draft, { remove = false, confirmed = false } = {}) {
  const next = structuredClone(doc),
    w = structuredClone(draft);
  delete w.kind;
  const old = ranges(next).find((x) => x.id === w.id);
  const derived = next.events.find((e) => e.kind === 'error' && e.id === w.id && !e.skipWindow);
  if (derived) derived.skipWindow = true;
  const meta = (next.astra ??= {}),
    reviews = (meta.reviews ??= {});
  const key = 'guidance:' + w.id,
    previous = reviews[key];
  const result = [],
    affected = [];
  if (!remove) {
    if (
      !between(w.start, 0, doc.video.duration) ||
      !between(w.end, 0, doc.video.duration) ||
      w.start >= w.end
    )
      throw Error('请核对提示起止时间');
    if (
      old?.visualReviewed &&
      (old.start !== w.start ||
        old.end !== w.end ||
        JSON.stringify(old.cue) !== JSON.stringify(w.cue) ||
        old.frame !== w.frame)
    )
      w.visualReviewed = false;
    if (w.cueTrack?.length) {
      if (w.cueTrack.some((k) => k.time < w.start || k.time >= w.end))
        throw Error('视觉关键帧超出提示区间，请先编辑视觉轨');
      if (w.cueTrack.some((k) => k.cue && k.time >= w.displayEnd))
        throw Error('图示撤下时间不能早于可见关键帧');
    }
    if (!w.modes?.length) throw Error('至少选择一种提示模态');
    if (!w.correction?.trim() && !(w.modes.includes('voice') && w.voiceText?.trim()) && !w.cue)
      throw Error('请填写提示语或标出画面位置');
    if (w.cue) {
      if (!validCue(w.cue) || !w.modes.includes(w.cue.type)) throw Error('请检查图示和所选模态');
      if (!between(w.frame, w.start, w.end) || w.frame >= w.end) throw Error('定位帧须落在提示时段内');
      if (!between(w.displayEnd, w.frame, w.end) || w.frame >= w.displayEnd)
        throw Error('图示撤下时间应晚于定位帧且不超过提示结束');
    } else {
      w.frame = null;
      delete w.displayEnd;
      delete w.cueRating;
    }
    if (w.modes.includes('voice') && !w.correction?.trim() && !w.modes.includes('text'))
      w.correction = w.voiceText?.trim() || '';
    if (!w.modes.includes('voice')) delete w.voiceText;
    if (!w.cue && !visualRequested(w)) {
      delete w.area;
      delete w.direction;
    }
    if (old && old.start !== w.start) w.startEvidence = [];
    if (old && old.end !== w.end) {
      w.endEvidence = [];
      w.truncated = false;
    }
    const problems = promptIssues(w);
    if (confirmed && problems.length) throw Error('确认前请补齐' + problems.join('、'));
    w.promptDraft = !confirmed;
    if (
      ranges(next).some(
        (v) => v.id !== w.id && v.action === 'guide' && v.start < w.end && w.start < v.end
      )
    )
      throw Error('此时段已有提示，请点时间轴中的提示编辑，或调整区间');
  }
  for (const other of next.windows || []) {
    if (other.id === w.id) continue;
    if (other.visualOnly || remove || other.end <= w.start || other.start >= w.end) {
      result.push(other);
      continue;
    }
    affected.push(other);
    delete reviews['guidance:' + other.id];
    if (other.start < w.start)
      result.push({ ...other, end: w.start, endEvidence: [], truncated: false });
    if (other.end > w.end)
      result.push({
        ...other,
        id: other.start < w.start ? uid() : other.id,
        start: w.end,
        startEvidence: [],
      });
  }
  if (!remove) result.push(w);
  next.windows = result.sort((a, b) => a.start - b.start);
  const problems = flowProblems(next);
  if (problems.length) throw Error(problems[0].msg);
  const status = remove ? '已移除' : confirmed ? '通过' : '已修改';
  if (remove) delete reviews[key];
  else reviews[key] = { status, note: previous?.note || '', original: previous?.original || old || w };
  (meta.history ??= []).push({
    time: new Date().toISOString(),
    key,
    status,
    note: remove ? '移除多模态提示' : '主窗口多模态提示',
    author: doc.author,
  });
  return { next, affected };
}
