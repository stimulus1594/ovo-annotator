// Shared by the browser, the offline scorer and the regression tests.
import { reportVideos, reportExample } from './cases.mjs';
import { flowProblems } from './behavior.mjs';
export const SCHEMA = 'ovo-video-v1';
export const kinds = { coarse: '粗标', fine: '细标', error: '报错', qa: '问答', issue: '疑问' };
export const categories = ['方向', '对象', '顺序', '遗漏', '状态', '其他'];
export const round = (n) => Math.round(n * 1000) / 1000;
export const between = (n, a, b) => Number.isFinite(n) && n >= a && n <= b;
export const order = (rows) => [...rows].sort((a, b) => a.start - b.start || b.end - a.end);
export const time = (s) =>
  [Math.floor(s / 60), Math.floor(s % 60)].map((v) => String(v).padStart(2, '0')).join(':') +
  '.' +
  String(Math.floor(s * 1000 + 0.00001) % 1000).padStart(3, '0');
export const uid = () => crypto.randomUUID().slice(0, 12);
export const trialAuthor = 'GPT-6.3 试标';
export const sampleAuthor = '示例标注';
export const samples = {
  gpu: {
    id: 'gpu',
    title: '显卡检查与盖板操作',
    source: 'R129-25Aug-GraphicsCard',
    offset: 153,
    duration: 30,
    goal: '检查机箱内的显卡与卡扣。',
    sha256: 'bf04ab09705cdd1c834fc50762ef36c572e4e7ab775e33ab77bd52b263997c35',
  },
  gopro: {
    id: 'gopro',
    title: '更换 GoPro 电池',
    source: 'R0027-12-GoPro',
    offset: 30,
    duration: 30,
    goal: '更换 GoPro 的电池。',
    sha256: 'c0836a61e97de322c65a724d017bad8fcdbff1c9e068db1d9f54db31a3ecac89',
  },
  ...reportVideos,
};

export function blank(video, author) {
  return { schema: SCHEMA, video, author, goal: video.goal || '', events: [] };
}

// The reference is an editable teaching example, with clip-local time. Source ids
// point back to HoloAssist. Stages and prompt design are explicitly derived here.
export function example(id) {
  const doc = blank(samples[id], sampleAuthor);
  if (Object.hasOwn(reportVideos, id)) return reportExample(doc);
  const add = (kind, id, start, end, label, evidence, parent = '', sourceIds = [], more = {}) =>
    doc.events.push({
      id,
      kind,
      start,
      end,
      label,
      evidence,
      parent,
      sourceIds,
      source: sourceIds.length ? 'HoloAssist · 试标' : '阶段试标',
      reviewed: false,
      ...more,
    });
  if (id === 'gpu') {
    add('coarse', 'c1', 1.1, 12.9, '检查显卡固定结构', '机箱转向后，依次触碰显卡与机箱卡扣。', '', [34]);
    add(
      'qa',
      'q1',
      2.19,
      3.9,
      '现在要把它拉出来吗？',
      '佩戴者原话 “and do I pull it out?”',
      'f1',
      [35],
      { correction: '先确认固定卡扣的位置，再决定能否拉出。' }
    );
    add('fine', 'f1', 5.1, 6.703, '调整机箱位置', '双手转动机箱，显卡一侧朝向操作者。', 'c1', [38]);
    add('fine', 'f2', 7.089, 8.8, '握住显卡', '右手接触并握住显卡外缘。', 'c1', [40]);
    add('fine', 'f3', 9.161, 12.9, '握住机箱卡扣', '手指捏住机箱后侧的卡扣。', 'c1', [41]);
    add('coarse', 'c2', 13.372, 28.049, '查看显卡并调整盖板', '视线回到显卡，手移向金属盖板。', '', [
      34,
    ]);
    add('fine', 'f4', 13.372, 24.862, '查看显卡位置', '手指依次指向显卡和挡板附近的固定位置。', 'c2', [
      100,
    ]);
    add(
      'error',
      'e1',
      24.999,
      26.587,
      '盖板拉动方向错误',
      '原标注 #101 为错误动作，导师 #45 要求向下拉。画面左侧可见被拨动的金属片。',
      'f5',
      [101],
      {
        category: '方向',
        correction: '把左侧的金属盖板向下拉，别往回推。',
        until: 28.049,
        cue: { type: 'point', x: 0.32, y: 0.57 },
        guideIds: [45],
        recoveryIds: [46],
      }
    );
    add('fine', 'f5', 26.649, 28.049, '合上盖板', '手移开时，金属盖板已回到机箱侧边。', 'c2', [46]);
  } else {
    add('coarse', 'c1', 0, 13.457, '打开电池仓', '机身转向后电池仓盖翻开。', '', [9]);
    add('fine', 'f1', 0, 8.771, '转动相机', '电池盖转到手指可操作的一侧。', 'c1', [10]);
    add('fine', 'f2', 4.249, 12.349, '拉开电池盖', '仓盖翻起，露出电池。', 'c1', [11, 12]);
    add('fine', 'f3', 11.843, 13.457, '调整机身朝向', '仓口朝向操作者。', 'c1', [123]);
    add('coarse', 'c2', 13.486, 19.627, '取出并放下电池', '仓内电池被拿到桌面。', '', [9]);
    add('fine', 'f4', 13.486, 16.069, '抽出电池', '电池脱离机身。', 'c2', [124, 14]);
    add('fine', 'f5', 16.078, 19.627, '转动并放下电池', '手持电池转向后放到桌面。', 'c2', [126, 125]);
    add('coarse', 'c3', 19.743, 30, '装入电池并关盖', '电池进入仓内，关盖动作在片尾被截断。', '', [9]);
    add('fine', 'f6', 19.743, 20.92, '拿起电池', '电池离开桌面，无法仅凭此动作确认是否换新。', 'c3', [
      16,
    ]);
    add(
      'fine',
      'f7',
      20.931,
      26.039,
      '调整并装入电池',
      '中途查看朝向，随后继续推入电池。',
      'c3',
      [127, 128, 129]
    );
    add('fine', 'f8', 29.808, 30, '开始关闭电池盖', '片段在动作中结束，闭合结果未观测。', 'c3', [17]);
  }
  return doc;
}

export function trial(id, receipt) {
  const { events, ...run } = receipt;
  if (run.mediaSHA256 !== samples[id].sha256) throw Error('样片与试标回执不匹配');
  return { ...blank(samples[id], trialAuthor), goal: run.goal, run, events };
}

export function validCue(c) {
  if (!c || !between(c.x, 0, 1) || !between(c.y, 0, 1)) return false;
  if (c.color != null && !/^#[0-9a-f]{6}$/i.test(c.color)) return false;
  if (c.width != null && !between(c.width, 1, 20)) return false;
  if (c.radius != null && !between(c.radius, 0.001, 0.1)) return false;
  if (c.type === 'box') return between(c.x2, 0, 1) && between(c.y2, 0, 1) && c.x2 > c.x && c.y2 > c.y;
  return (
    c.type === 'point' ||
    (c.type === 'arrow' &&
      between(c.x2, 0, 1) &&
      between(c.y2, 0, 1) &&
      Math.hypot(c.x2 - c.x, c.y2 - c.y) > 0.001)
  );
}

// Import only typed fields. In particular, do not interpret links, file paths or HTML.
export function readDoc(doc, video) {
  if (
    !doc ||
    doc.schema !== SCHEMA ||
    !video ||
    doc.video?.sha256 !== video.sha256 ||
    !video.sha256 ||
    doc.video.offset !== video.offset ||
    !Number.isFinite(video.offset) ||
    !Number.isFinite(video.duration) ||
    !Number.isFinite(doc.video.duration) ||
    Math.abs(doc.video.duration - video.duration) > 0.02
  )
    throw Error('需要同一段视频的 OVO 标注文件');
  if (
    typeof doc.author !== 'string' ||
    !doc.author.trim() ||
    typeof doc.goal !== 'string' ||
    !Array.isArray(doc.events) ||
    doc.events.length > 5000
  )
    throw Error('标注文件格式错误');
  const ids = new Set();
  for (const e of doc.events) {
    if (
      !e ||
      typeof e.id !== 'string' ||
      !/^[\p{L}\p{N}_-]{1,60}$/u.test(e.id) ||
      ids.has(e.id) ||
      !Object.hasOwn(kinds, e.kind) ||
      typeof e.label !== 'string' ||
      typeof e.evidence !== 'string' ||
      typeof e.reviewed !== 'boolean' ||
      typeof e.parent !== 'string' ||
      !between(e.start, 0, video.duration) ||
      !between(e.end, 0, video.duration) ||
      e.end <= e.start ||
      (e.cue != null && !validCue(e.cue)) ||
      (e.kind === 'error' && !between(e.until, e.end, video.duration)) ||
      (e.sourceIds != null && (!Array.isArray(e.sourceIds) || !e.sourceIds.every(Number.isInteger))) ||
      ['correction', 'category', 'source', 'textOnlyReason', 'cueRating'].some(
        (k) => e[k] != null && typeof e[k] !== 'string'
      )
    ) {
      throw Error('事件格式、时间、坐标或编号有误');
    }
    ids.add(e.id);
  }
  if (
    doc.sourceRecord &&
    (!Array.isArray(doc.sourceRecord.events) ||
      doc.sourceRecord.events.some(
        (e) => !e?.attributes || !Number.isFinite(e.start) || !Number.isFinite(e.end)
      ))
  )
    throw Error('原始事件格式错误');
  if (
    (doc.windows || []).some(
      (w) =>
        (w.cue && !validCue(w.cue)) ||
        (w.cueTrack != null &&
          (!Array.isArray(w.cueTrack) ||
            w.cueTrack.length > 5000 ||
            w.cueTrack.some(
              (key, i, track) =>
                !key ||
                !between(key.time, w.start, w.end) ||
                key.time === w.end ||
                (i > 0 && key.time <= track[i - 1]?.time) ||
                (key.cue !== null && !validCue(key.cue))
            )))
    )
  )
    throw Error('窗口图示或视觉关键帧无效');
  const errors = flowProblems(doc);
  if (errors.length) throw Error('请检查行为树数据，' + errors[0].msg);
  // This projection is regenerated from the editable conditions at each export.
  const { dependencyGraph: _graph, ...source } = doc;
  return { ...source, video };
}

export const missingCriterion = (e) =>
  (e.kind === 'coarse' || e.kind === 'fine') && !e.criterion?.trim?.();

export function issues(doc) {
  const notes = [];
  const flag = (e, msg) => notes.push({ id: e?.id, msg });
  if (!doc.goal.trim()) flag(null, '写明操作目标');
  if (!doc.events.length) flag(null, '尚无标注');
  const byId = new Map(doc.events.map((e) => [e.id, e]));
  for (const e of doc.events) {
    const parent = byId.get(e.parent);
    if (!e.label.trim() || !e.evidence.trim()) flag(e, '补充名称和可观察证据');
    if (missingCriterion(e)) flag(e, '请先写完成标准');
    if (
      !(
        between(e.start, 0, doc.video.duration) &&
        between(e.end, 0, doc.video.duration) &&
        e.start < e.end
      )
    )
      flag(e, '时间越界');
    if (e.kind === 'fine') {
      if (parent?.kind !== 'coarse') flag(e, '选择所属阶段');
      else if (e.start < parent.start || e.end > parent.end) flag(e, '动作超出所属阶段');
    }
    if (e.kind === 'error') {
      if (parent?.kind !== 'fine') flag(e, '关联要纠正的细动作');
      if (!categories.includes(e.category) || !e.correction?.trim()) flag(e, '补错误类别与纠正语');
      if (!between(e.until, e.end, doc.video.duration)) flag(e, '核对提示结束时间');
      if (e.cue && !validCue(e.cue)) flag(e, '核对视觉提示坐标');
      if (e.cueRating === 'misleading') flag(e, '修正指错或有遮挡的图示');
      if (!e.cue && !e.textOnlyReason?.trim?.()) flag(e, '补点或箭头，或说明为何只用文字');
    }
    if (e.kind === 'qa') {
      if (e.parent && (parent?.kind !== 'fine' || parent.end < e.end))
        flag(e, '请核对问答后接续的细动作');
      if (!e.correction?.trim()) flag(e, '补充问题的预期回答');
    }
    if (e.kind === 'issue' && !e.reviewed) flag(e, '疑问待解决');
  }
  return notes.concat(flowProblems(doc));
}

export function iou(a, b) {
  return (
    Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start)) /
    (Math.max(a.end, b.end) - Math.min(a.start, b.start))
  );
}

// Maximum cardinality one-to-one assignment. Visit the most overlapping edge first.
function match(ref, pred, allow) {
  const edges = ref.map((a) =>
    pred
      .map((b, j) => [j, iou(a, b)])
      .filter(([j, v]) => v >= 0.5 && allow(a, pred[j]))
      .sort((a, b) => b[1] - a[1])
      .map(([j]) => j)
  );
  const paired = new Map();
  function assign(i, visited) {
    for (const j of edges[i]) {
      if (visited.has(j)) continue;
      visited.add(j);
      if (!paired.has(j) || assign(paired.get(j), visited)) {
        paired.set(j, i);
        return true;
      }
    }
    return false;
  }
  ref.forEach((_, i) => assign(i, new Set()));
  const pairs = Array.from(paired, ([j, i]) => [ref[i], pred[j]]);
  const n = pairs.length,
    r = ref.length,
    p = pred.length;
  return {
    ref: r,
    pred: p,
    hits: n,
    precision: p ? n / p : null,
    recall: r ? n / r : null,
    f1: r + p ? (2 * n) / (r + p) : null,
    exactName: n ? pairs.filter(([a, b]) => a.label.trim() === b.label.trim()).length / n : null,
    meanIoU: n ? pairs.reduce((s, [a, b]) => s + iou(a, b), 0) / n : null,
    missed: ref.filter((a) => !pairs.some(([x]) => a === x)).map((e) => e.id),
    extra: pred.filter((b) => !pairs.some(([, y]) => b === y)).map((e) => e.id),
    pairs: pairs.map(([a, b]) => ({ ref: a.id, pred: b.id, iou: round(iou(a, b)) })),
  };
}

function cueMatch(a, b) {
  if (a.category !== b.category || Math.abs(a.end - b.end) > 0.5 || a.cue.type !== b.cue.type)
    return false;
  const x = a.cue,
    y = b.cue;
  if (x.type === 'box') {
    const intersection =
      Math.max(0, Math.min(x.x2, y.x2) - Math.max(x.x, y.x)) *
      Math.max(0, Math.min(x.y2, y.y2) - Math.max(x.y, y.y));
    const size = (c) => (c.x2 - c.x) * (c.y2 - c.y);
    return intersection / (size(x) + size(y) - intersection) >= 0.5;
  }
  if (x.type === 'point') return Math.hypot(x.x - y.x, x.y - y.y) <= 0.08;
  if (x.role === 'locate') return Math.hypot(x.x2 - y.x2, x.y2 - y.y2) <= 0.08;
  const direction = (c) => Math.atan2(c.y2 - c.y, c.x2 - c.x);
  return (
    Math.hypot(x.x2 - y.x2, x.y2 - y.y2) <= 0.08 &&
    Math.cos(direction(x) - direction(y)) >= Math.cos(Math.PI / 6)
  );
}

export function ratings(doc) {
  const counts = { helpful: 0, neutral: 0, misleading: 0, uncertain: 0, pending: 0 };
  for (const e of doc.events)
    if (e.kind === 'error' && e.cue) {
      counts[Object.hasOwn(counts, e.cueRating) ? e.cueRating : 'pending']++;
    }
  return counts;
}

export function comparisonSpan(doc) {
  const info = doc.run,
    duration = doc.video.duration;
  return info &&
    between(info.start, 0, duration) &&
    between(info.end, 0, duration) &&
    info.start < info.end &&
    (info.start > 0 || info.end < duration)
    ? [info.start, info.end]
    : null;
}

export function score(reference, candidate, span = null) {
  readDoc(reference, reference.video);
  readDoc(candidate, reference.video);
  const [start, end] = span || [0, reference.video.duration];
  if (
    !between(start, 0, reference.video.duration) ||
    !between(end, 0, reference.video.duration) ||
    start >= end
  )
    throw Error('评测范围越界');
  const scoped = (doc) =>
    doc.events
      .filter((e) => e.start < end && e.end > start)
      .map((e) => ({
        ...e,
        start: Math.max(e.start, start),
        end: Math.min(e.end, end),
        cue: e.end > end ? null : e.cue,
      }));
  const refs = scoped(reference),
    predictions = scoped(candidate);
  const result = {};
  for (const kind of ['coarse', 'fine', 'error', 'cue', 'qa']) {
    const select = (rows) =>
      rows.filter((e) => (kind === 'cue' ? e.kind === 'error' && validCue(e.cue) : e.kind === kind));
    const agree = (a, b) =>
      kind !== 'error' || (categories.includes(a.category) && a.category === b.category);
    result[kind] = match(select(refs), select(predictions), kind === 'cue' ? cueMatch : agree);
  }
  return result;
}
