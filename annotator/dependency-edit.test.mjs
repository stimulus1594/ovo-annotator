import test from 'node:test';
import assert from 'node:assert/strict';
import { byId, dependencyGraph, flowProblems } from './static/behavior.mjs';
import { ruleAt, ruleKey } from './static/requirements.mjs';
import { proposeRule, reviewedDependency, reviewCounts, planRemoval, moveStep, changeConnection, reconnect, createJunction } from './static/dependency-edit.mjs';
import { example, readDoc } from './static/core.mjs';
import { invalidateReview } from './static/progress.mjs';

const edit = (doc, node, command, time = 0) => reviewedDependency(doc, 'F29', time, {
  rule: proposeRule(doc, time, node, command), status: '已修改',
});

test('edit AND/OR, add to an OR, remove a single wire and remove the last condition', () => {
  const original = example('coffee');
  const alt = edit(original, 'logic:F29:AND', { toggle: true });
  assert.deepEqual(byId(alt, 'F29').gates, [['F28', 'F26']]);
  assert.deepEqual(byId(original, 'F29').gates, [['F28'], ['F26']]);
  const three = edit(alt, 'logic:F29:OR:1', { add: 'F10' });
  assert.deepEqual(byId(three, 'F29').gates, [['F28', 'F26', 'F10']]);
  const two = edit(three, 'logic:F29:OR:1', { from: 'F26' });
  const one = edit(two, 'logic:F29:OR:1', { from: 'F10' });
  assert.deepEqual(byId(one, 'F29').gates, [['F28']]);
  const none = edit(one, 'F29', { from: 'F28' });
  assert.deepEqual(byId(none, 'F29').gates, []);
  const restored = edit(none, 'F29', { add: 'F26' });
  assert.deepEqual(byId(restored, 'F29').gates, [['F26']]);
  assert.equal(restored.astra.reviews['rules:F29'].status, '已修改');
  assert.deepEqual(restored.astra.reviews['rules:F29'].original, byId(original, 'F29'));
  assert.deepEqual(flowProblems(readDoc(restored, restored.video)), []);
});

test('self references, invalid joins, duplicates and cycles are rejected before committing', () => {
  const doc = example('coffee');
  const before = structuredClone(doc);
  for (const [id, pattern] of [['F29', /自身/], ['F33', /循环/], ['F28', /重复/], ['absent', /缺失/]])
    assert.throws(() => proposeRule(doc, 20, 'F29', { add: id }), pattern);
  assert.throws(() => proposeRule(doc, 20, 'F29', { from: 'F12' }), /选择/);
  assert.deepEqual(doc, before);
});

test('nested rule change targets the visible version and keeps sibling groups, reasons and history', () => {
  const doc = example('coffee');
  const nested = { any: ['F26', { all: ['F28', { any: ['F13', 'F12'] }] }] };
  byId(doc, 'F29').versions = [
    { time_s: 29, requires: nested, reason: '第一次调整' },
    { time_s: 50, requires: { all: ['F10'] }, reason: '第二次调整' },
  ];
  const next = edit(doc, 'logic:F29:OR:2.2', { toggle: true }, 32);
  const step = byId(next, 'F29');
  assert.deepEqual(ruleAt(step, 28), ruleAt(byId(doc, 'F29'), 28));
  assert.deepEqual(ruleAt(step, 32), { any: ['F26', { all: ['F28', { all: ['F13', 'F12'] }] }] });
  assert.deepEqual(ruleAt(step, 50), { all: ['F10'] });
  assert.equal(step.versions[0].reason, '第一次调整');
  assert.deepEqual(ruleAt(byId(doc, 'F29'), 32), nested);
  assert.equal(next.astra.history.at(-1).key, ruleKey(step, 32));
  assert.notEqual(ruleKey(step, 32), ruleKey(step, 50));
  assert.ok(dependencyGraph(next, 32).nodes.some((n) => n.id === 'logic:F29:AND:2.2'));
  assert.throws(() => reviewedDependency(next, 'F29', 32, { reason: '', status: '通过' }), /依据/);
});

test('approval alone leaves action review and case checks alone, edits invalidate them', () => {
  const doc = example('coffee');
  doc.video = { ...doc.video, astra: true };
  doc.astra = { review: true, guideReview: true, reviews: { 'plan:F29': { status: '通过' } } };
  const ok = reviewedDependency(doc, 'F29', 0, { status: '通过', note: '已对照' });
  invalidateReview(doc, ok);
  assert.deepEqual(ok.events, doc.events);
  assert.equal(ok.astra.review, true);
  assert.equal(reviewCounts(ok, 0).passed, 1);
  const next = edit(ok, 'logic:F29:AND', { toggle: true });
  invalidateReview(ok, next);
  assert.equal(next.astra.review, false);
  assert.equal(next.astra.guideReview, false);
  assert.equal(next.astra.reviews['plan:F29'].status, '待审');
  assert.equal(next.astra.reviews['rules:F29'].note, '已对照');
  assert.equal(reviewCounts(next, 0).passed, 0);
});

test('dependency review advances in list order, skips approvals and stops when complete', () => {
  const doc = {
    events: ['a', 'b', 'c'].map((id) => ({ kind: 'fine', id, start: 4 })),
    astra: { reviews: { 'rules:b': { status: '通过' } } },
  };
  assert.equal(reviewCounts(doc, 'rules:a').next.id, 'c');
  assert.equal(reviewCounts(doc, 'rules:c').next.id, 'a');
  doc.astra.reviews['rules:a'] = { status: '通过' };
  doc.astra.reviews['rules:c'] = { status: '通过' };
  assert.equal(reviewCounts(doc, 'rules:c').next, undefined);
});

test('each timed version has its own review and playback position', () => {
  const doc = example('coffee');
  byId(doc, 'F29').versions = [{ time_s: 29 }, { time_s: 40 }];
  const current = (key) => reviewCounts(doc, 'rules:' + key).next;
  assert.equal(current('F28').time, 0);
  assert.equal(current('F29').time, 29);
  assert.equal(current('F29@29').time, 40);
  assert.equal(current('F29@40').id, 'F33');
});

test('create a logical node from existing inputs and remove its output without losing steps', () => {
  const doc = example('coffee');
  const change = changeConnection(doc, 35, 'F29', { operator: 'OR', inputs: ['F28', 'F26'] });
  assert.equal(change.id, 'F29');
  assert.deepEqual(byId(change.next, 'F29').gates, [['F28', 'F26']]);
  const gate = dependencyGraph(change.next, 35).nodes.find((n) => n.target === 'F29');
  const drop = changeConnection(change.next, 35, 'F29', { from: gate.id });
  assert.deepEqual(byId(drop.next, 'F29').gates, []);
  assert.equal(drop.next.events.length, doc.events.length);
  assert.deepEqual(byId(drop.next, 'F28'), byId(doc, 'F28'));
  assert.throws(() => changeConnection(doc, 35, 'F29', { operator: 'AND', inputs: ['F28'] }), /至少两个/);
  assert.throws(() => changeConnection(doc, 35, 'F29', { add: 'F33' }), /循环/);
  assert.throws(() => changeConnection(doc, 35, 'F29', { add: 'F26' }), /重复/);
});

test('deleting a step cleans every version and live review, retaining source and proof records', () => {
  const doc = example('coffee');
  const a = byId(doc, 'F29');
  a.versions = [
    { time_s: 28, reason: '新证据', requires: { any: ['F28', { all: ['F26', 'F10'] }] } },
    { time_s: 50, reason: '更新', requires: { all: ['F28'] } },
  ];
  doc.windows = [];
  doc.outside = [];
  doc.events = doc.events.filter((e) => e.kind !== 'error');
  doc.astra = {
    reviews: { 'rules:F28': { status: '需修订' }, 'rules:F29@28': { status: '通过' },
      'states:F28@0': { status: '通过' }, 'plan:F28': { status: '通过' },
      'rules:F29': { status: '通过' }, 'rules:F29@50': { status: '通过' } },
    details: { events: [{ event_id: 'V1', step_ids: ['F28', 'F26'], observation: '证据保留' }] },
    history: [{ key: 'rules:F28', status: '需修订' }],
  };
  const before = structuredClone(doc);
  const { next, impact } = planRemoval(doc, 'F28');
  assert.match(impact, /3 处依赖/);
  assert.equal(byId(next, 'F28'), undefined);
  assert.deepEqual(ruleAt(byId(next, 'F29'), 0), { all: ['F26'] });
  assert.deepEqual(ruleAt(byId(next, 'F29'), 30), { all: ['F26', 'F10'] });
  assert.deepEqual(ruleAt(byId(next, 'F29'), 51), { all: [] });
  assert.equal(next.astra.reviews['rules:F29@28'].status, '待审');
  assert.equal(next.astra.reviews['rules:F29'].status, '待审');
  assert.ok(!Object.keys(next.astra.reviews).some((k) => k.includes('F28')));
  assert.deepEqual(next.astra.details.events[0].step_ids, ['F26']);
  assert.equal(next.astra.details.events[0].observation, '证据保留');
  assert.deepEqual(next.astra.history, before.astra.history);
  assert.deepEqual(next.sourceRecord, before.sourceRecord);
  assert.deepEqual(doc, before);
  assert.deepEqual(flowProblems(readDoc(next, next.video)), []);
});

test('moving a step preserves timing, and protected annotations cannot be cascade-deleted', () => {
  const d = example('gpu');
  const step = byId(d, 'f4');
  assert.throws(() => moveStep(d, 'f4', 'c1'), /时间/);
  byId(d, 'c1').end = step.end;
  const next = moveStep(d, 'f4', 'c1');
  assert.deepEqual(byId(next, 'f4'), { ...step, parent: 'c1', reviewed: false });
  assert.throws(() => planRemoval(next, 'c1'), /子步骤/);
  assert.throws(() => planRemoval(next, 'f5'), /报错/);
  d.windows = [{ visualOnly: true, targets: ['f4'] }];
  assert.throws(() => planRemoval(d, 'f4'), /视觉/);
  d.windows = [{ action: 'guide', targets: ['f4'] }];
  assert.throws(() => planRemoval(d, 'f4'), /指导/);
});

test('dragging an input endpoint preserves the nested expression and other time versions', () => {
  const d = example('coffee'), step = byId(d, 'F29');
  const prior = { all: ['F26', { any: ['F28','F13'] }] };
  step.versions = [{time_s: 30, requires: prior, reason: '确认条件'}];
  const before = structuredClone(d);
  const edge = { from: 'F13', to: 'logic:F29:OR:2' };
  const { next } = reconnect(d, 34, edge, 'from', 'F12');
  assert.deepEqual(ruleAt(byId(next,'F29'), 34), { all: ['F26', { any: ['F28','F12'] }] });
  assert.deepEqual(ruleAt(byId(next,'F29'), 25), ruleAt(step, 25));
  assert.equal(byId(next,'F29').versions[0].reason, '确认条件');
  assert.throws(() => reconnect(d, 34, edge, 'from', 'F26'), /重复/);
  assert.throws(() => reconnect(d, 34, edge, 'from', 'F33'), /循环/);
  assert.throws(() => reconnect(d, 15, edge, 'from', 'F12'), /变化/);
  assert.deepEqual(d, before);
});

test('changing a destination is atomic and never silently drops a condition group', () => {
  const d = example('coffee'), before = structuredClone(d);
  const edge = { from:'F26', to:'logic:F29:AND' };
  const { next } = reconnect(d, 35, edge, 'to', 'F33');
  assert.deepEqual(byId(next,'F29').gates, [['F28']]);
  assert.deepEqual(byId(next,'F33').gates, [['F29'],['F26']]);
  assert.deepEqual(flowProblems(next), []);
  assert.throws(() => reconnect(d, 35, edge, 'to', 'F25'), /循环/);
  assert.throws(() => reconnect(d, 35, {from:edge.to,to:'F29'}, 'to', 'F33'), /输入连线/);
  assert.deepEqual(d, before);
});

test('direct AND/OR drops preserve the original branch, guards and time versions', () => {
  const d = example('coffee'), before = structuredClone(d);
  const join = (doc, target, source, operator, time = 35) =>
    changeConnection(doc, time, target, { add:source, operator }).next;
  assert.deepEqual(byId(join(d,'F33','F13','OR'),'F33').gates,[['F29','F13']]);
  const choice = join(d,'F29','F13','OR');
  assert.deepEqual(ruleAt(byId(choice,'F29'),35),{any:[{all:['F28','F26']},'F13']});
  const both = join(choice,'F29','F12','AND');
  assert.deepEqual(ruleAt(byId(both,'F29'),35),{all:[{any:[{all:['F28','F26']},'F13']},'F12']});
  assert.deepEqual(flowProblems(both),[]);
  assert.throws(() => join(d,'F29','F26','OR'), /重复/);
  assert.throws(() => join(d,'F29','F33','OR'), /循环/);
  assert.deepEqual(d,before);
  byId(d,'F29').versions = [{time_s:34, requires:{all:['F28']}, reason:'修订'}];
  const timed = join(d,'F29','F12','OR');
  assert.deepEqual(ruleAt(byId(timed,'F29'),25),ruleAt(byId(d,'F29'),25));
  assert.deepEqual(ruleAt(byId(timed,'F29'),35),{any:['F28','F12']});
});

test('two selected inputs form a durable standalone OR without rewriting either step', () => {
  const d = example('gpu');
  const { id, next } = createJunction(d,'OR',['f1','f2']);
  assert.deepEqual(next.events, d.events);
  const saved = readDoc(JSON.parse(JSON.stringify(next)), d.video);
  const graph = dependencyGraph(saved);
  assert.deepEqual(graph.edges, [{from:'f1',to:id},{from:'f2',to:id}]);
  assert.equal(graph.nodes.filter(n => n.kind === 'logic').length, 1);
  assert.equal(graph.nodes.find(n => n.id === id).operator, 'OR');
  assert.throws(() => createJunction(saved,'OR',['f2','f1']), /相同/);
  assert.throws(() => changeConnection(saved,10,'f1',{add:id}), /自身/);
  assert.throws(() => createJunction(saved,'AND',['f1','f1']), /不同/);
  assert.throws(() => readDoc({...saved, junctions:[{id, operator:'OR', inputs:['c1','f2']}]},d.video),/条件节点/);
  const {next:linked} = changeConnection(saved,10,'f3',{add:id});
  assert.deepEqual(byId(linked,'f3').gates,[['f1','f2']]);
  assert.equal(linked.junctions.length, 0);
  assert.equal(dependencyGraph(linked).nodes.filter(n => n.kind === 'logic').length, 1);
  assert.equal(dependencyGraph(linked).edges.length, 3);
  assert.equal(dependencyGraph(saved).edges.length, 2);
});

test('standalone input editing, rewiring and removal cannot leave stale references', () => {
  const d = example('gpu');
  const {id,next} = createJunction(d,'AND',['f1','f2','f3']);
  const replaced = reconnect(next,1,{from:'f1',to:id},'from','f4').next;
  assert.deepEqual(replaced.junctions[0].inputs,['f4','f2','f3']);
  const added = changeConnection(replaced,1,id,{add:'f1'}).next;
  assert.deepEqual(added.junctions[0].inputs,['f4','f2','f3','f1']);
  const pair = changeConnection(next,1,id,{from:'f3'}).next;
  assert.deepEqual(pair.junctions[0].inputs,['f1','f2']);
  assert.throws(() => planRemoval(pair,'f1'), /请先调整关联/);
  assert.deepEqual(planRemoval(pair,'f2').next.junctions,[]);
  const removed = changeConnection(pair,1,id,{delete:true}).next;
  assert.deepEqual(removed.events,d.events);
  assert.deepEqual(removed.junctions,[]);
});

test('attaching a standalone group preserves unrelated prerequisites and rejects cycles atomically', () => {
  const d = example('gpu');
  byId(d,'f3').gates=[['f4']];
  byId(d,'f2').gates=[['f1']];
  const {id,next} = createJunction(d,'OR',['f2','f5']);
  const before = structuredClone(next);
  assert.throws(() => changeConnection(next,4,'f1',{add:id}),/循环/);
  assert.deepEqual(next,before);
  const linked = changeConnection(next,4,'f3',{add:id}).next;
  assert.deepEqual(byId(linked,'f3').gates,[['f4'],['f2','f5']]);
  assert.equal(flowProblems(linked).length,0);
});

test('removing a step can retain prompt content, visual evidence and the other target', () => {
  const doc = example('gpu');
  doc.windows = [
    { id:'A', action:'guide', targets:['f4'], start:14, end:16, modes:['text','point'],
      correction:'看显卡', reason:'位置', frame:14, cue:{type:'point',x:.4,y:.5},
      cueTrack:[{time:14,cue:{type:'point',x:.4,y:.5}},{time:15,cue:null}],
      visualReviewed:true, startEvidence:['V1'], endEvidence:['V2'] },
    { id:'B', action:'guide', targets:['f4','f3'], start:16, end:18, modes:['text'], correction:'检查卡扣' },
    { id:'C', action:'wait', targets:['f4'], start:18, end:20, reason:'等动作结束' },
    { id:'D', action:'stop', targets:['f3'], start:20, end:21 },
  ];
  doc.astra = { guideReview:true, safe:true, reviews:{
    'guidance:A':{status:'通过',note:'旧备注'}, 'guidance:B':{status:'通过'},
    'guidance:C':{status:'通过'}, 'guidance:D':{status:'通过'},
  }};
  const before = structuredClone(doc);
  assert.throws(()=>planRemoval(doc,'f4'),/指导窗口/);
  const {next}=planRemoval(doc,'f4',{keepGuidance:true});
  assert.deepEqual(doc,before);
  assert.equal(byId(next,'f4'),undefined);
  assert.deepEqual(next.windows[0],{...before.windows[0],targets:[],promptDraft:true});
  assert.deepEqual(next.windows[1],{...before.windows[1],targets:['f3'],promptDraft:true});
  assert.deepEqual(next.windows[2],{...before.windows[2],targets:[]});
  assert.deepEqual(next.windows[3],before.windows[3]);
  assert.equal(next.astra.reviews['guidance:A'].note,'旧备注');
  for (const w of ['A','B','C']) assert.equal(next.astra.reviews['guidance:'+w].status,'待审');
  assert.equal(next.astra.reviews['guidance:D'].status,'通过');
  assert.equal(next.astra.guideReview,false);
  assert.equal(next.astra.safe,false);
  assert.deepEqual(flowProblems(readDoc(next,next.video)),[]);
  const moved=planRemoval(doc,'f4',{keepGuidance:true,replacement:'f3'}).next;
  assert.deepEqual(moved.windows.map(w=>w.targets),[['f3'],['f3'],['f3'],['f3']]);
  for (const replacement of ['f4','invalid','c1'])
    assert.throws(()=>planRemoval(doc,'f4',{keepGuidance:true,replacement}),/其他细步骤/);
  doc.windows.push({id:'vis',visualOnly:true,action:'guide',targets:['f4'],start:14,end:15});
  assert.throws(()=>planRemoval(doc,'f4',{keepGuidance:true}),/逐秒视觉/);
  assert.throws(()=>planRemoval(doc,'f5',{keepGuidance:true}),/报错/);
});

test('a corrected action can share a prompt target without deleting the original error', () => {
  const doc = example('coffee');
  const {next} = planRemoval(doc,'F26',{keepGuidance:true});
  assert.deepEqual(next.windows.find(w=>w.id==='take').targets,['F25']);
  assert.equal(next.windows.find(w=>w.id==='take').promptDraft,true);
  assert.deepEqual(byId(next,'D24').targets,['F25','F28']);
  assert.equal(byId(next,'D24').parent,'F28');
  assert.deepEqual(flowProblems(next),[]);
  assert.throws(()=>planRemoval(doc,'F28',{keepGuidance:true}),/报错/);
});

test('removing the last secondary target of an error keeps its guidance as a separate draft', () => {
  const doc = example('gpu');
  const error = byId(doc, 'e1');
  error.targets = ['f4'];
  const { next } = planRemoval(doc, 'f4', {keepGuidance:true});
  assert.equal(byId(next,'e1').parent, 'f5');
  assert.equal(byId(next,'e1').skipWindow, true);
  assert.equal(next.windows.length,1);
  const guide=next.windows[0];
  assert.equal(guide.start,error.end);
  assert.equal(guide.end,error.until);
  assert.equal(guide.correction,error.correction);
  assert.deepEqual(guide.targets,[]);
  assert.equal(guide.promptDraft,true);
  assert.deepEqual(guide.cue,error.cue);
  assert.deepEqual(flowProblems(readDoc(next,next.video)),[]);
});
