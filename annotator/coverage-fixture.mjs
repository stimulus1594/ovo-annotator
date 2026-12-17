import { historyFor, stepsOf } from './static/behavior.mjs';

// Simulates a saved per-item review with both whole-case checkboxes still off.
export function reviewedCase() {
  const S = { id: 'S01', kind: 'coarse', label: '核对水箱', start: 0, end: 10,
    criterion: '水箱立稳', evidence: '画面可见', parent: '', reviewed: true };
  const F = { ...S, kind: 'fine', id: 'F01', label: '放稳水箱', parent: S.id, start: 1, end: 3,
    evidenceIds: ['V1'], result: 'done', changes: [
      { time: 4, state: 'invalid', reason: '水箱移位', evidenceIds: ['V2'] },
      { time: 7, state: 'done', reason: '重新放稳', evidenceIds: ['V3'] },
    ] };
  const G = { ...F, id: 'F02', label: '盖上盖子', start: 8, end: 10, evidenceIds: ['V4'],
    gates: [['F01']], rationale: ['放稳再合盖'], changes: [] };
  const events = [2, 4, 7, 9].map((t,i) => ({
    event_id: 'V' + (i + 1), observation: '可见操作结果', start_s: t, end_s: t + 0.5,
    frame_pts_s: t, step_ids: [i === 3 ? 'F02' : 'F01'],
  }));
  const d = {
    author: 'test', video: { astra: true, duration: 10, width: 640, height: 360, tracks: {} },
    goal: '加水', events: [S, F, G],
    astra: { initial: '核对水箱', knownAt: 0, noAssistant: true, noUser: true, outcome: '成功',
      syncNote: '核对', comparison: '核对', voiceReview: true, review: false, guideReview: false,
      details: { events }, reviews: {} },
    outside: [{ id: 'D01', time: 4, target: 'F01', kind: 'retry', reason: '水箱移位',
      astraDeviation: { plan_change: '重试', completed_at_s: 3, invalidated_at_s: 4,
        recovered_at_s: 7, event_ids: ['V2'], recovery_evidence: ['V3'] } }],
    windows: [
      { id: 'W1', start: 0, end: 4, action: 'wait', reason: '先看操作' },
      { id: 'W2', start: 4, end: 7, action: 'guide', reason: '水箱移位', correction: '放稳水箱',
        startEvidence: ['V2'], endEvidence: ['V3'], stopWhen: '水箱稳定',
        modes: ['text'], preferred: '文字', targets: ['F01'] },
      { id: 'W3', start: 7, end: 10, action: 'stop', reason: '恢复' },
    ],
  };
  for (const [tab, list] of Object.entries({
    plan: d.events, rules: stepsOf(d), evidence: events, deviation: d.outside, guidance: d.windows,
    states: stepsOf(d).flatMap((e) => historyFor(e).map((c) => ({ id: e.id + '@' + c.time }))),
  })) for (const row of list) d.astra.reviews[tab + ':' + (row.event_id || row.id)] = { status: '通过' };
  return d;
}
