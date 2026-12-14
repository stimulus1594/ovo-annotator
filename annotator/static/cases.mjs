import { records } from './records.mjs';
export const reportVideos = {
  printer: {
    id: 'printer',
    title: '打印机装纸',
    source: records.printer.source.video_name,
    offset: 0,
    duration: 32.332,
    goal: '给小型打印机装纸。',
    sha256: 'f1870ac9356cc8d23cc7c57ef8410f733299971af2b70c022ba37470f64017e6',
  },
  coffee: {
    id: 'coffee',
    title: '咖啡机操作',
    source: records.coffee.source.video_name,
    offset: 0,
    duration: 65.439,
    goal: '用咖啡机加水、装入胶囊并启动萃取。',
    sha256: 'ffeb5bc576303d40ba333c0417f90148a50a57fa8af26acea90467d06e5a4d26',
  },
};
const labels = {
  printer: {
    S_PREP: ['准备纸托', '后侧纸托抬起并保持稳定'],
    S_LOAD: ['装入并对齐纸张', '纸张就位且边缘对齐'],
    S_GUIDE: ['调整导纸板', '蓝色导纸板贴住纸边'],
    F6: ['稳住机身', '手抓稳打印机机身'],
    F9: ['抬起并固定纸托', '纸托立起且保持稳定'],
    F12: ['抓住纸堆', '手握住纸堆'],
    F13: ['拿起纸堆', '纸张离开桌面'],
    F14: ['插入纸堆', '纸张进入纸托'],
    F15: ['对齐纸边', '纸张边缘对齐'],
    F18: ['调整导纸板', '蓝色导纸板贴住纸边'],
    D7: ['误开纸托', '对象', '请抬起并固定后侧纸托，不要拉开纸盘。'],
    D10: ['纸托掉落', '状态', '纸托掉下来了，请先重新抬起并固定，再装纸。'],
  },
  coffee: {
    S_WATER: ['加水', '水倒入水箱且杯子已放下'],
    S_CAPSULE: ['装入胶囊', '胶囊已放入且拉杆闭合'],
    S_BREW: ['启动萃取', '杯子就位并按下冲煮键'],
    F10: ['抓住水箱盖', '手握住水箱盖'],
    F12: ['打开水箱盖', '水箱开口露出'],
    F13: ['拿好水杯', '手握住水杯'],
    F15: ['倒水', '水进入水箱'],
    F17: ['放下杯子', '水杯放回台面'],
    F23: ['抓住拉杆', '手握住拉杆'],
    F25: ['抓取胶囊', '抓住一颗胶囊'],
    F26: ['拿起胶囊', '胶囊在手'],
    F28: ['抬起拉杆', '仓口打开'],
    F29: ['放入胶囊', '胶囊进入仓内'],
    F33: ['合上拉杆', '拉杆回到闭合位置'],
    F40: ['抓住接水盘', '手握住接水盘'],
    F43: ['扶住接水盘', '接水盘受到支撑'],
    F47: ['重新抬起接水盘', '接水盘重新就位'],
    F50: ['放置杯子', '杯子在出液口下方'],
    F51: ['按下冲煮键', '按键按下，只确认启动'],
    D24: ['提前抬杆', '顺序', '放入胶囊前，请抬起拉杆，打开胶囊仓。'],
    D46: ['接水盘掉落', '状态', '请捡起接水盘，放在出液口下方，再放杯子。'],
  },
};
export function reportExample(doc) {
  const name = doc.video.id,
    data = records[name],
    g = data.hierarchy,
    printer = name === 'printer',
    L = labels[name];
  doc.sourceRecord = structuredClone(data.source);
  const item = (e, kind, parent, evidence, sourceIds, extra = {}) =>
    doc.events.push({
      kind,
      id: e.id,
      parent,
      start: e.start,
      end: e.end,
      label: L[e.id][0],
      evidence,
      sourceIds,
      source: 'HoloAssist 试标',
      reviewed: false,
      ...extra,
    });
  for (const s of g.subtasks) {
    item(s, 'coarse', '', L[s.id][1], s.source_event_ids, {
      criterion: L[s.id][1],
      ...(s.id === 'S_GUIDE' ? { from: 31.8, needsDialogue: true } : {}),
    });
  }
  for (const e of g.steps) {
    const criterion = L[e.id][1],
      gate = g.step_conditions.find((x) => x.step_id === e.id);
    const late = e.id === 'F18';
    item(
      e,
      'fine',
      e.parent_subtask_id,
      late ? '#18 只证明抓住纸张，导纸板是否贴边待核验。' : criterion,
      e.source_event_ids,
      {
        criterion,
        ...(late ? { from: 31.8, needsDialogue: true } : {}),
        gates: gate?.required_step_ids.map((id) => [id]) || [],
        parts: e.evidence_events.map((a) => ({
          start: a.start,
          end: a.end,
          sourceId: a.source_event_id,
          result: late ? 'pending' : 'done',
          reason: '#' + a.source_event_id + ' ' + (late ? '导纸板结果待核实' : criterion),
        })),
        changes:
          printer && e.id === 'F9'
            ? [{ state: 'invalid', time: 12.701, reason: '#10 纸托掉落，原来的固定结果失效。' }]
            : [],
      }
    );
  }
  for (const e of g.deviations) {
    const p = g.assistant_prompts.find((z) => z.trigger_deviation_id === e.id),
      c = p.multimodal_cue,
      b = c.parameters;
    const cue =
      c.modality === 'point'
        ? { type: 'point', x: b.x, y: b.y, radius: b.radius, color: b.color }
        : {
            type: 'arrow',
            x: b.x1,
            y: b.y1,
            x2: b.x2,
            y2: b.y2,
            role: 'locate',
            width: b.stroke_width,
            color: b.color,
          };
    const caution = e.id === 'D24';
    item(
      e,
      'error',
      e.target_step_id,
      caution
        ? '只有听完 #21 才有顺序约束。P24 的原候选可能过早，建议先拿起胶囊再抬杆。'
        : e.attributes['Incorrect Action Explanation'],
      [e.source_event_id],
      {
        category: L[e.id][1],
        correction: L[e.id][2],
        cue,
        until: c.display_until,
        promptId: p.id,
        recoveryIds: p.recovery_event_ids,
        ...(caution
          ? { needsDialogue: true, from: 28.433, targets: ['F25', 'F26', 'F28'], skipWindow: true }
          : {}),
      }
    );
  }
  doc.windows = printer
    ? [
        {
          id: 'wait1',
          start: 14.777,
          end: 17.7,
          action: 'wait',
          reason: '纸托已恢复，继续准备纸张，不重复纠错。',
        },
      ]
    : [
        {
          id: 'take',
          start: 28.617,
          end: 32.933,
          action: 'guide',
          from: 28.433,
          needsDialogue: true,
          targets: ['F25', 'F26'],
          modes: ['voice', 'text', 'box'],
          area: [0.22, 0.36, 0.57, 0.82],
          reason: '扩展示例。先取胶囊，再抬杆。P24 原候选单独留审。',
        },
        { id: 'wait2', start: 32.933, end: 34.4, action: 'wait', reason: '胶囊在手，正常抬杆时等待。' },
      ];
  doc.outside = doc.events
    .filter((e) => e.kind === 'error')
    .map((e) => ({
      id: 'O' + e.id,
      time: e.end,
      kind: 'deviation',
      target: e.parent,
      reason: e.label,
      needsDialogue: !!e.needsDialogue,
      from: e.from || 0,
    }));
  if (printer)
    doc.outside.push({
      id: 'retry',
      time: 12.94,
      kind: 'retry',
      target: 'F9',
      reason: '同一纸托再次抬起，沿用原步骤。',
    });
  doc.events.sort((a, b) => a.start - b.start || b.end - a.end);
  return doc;
}
