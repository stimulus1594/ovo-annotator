import { baseRule, ruleAt, remap } from './requirements.mjs';
import { blank, readDoc, order, round, between, validCue } from './core.mjs';
import { stepsOf, stagesOf, historyFor, stateAt, ranges, modalities, deviations } from './behavior.mjs';
import { textOf } from './case-files.mjs';
import { gaps, coverage } from './progress.mjs';

const number = (i, prefix, n = 3) => prefix + String(i + 1).padStart(n, '0');
const value = (x) => (typeof x === 'string' ? x : '');
const list = (x) => (Array.isArray(x) ? x : []);
const words = (x) => (list(x).length ? x.join('\n') : value(x));
const lines = (s) =>
  (s || '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
const validID = (s) => typeof s === 'string' && /^[\p{L}\p{N}_-]{1,60}$/u.test(s);
const isUser = (row) => ['用户', '操作者'].includes(row.role);
function requireThat(ok, msg) {
  if (!ok) throw Error(msg);
}
function names(rows, key, prefix, len = 3) {
  const reserved = new Set(),
    result = new Map();
  for (const x of rows) {
    const k = key(x);
    if (new RegExp('^' + prefix + '[0-9]+$').test(k) && !reserved.has(k)) {
      result.set(x, k);
      reserved.add(k);
    }
  }
  let i = 0;
  for (const x of rows)
    if (!result.has(x)) {
      let k;
      do {
        k = number(i++, prefix, len);
      } while (reserved.has(k));
      reserved.add(k);
      result.set(x, k);
    }
  return result;
}
const schemaRows = ['dialogue', 'events', 'states', 'deviations', 'guidance'];
const predictionModes = new Set(['voice', 'text', 'point', 'box'].map((id) => modalities[id]));
const joinLines = (arr) => arr.map((rec) => JSON.stringify(rec) + '\n').join('');
function toSpeech(row, start, end, role) {
  requireThat(
    validID(row.utterance_id) &&
      row.speaker === role &&
      row.verbatim?.trim() &&
      between(row.start_s, start, end) &&
      between(row.end_s, start, end) &&
      row.start_s < row.end_s,
    '原话编号、说话人或时间不正确'
  );
  return {
    id: row.utterance_id,
    role,
    start: row.start_s,
    end: row.end_s,
    text: row.verbatim,
    intent: value(row.intent),
    summary: value(row.summary),
    confidence: value(row.confidence) || '待核',
    source: value(row.source),
  };
}
const cueFrom = ([x, y, x2, y2], type, style) => ({
  ...(type === 'point' ? { type, x, y, radius: x2 } : { type, x, y, x2, y2 }),
  ...(/^#[0-9a-f]{6}$/i.test(style?.color) ? { color: style.color } : {}),
  ...(between(style?.stroke_width, 1, 20) ? { width: style.stroke_width } : {}),
});
const geometryOf = (cue) =>
  cue
    ? cue.type === 'point'
      ? [cue.x, cue.y, cue.radius || 0.015]
      : [cue.x, cue.y, cue.x2, cue.y2]
    : [];

function toWindow(w) {
  const action = w.decision.toLowerCase();
  const window = {
    id: w.id,
    start: w.start_s,
    end: w.end_s,
    action,
    targets: list(w.target_ids),
    reason: value(w.reason),
    correction: value(w.text),
    voiceText: value(w.voice_text),
    textOnlyReason: value(w.no_visual_reason),
    cueRating: value(w.visual_rating),
    stopWhen: value(w.stop_when),
    preferred: value(w.preferred),
    direction: value(w.direction),
    acceptable: list(w.acceptable_actions),
    frame: w.frame_pts_s,
    truncated: !!w.truncated,
    startEvidence: list(w.start_evidence),
    endEvidence: list(w.end_evidence),
  };
  const geo = list(w.geometry);
  if (action === 'guide') {
    window.modes = Object.entries(modalities)
      .filter(([, name]) => list(w.modalities).some((s) => s.includes(name)))
      .map(([id]) => id);
    if (!window.modes.length) window.modes = ['text'];
    if (geo.length) {
      const type =
        geo.length === 3
          ? 'point'
          : w.geometry_type === '框'
            ? 'box'
            : w.geometry_type === '箭头' || window.modes.includes('arrow')
              ? 'arrow'
              : 'box';
      window.cue = cueFrom(geo, type, w.style);
      const until = w.style?.display_s?.[1] ?? w.display_end_s;
      if (between(until, w.frame_pts_s, w.end_s) && until > w.frame_pts_s) window.displayEnd = until;
      if (type === 'arrow' && ['locate', 'movement'].includes(w.arrow_role))
        window.cue.role = w.arrow_role;
      requireThat(
        validCue(window.cue) &&
          Number.isFinite(w.frame_pts_s) &&
          w.frame_pts_s >= w.start_s &&
          w.frame_pts_s < w.end_s,
        '指导定位或时间越界'
      );
      if (!window.modes.includes(window.cue.type)) window.modes.push(window.cue.type);
    }
    if (w.visual_track != null)
      requireThat(Array.isArray(w.visual_track) && w.visual_track.length <= 5000, '视觉关键帧格式无效');
    if (w.visual_track?.length) {
      requireThat(
        w.visual_track.every(
          (key) => Array.isArray(key?.geometry) && [0, 3, 4].includes(key.geometry.length)
        ),
        '关键帧坐标格式错误'
      );
      window.cueTrack = w.visual_track.map((row) => ({
        time: row.time_s,
        cue: row.geometry.length
          ? cueFrom(
              row.geometry,
              row.geometry.length === 3 ? 'point' : row.type === 'arrow' ? 'arrow' : 'box',
              row.style || w.style
            )
          : null,
      }));
      w.visual_track.forEach((row, i) => {
        if (
          row.type === 'arrow' &&
          ['locate', 'movement'].includes(row.arrow_role) &&
          window.cueTrack[i].cue
        )
          window.cueTrack[i].cue.role = row.arrow_role;
      });
      const first = window.cueTrack.find((row) => row.cue);
      for (const key of window.cueTrack) {
        if (key.cue && !window.modes.includes(key.cue.type)) window.modes.push(key.cue.type);
      }
      window.cue = first?.cue;
      window.frame = first?.time ?? null;
      if (!first) delete window.displayEnd;
    }
    if (w.visual_reviewed === true) window.visualReviewed = true;
    if (w.acceptable_region?.length) window.area = w.acceptable_region;
    if (
      w.ovo_prompt_draft ||
      !window.targets.length ||
      (!window.cue && window.modes.some((m) => ['point', 'arrow', 'box'].includes(m)))
    )
      window.promptDraft = true;
  }
  return window;
}
function changesFor(n, raw) {
  if (raw.changes)
    return raw.changes
      .filter((c) => c.node === n.id)
      .map((c) => ({ time: c.time_s, state: c.state, reason: c.reason }));
  let prev = 'unknown';
  const out = [];
  for (const s of list(raw.states)) {
    const code =
      [
        ['active_F', 'active'],
        ['valid_F', 'done'],
        ['invalidated', 'invalid'],
        ['failed', 'failed'],
        ['unknown', 'pending'],
      ].find(([field]) => s[field]?.includes(n.id))?.[1] || 'unknown';
    if (code !== prev)
      out.push({
        time: s.time_s,
        state: code,
        evidenceIds: list(s.evidence_ids),
        reason: words(s.evidence_ids) || value(s.basis) || 'Astra 状态记录',
      });
    prev = code;
  }
  return out;
}
function convert(video, raw, author, start = 0, end = video.duration) {
  const doc = blank(video, author),
    m = raw.meta,
    plan = raw.plan;
  doc.goal = value(m.goal);
  if (plan.ovo_junctions !== undefined) doc.junctions = plan.ovo_junctions;
  doc.astra = {
    success: value(plan.reference_plan.find((n) => n.id === 'G')?.success_test),
    knownAt: m.goal_time_verified === false ? null : (m.goal_known_at_s ?? null),
    outcome: value(m.outcome),
    limitations: words(m.limitations),
    constraints: words(m.constraints),
    initial: words(plan.initial_plan?.stages),
    syncNote: value(m.sync?.basis),
    userOffset: Number(m.sync?.user_offset_ms) || 0,
    assistantOffset: Number(m.sync?.assistant_offset_ms) || 0,
    comparison: value(m.comparison),
    details: {
      revisions: list(plan.revisions),
      alternatives: list(plan.unverified_alternatives),
      events: raw.events.filter((e) => !/^L[UA]/.test(e.event_id)),
    },
  };
  const lookup = new Map(raw.events.map((e) => [e.event_id, e]));
  const nodes = plan.reference_plan.filter((n) => n.id !== 'G');
  for (const n of nodes) {
    requireThat(/^[SF][\w-]+$/.test(n.id), '阶段和步骤须使用 S / F 编号');

    const kind = n.id.startsWith('F') ? 'fine' : 'coarse';
    const changes = kind === 'fine' ? changesFor(n, raw) : [];
    const ev = list(n.evidence_ids)
      .map((id) => lookup.get(id))
      .filter(Boolean);
    const times = [...ev.flatMap((e) => [e.start_s, e.end_s]), ...changes.map((c) => c.time)].filter(
      Number.isFinite
    );
    const first = n.start_s ?? (times.length ? Math.min(...times) : (n.visible_from_s ?? start));
    let last = n.end_s ?? (times.length ? Math.max(...times) : first);
    if (last === first && n.end_s == null) last = Math.min(end, first + 0.033);
    requireThat(first >= start && last <= end && last > first, '步骤超出选段或没有可用区间');
    doc.events.push({
      id: n.id,
      kind,
      parent: kind === 'fine' ? n.parent_id : '',
      start: first,
      end: last,
      label: value(n.action),
      criterion: value(n.success_test),
      from: n.visible_from_s ?? start,
      evidence:
        ev
          .map((e) => e.observation)
          .filter(Boolean)
          .join('；') ||
        value(n.observation) ||
        value(n.result),
      reviewed: false,
      source: author,
      gates: kind === 'fine' ? n.gates || [] : [],
      requirement: kind === 'fine' ? n.original_requires || n.requires : undefined,
      versions: kind === 'fine' ? n.dependency_versions : undefined,
      changes,
      object: value(n.object),
      maintain: value(n.maintain),
      rationale: list(n.rationale),
      evidenceIds: list(n.evidence_ids),
      optional: !!n.optional,
      needsDialogue: !!n.needs_dialogue,
      result: 'pending',
      observedResult: value(n.result),
    });
  }
  for (const s of stagesOf(doc)) {
    const children = stepsOf(doc).filter((f) => f.parent === s.id);
    const node = nodes.find((n) => n.id === s.id);
    if (children.length && node.start_s == null) {
      s.start = Math.min(...children.map((f) => f.start));
      s.end = Math.max(...children.map((f) => f.end));
    }
  }
  const stepIds = new Set(stepsOf(doc).map((n) => n.id));
  doc.outside = [];
  for (const row of raw.deviations) {
    const target = list(row.target_F)[0] || value(row.target_F);
    const evidence = list(row.event_ids)
      .map((id) => lookup.get(id))
      .filter(Boolean);
    const t = row.start_s ?? evidence[0]?.start_s ?? row.invalidated_at_s;
    requireThat(between(t, start, end), '偏差时间缺失或越界');
    if (/错误|报错|error/i.test(row.type) && stepIds.has(target) && row.end_s !== t) {
      const b = row.end_s ?? evidence.at(-1)?.end_s ?? Math.min(end, t + 0.033);
      doc.events.push({
        kind: 'error',
        id: row.id,
        start: t,
        end: b,
        until: b,
        skipWindow: true,
        parent: target,
        category: '其他',
        label: value(row.type),
        evidence: value(row.reason),
        correction: value(row.correction),
        textOnlyReason: '请对照独立指导窗口',
        source: author,
        reviewed: false,
        astraDeviation: row,
      });
    } else {
      doc.outside.push({
        id: row.id,
        time: t,
        kind: Object.keys(deviations).find((k) => deviations[k] === row.type) || 'deviation',
        target: stepIds.has(target) ? target : '',
        reason: value(row.reason) || value(row.type),
        astraDeviation: row,
      });
    }
  }
  doc.events = order(doc.events);
  doc.dialogues = raw.dialogue.map((row) => toSpeech(row, start, end, row.speaker));
  doc.windows = raw.guidance
    .filter((w) => !w.ovo_gap)
    .map(toWindow)
    .concat(
      (raw.visuals || []).map((w) => {
        const row = toWindow(w);
        row.visualOnly = true;
        row.cueTrack ??= row.cue ? [{ time: row.frame, cue: row.cue }] : [];
        row.modes = [...new Set((row.cueTrack || []).flatMap((k) => (k.cue ? [k.cue.type] : [])))];
        delete row.promptDraft;
        return row;
      })
    );
  return readDoc(doc, video);
}
function uniqueRows(rows, key) {
  requireThat(
    Array.isArray(rows) &&
      rows.length <= 5000 &&
      rows.every((r) => validID(r?.[key])) &&
      new Set(rows.map((r) => r[key])).size === rows.length,
    '存在重复或无效的 ' + key
  );
}
function validate(raw, start, end) {
  for (const [key, id] of [
    ['dialogue', 'utterance_id'],
    ['events', 'event_id'],
    ['deviations', 'id'],
    ['guidance', 'id'],
  ])
    uniqueRows(raw[key], id);
  uniqueRows(raw.plan.reference_plan, 'id');
  for (const row of [...raw.events, ...raw.dialogue, ...raw.guidance]) {
    requireThat(
      between(row.start_s, start, end) &&
        between(row.end_s, row.start_s, end) &&
        (row.frame_pts_s == null || between(row.frame_pts_s, start, end)),
      '证据或指导时间越界'
    );
  }
  for (const u of raw.dialogue) requireThat(['用户', '豆包'].includes(u.speaker), '转写角色错误');
  for (const c of raw.changes || [])
    requireThat(
      between(c.time_s, start, end) &&
        raw.plan.reference_plan.some((n) => n.id === c.node && n.id.startsWith('F')),
      '状态记录不属于当前步骤或选段'
    );
  const known = raw.meta.goal_known_at_s;
  requireThat(known == null || between(known, 0, end), '目标首次可知时间越界');
}
export function predictionDoc(target, reply, payload) {
  const { astra, profile, ...run } = reply,
    { start, end } = payload;
  requireThat(
    reply.model === 'gpt-6.3-astra' &&
      profile === payload.profile &&
      start === run.start &&
      end === run.end &&
      astra,
    '模型或时间范围不匹配'
  );
  uniqueRows(astra.dialogue, 'utterance_id');
  if (profile === 'astra-assistant') {
    requireThat(
      !payload.frames.length && payload.audio && Object.keys(astra).every((k) => k === 'dialogue'),
      '豆包转写只能包含对话'
    );
    const d = structuredClone(target);
    const added = astra.dialogue.map((x) => toSpeech(x, start, end, '豆包'));
    requireThat(added.length, '未识别出豆包原话，当前稿保持不变');
    const kept = (d.dialogues || []).filter((x) => isUser(x) || x.start >= end || x.end <= start);
    const used = new Set(kept.map((x) => x.id));
    let seq = 0;
    for (const row of added) {
      while (used.has(row.id)) row.id = number(seq++, 'A');
      used.add(row.id);
    }
    d.dialogues = order([...kept, ...added]);
    d.astra = {
      ...d.astra,
      assistantRun: run,
      voiceReview: false,
      noAssistant: false,
      comparison: '',
      safe: false,
    };
    return readDoc(d, target.video);
  }
  requireThat(
    !astra.dialogue.length || (payload.audio && astra.dialogue.every((x) => x.speaker === '用户')),
    '参考稿中出现未提供的语音'
  );
  const frames = new Set(payload.frames.map((f) => f.time));
  for (const row of [...astra.events, ...astra.guidance])
    requireThat(row.frame_pts_s == null || frames.has(row.frame_pts_s), '候选引用了未提供的画面');
  for (const row of astra.guidance) {
    if (row.decision !== 'GUIDE') {
      row.modalities ??= [];
      row.geometry ??= [];
    }
    requireThat(
      Array.isArray(row.modalities) && row.modalities.every((mode) => predictionModes.has(mode)),
      'Astra 预标的视觉模态仅允许点和矩形框'
    );
    const types = row.modalities.filter((mode) => mode === modalities.point || mode === modalities.box);
    const matchesShape = (geometry) =>
      Array.isArray(geometry) &&
      (geometry.length === 0 ||
        (row.decision === 'GUIDE' &&
          types.length === 1 &&
          geometry.length === (types[0] === modalities.point ? 3 : 4)));
    requireThat(matchesShape(row.geometry), 'Astra 预标的定位坐标必须与点或矩形框模态匹配');
    const track = row.visual_track ?? [];
    requireThat(
      Array.isArray(track) &&
        (!track.length || (row.decision === 'GUIDE' && types.length === 1)) &&
        track.every(
          (key, i) =>
            frames.has(key.time_s) &&
            key.time_s >= row.start_s &&
            key.time_s < row.end_s &&
            (!i || key.time_s > track[i - 1].time_s) &&
            key.type == null &&
            matchesShape(key.geometry)
        ),
      'Astra 预标的关键帧必须按时间排序、引用已提供的画面并匹配视觉模态'
    );
    if (track.length) {
      const first = track.find((key) => key.geometry.length);
      requireThat(
        first &&
          first.time_s === row.frame_pts_s &&
          JSON.stringify(first.geometry) === JSON.stringify(row.geometry),
        'Astra 预标的首个可见关键帧与定位帧不一致'
      );
    }
  }
  const raw = {
    ...astra,
    meta: astra,
    plan: {
      reference_plan: astra.steps,
      initial_plan: { stages: astra.initial_stages },
      revisions: astra.revisions,
    },
  };
  validate(raw, start, end);
  const doc = convert(target.video, raw, 'Astra 候选', start, end);
  doc.run = { ...run, profile, voice: !!payload.audio };
  doc.astra.userOffset = target.astra?.userOffset || 0;
  doc.astra.assistantOffset = target.astra?.assistantOffset || 0;
  if (!doc.goal) doc.goal = payload.goal;
  return doc;
}
export async function importCase(files, video, id) {
  const matches = Array.from(files.keys()).filter((k) => k === 'meta.json' || k.endsWith('/meta.json'));
  const name =
    matches.find((k) => ('/' + k).endsWith('/' + id + '/meta.json')) ||
    (matches.length === 1 ? matches[0] : null);
  requireThat(name, '找不到当前案例的 meta.json');
  const base = name.slice(0, -9);
  const read = (k) => textOf(files.get(base + k));
  const meta = JSON.parse(await read('meta.json'));
  requireThat(
    meta.case_id === id &&
      Math.abs(meta.sources[0].duration_s - video.duration) < 0.1 &&
      (!meta.sources[0].sha256 || video.sha256 === meta.sources[0].sha256),
    '案例编号、时长或视频校验值不匹配'
  );
  const raw = { meta, plan: JSON.parse(await read('plan.json')) };
  const tables = files.has(base + 'visuals.jsonl') ? [...schemaRows, 'visuals'] : schemaRows;
  for (const k of tables)
    raw[k] = (await read(k + '.jsonl'))
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l));
  validate(raw, 0, video.duration);
  if (raw.visuals) uniqueRows([...raw.guidance, ...raw.visuals], 'id');
  const doc = convert(video, raw, 'Astra 审核稿');
  if (files.has(base + 'audit.json')) doc.astra.audit = JSON.parse(await read('audit.json'));
  return doc;
}

function visual(w, video) {
  const first = w.cueTrack?.find((k) => k.cue);
  const cue = w.cueTrack ? first?.cue : w.cue,
    geo = cue ? geometryOf(cue) : null;
  const t = geo ? (first?.time ?? w.frame ?? w.start) : null;
  if (geo) requireThat(t >= w.start && t < w.end, '定位帧必须在指导窗口内');
  return {
    geometry: geo,
    ...(w.cueTrack
      ? {
          visual_track: w.cueTrack.map(({ time, cue }) => ({
            time_s: time,
            geometry: geometryOf(cue),
            ...(cue?.type === 'arrow' ? { type: 'arrow', arrow_role: cue.role } : {}),
            ...(cue ? { style: { color: cue.color, stroke_width: cue.width } } : {}),
          })),
          visual_reviewed: !!w.visualReviewed,
        }
      : {}),
    frame_pts_s: t,
    frame_size: geo ? [video.width, video.height] : null,
    acceptable_region: w.area || (cue?.type === 'box' ? geo : null),
    style: geo
      ? {
          color: cue.color || '#e5483f',
          stroke_width: cue.width || 5,
          unit: 'px',
          ...(w.displayEnd != null || !w.cueTrack ? { display_s: [t, w.displayEnd ?? w.end] } : {}),
        }
      : null,
  };
}
export function toAstra(doc, id, report) {
  const video = doc.video,
    a = doc.astra || {},
    D = video.duration,
    stages = stagesOf(doc),
    steps = stepsOf(doc),
    events = [];
  const nodeNames = new Map([
    ...names(stages, (x) => x.id, 'S', 2),
    ...names(steps, (x) => x.id, 'F', 2),
  ]);
  const translate = new Map([...nodeNames].map(([x, id]) => [x.id, id]));
  const ref = (id) => translate.get(id) || id;
  const mapped = (arr) => arr.map(ref);
  const roleNames = { user: '人声', assistant: '豆包声' };
  const meta = {
    case_id: id,
    sources: [
      { role: '视频', duration_s: D, sha256: video.sha256, width: video.width, height: video.height },
      ...Object.entries(video.tracks || {}).map(([role, x]) => ({
        role: roleNames[role],
        duration_s: x.duration,
        sample_rate: x.rate,
        channels: x.channels,
        bits: x.bits,
      })),
    ],
    sync: {
      basis: a.syncNote || '',
      user_offset_ms: a.userOffset || 0,
      assistant_offset_ms: a.assistantOffset || 0,
      reviewed: !!a.voiceReview,
    },
    goal: doc.goal,
    goal_known_at_s: a.knownAt ?? 0,
    goal_time_verified: a.knownAt != null,
    constraints: lines(a.constraints),
    outcome: a.outcome || null,
    limitations: [...lines(a.limitations), ...report.missing.map((x) => '待补 · ' + x.label)],
    comparison: a.comparison || '',
    status: report.label,
    eligible_for_main: report.key === 'done' && a.knownAt === 0 && !!a.safe,
  };
  const speech = order(doc.dialogues || []);
  const ids = new Map([
    ...names(speech.filter(isUser), (x) => x.id, 'U'),
    ...names(
      speech.filter((x) => !isUser(x)),
      (x) => x.id,
      'A'
    ),
  ]);
  const dialogue = speech.map((row) => ({
    utterance_id: ids.get(row),
    start_s: row.start,
    end_s: row.end,
    speaker: isUser(row) ? '用户' : '豆包',
    verbatim: row.text,
    intent: row.intent || '',
    summary: row.summary || '',
    source: isUser(row) ? '人声.wav' : '豆包声.wav',
    confidence: row.confidence || '待核',
    overlap_ids: speech
      .filter((x) => isUser(x) !== isUser(row) && x.start < row.end && row.start < x.end)
      .map((x) => ids.get(x)),
  }));
  for (const u of dialogue)
    events.push({
      event_id: 'L' + u.utterance_id,
      start_s: u.start_s,
      end_s: u.end_s,
      kind: '对话',
      observation: u.verbatim,
      utterance_ids: [u.utterance_id],
      step_ids: [],
      frame_pts_s: null,
      source: u.source,
      confidence: u.confidence,
    });
  const speechRefs = new Map(speech.map((s) => [s.id, ids.get(s)]));
  for (const row of a.details?.events || [])
    events.push({
      ...row,
      source: '视频',
      step_ids: mapped(list(row.step_ids)),
      utterance_ids: list(row.utterance_ids).map((id) => speechRefs.get(id) || id),
    });
  const used = new Set(events.map((e) => e.event_id));
  const evidenceFor = new Map();
  let cursor = 0;
  for (const e of doc.events) {
    const ids = Array.from(
      new Set([
        ...(e.evidenceIds || []),
        ...events.filter((r) => r.step_ids.includes(ref(e.id))).map((r) => r.event_id),
      ])
    ).filter((k) => used.has(k));
    if (!ids.length && e.evidence) {
      let k;
      do {
        k = number(cursor++, 'V');
      } while (used.has(k));
      used.add(k);
      ids.push(k);
      events.push({
        event_id: k,
        start_s: e.start,
        end_s: e.end,
        kind: { coarse: '阶段', fine: '动作', error: '错误', qa: '问答', issue: '疑问' }[e.kind],
        observation: e.evidence,
        frame_pts_s: null,
        utterance_ids: [],
        step_ids: translate.has(e.id) ? [ref(e.id)] : e.parent ? [ref(e.parent)] : [],
        source: '视频',
        confidence: e.reviewed ? '已核' : '待核',
      });
    }
    evidenceFor.set(e.id, ids);
  }
  events.sort((x, y) => x.start_s - y.start_s);
  const node = (e) => {
    const f = e.kind === 'fine',
      requires = f
        ? remap(ruleAt(e), ref)
        : { all: steps.filter((x) => x.parent === e.id && !x.optional).map((x) => ref(x.id)) };
    const row = {
      id: ref(e.id),
      parent_id: f ? ref(e.parent) : 'G',
      action: e.label,
      object: e.object || '',
      maintain: e.maintain || '',
      success_test: e.criterion || '',
      result: e.observedResult || '',
      observation: e.evidence,
      requires,
      rationale: e.rationale || [],
      evidence_ids: evidenceFor.get(e.id),
      visible_from_s: e.from ?? 0,
      start_s: e.start,
      end_s: e.end,
      optional: !!e.optional,
      needs_dialogue: !!e.needsDialogue,
    };
    if (e.versions?.length) {
      row.original_requires = remap(baseRule(e), ref);
      row.dependency_versions = e.versions.map((o) => ({
        time_s: o.time_s,
        requires: remap(o.requires, ref),
        reason: o.reason,
      }));
    }
    return row;
  };
  const plan = {
    ...(doc.junctions?.length ? { ovo_junctions: doc.junctions.map(j =>
      ({ id: j.id, operator: j.operator, inputs: j.inputs.map(ref) })) } : {}),
    initial_plan: { time_s: a.knownAt ?? 0, stages: lines(a.initial) },
    revisions: a.details?.revisions || [],
    reference_plan: [
      {
        id: 'G',
        action: doc.goal,
        parent_id: null,
        object: '',
        success_test: a.success || '',
        result: a.outcome || '',
        requires: { all: stages.map((x) => ref(x.id)) },
        rationale: [],
        evidence_ids: [],
        visible_from_s: a.knownAt ?? 0,
      },
      ...stages.map(node),
      ...steps.map(node),
    ],
    unverified_alternatives: a.details?.alternatives || [],
  };
  const outside = doc.events.filter((e) => e.kind === 'error').concat(doc.outside || []);
  const devNames = names(outside, (x) => x.id, 'D');
  const devs = outside.map((o) => {
    const data = o.astraDeviation || {};
    return {
      id: devNames.get(o),
      type: o.kind === 'error' ? '错误' : data.type || deviations[o.kind],
      event_ids: data.event_ids || evidenceFor.get(o.id) || [],
      target_F: ref(o.parent || o.target) || null,
      reason: o.evidence || o.reason,
      plan_change: data.plan_change || '',
      start_s: o.start ?? o.time,
      end_s: o.end ?? data.end_s ?? o.time,
      correction: o.correction || data.correction || '',
      completed_at_s: data.completed_at_s ?? null,
      invalidated_at_s: data.invalidated_at_s ?? null,
      blocked_ids: mapped(data.blocked_ids || []),
      recovered_at_s: data.recovered_at_s ?? null,
      recovery_evidence: data.recovery_evidence || [],
    };
  });
  const windows = [
    ...ranges(doc),
    ...gaps(doc).map(([start, end]) => ({
      start,
      end,
      action: 'unknown',
      reason: '尚未标注',
      gap: true,
    })),
  ].sort((x, y) => x.start - y.start);
  const manualWindows = (doc.windows || []).filter((w) => w.visualOnly);
  const winNames = names([...windows, ...manualWindows], (x) => x.id, 'W');
  const guidanceRow = (w) => ({
    id: winNames.get(w),
    decision: w.action.toUpperCase(),
    start_s: w.start,
    end_s: w.end,
    target_ids: mapped(w.targets || []),
    reason: w.reason || '',
    start_evidence: w.startEvidence || [],
    end_evidence: w.endEvidence || [],
    text: w.correction || null,
    voice_text: w.modes?.includes('voice') ? w.voiceText || w.correction || null : null,
    no_visual_reason: w.cue ? null : w.textOnlyReason || null,
    visual_rating: w.cueRating || null,
    geometry_type: w.cue ? modalities[w.cue.type] : null,
    arrow_role: w.cue?.role || null,
    ovo_prompt_draft: !!w.promptDraft,
    acceptable_actions: w.acceptable?.length ? w.acceptable : w.correction ? [w.correction] : [],
    modalities: (w.modes || []).map((m) => modalities[m]),
    preferred: w.preferred || modalities[w.modes?.[0]] || null,
    ...visual(w, video),
    direction: w.direction || '',
    stop_when: w.stopWhen || '',
    truncated: !!w.truncated,
    ovo_gap: !!w.gap,
  });
  const guidance = windows.map(guidanceRow);
  const visuals = manualWindows.map(guidanceRow);
  const checkpoints = new Set([
    0,
    ...(a.details?.revisions || []).map((x) => x.time_s),
    ...devs.flatMap((o) => [o.start_s, o.end_s, o.completed_at_s, o.invalidated_at_s, o.recovered_at_s]),
    ...events.flatMap((e) => [e.start_s, e.end_s, e.frame_pts_s]),
    ...steps.flatMap((e) => [
      e.from,
      ...historyFor(e).map((a) => a.time),
      ...(e.versions || []).map((a) => a.time_s),
    ]),
    ...guidance.flatMap((w) => [w.start_s, w.end_s]),
    ...stages.map((e) => e.from),
  ]);
  const ever = new Set(),
    changes = [],
    last = new Map();
  const states = [...checkpoints]
    .filter((t) => between(t, 0, D) && t < D)
    .sort((a, b) => a - b)
    .map((t) => {
      const s = stateAt(doc, t),
        evidence = [
          ...new Set([
            ...events.filter((e) => (e.frame_pts_s ?? e.end_s) === t).map((e) => e.event_id),
            ...steps.flatMap((n) =>
              (n.changes || []).filter((c) => c.time === t).flatMap((c) => c.evidenceIds || [])
            ),
          ]),
        ];
      for (const k of s.done) ever.add(ref(k));
      const filter = (state) => steps.filter((n) => s.phase.get(n.id) === state).map((n) => ref(n.id));
      const state = {
        time_s: t,
        active_branch: s.current.length ? mapped(s.current) : '观察与验收',
        active_S: mapped(s.current),
        active_F: mapped(s.active),
        ever_completed: [...ever],
        valid_S: mapped(s.completed),
        valid_F: mapped(s.done),
        failed: filter('failed'),
        invalidated: mapped(s.invalid).filter((k) => ever.has(k)),
        blocked: mapped(s.blocked),
        unknown: filter('pending'),
        next_allowed: mapped(s.ready),
        evidence_ids: evidence,
        dependencies: Object.fromEntries(
          steps.filter((n) => (n.from || 0) <= t).map((n) => [ref(n.id), remap(ruleAt(n, t), ref)])
        ),
      };
      for (const n of steps) {
        const k = ref(n.id);
        const name =
          [
            ['active_F', '进行中'],
            ['valid_F', '完成'],
            ['failed', '失败'],
            ['invalidated', '失效'],
            ['unknown', '待核'],
          ].find(([f]) => state[f].includes(k))?.[1] || '未开始';
        if ((last.get(k) || '未开始') !== name)
          changes.push({
            key: k + '@' + t,
            node: k,
            time_s: t,
            state: name,
            evidence_ids: evidence,
            reason: s.last.get(n.id)?.reason || '',
          });
        last.set(k, name);
      }
      return state;
    });
  const audit = {
    coverage: coverage(doc),
    case_id: id,
    author: doc.author,
    progress: report.label,
    missing: report.missing.map((x) => x.label),
    reviews: a.reviews || {},
    history: a.history || [],
    previous: a.audit ?? null,
  };
  return { meta, plan, dialogue, events, states, changes, deviations: devs, guidance, visuals, audit };
}
async function captureEvidence(data, src) {
  const files = [],
    images = new Map(),
    marks = [];
  for (const row of data.events)
    if (row.frame_pts_s != null) marks.push([row.frame_pts_s, (path) => (row.source = path)]);
  for (const w of [...data.guidance, ...data.visuals]) {
    if (w.geometry) marks.push([w.frame_pts_s, (path) => (w.style.image = path)]);
    for (const key of w.visual_track || [])
      if (key.geometry.length)
        marks.push([
          key.time_s,
          (path) => {
            (key.style ??= {}).image = path;
          },
        ]);
  }
  if (!marks.length || !src) return files;
  const v = document.createElement('video'),
    c = document.createElement('canvas');
  const wait = (type) =>
    new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error('提取证据超时')), 15000);
      v['on' + type] = () => {
        clearTimeout(timer);
        ok();
      };
      v.onerror = () => {
        clearTimeout(timer);
        fail(Error('无法读取证据帧'));
      };
    });
  v.muted = true;
  v.preload = 'auto';
  try {
    const init = wait('loadeddata');
    v.src = src;
    await init;
    c.width = Math.min(1280, v.videoWidth);
    c.height = Math.round((v.videoHeight * c.width) / v.videoWidth);
    for (const [t, set] of marks.sort((x, y) => x[0] - y[0])) {
      if (!images.has(t)) {
        if (Math.abs(v.currentTime - t) > 0.0001) {
          const seek = wait('seeked');
          v.currentTime = t;
          await seek;
        }
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
        const path = 'evidence/frame-' + String(t) + 's.jpg';
        files.push([path, new Uint8Array(await blob.arrayBuffer())]);
        images.set(t, path);
      }
      set(images.get(t));
    }
  } finally {
    v.removeAttribute('src');
    v.load();
  }
  return files;
}
export async function exportCase(doc, id, report, src) {
  const data = toAstra(doc, id, report);
  const entries = await captureEvidence(data, src);
  for (const k of ['meta', 'plan', 'audit'])
    entries.push([k + '.json', JSON.stringify(data[k], null, 2) + '\n']);
  for (const k of [...schemaRows, 'changes']) entries.push([k + '.jsonl', joinLines(data[k])]);
  if (data.visuals.length) entries.push(['visuals.jsonl', joinLines(data.visuals)]);
  const overview = data.audit.coverage
    .map((x) => [x.name, x.status, x.file, x.reason].join(' · '))
    .join('\n\n');
  entries.push([
    'review.md',
    `# ${id} · ${report.label}

目标　${doc.goal}

结局　${data.meta.outcome || '待核'}

共 ${data.dialogue.length} 句对话，${data.events.length} 条证据，${stepsOf(doc).length} 个步骤。

待补　${data.audit.missing.join('、') || '无'}

实际回答对照　${data.meta.comparison || '待核'}

## 八项能力核对

${overview}

本包是内部审核材料。证据图由浏览器按时间定位，需对照原片确认。未知区间中 ovo_gap 为 true 表示漏标。无目标时间时以 0 作为审核台兼容占位，goal_time_verified 为 false。未运行模型评测。
`,
  ]);
  return entries;
}
