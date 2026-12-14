import { gaps } from './progress.mjs';
import { $, esc, click, icon, modal, bind, opts, notify, download } from './ui.mjs';
import { uid, round, issues, missingCriterion } from './core.mjs';
import {
  stateAt,
  dependencyGraph,
  logicState,
  prerequisites,
  flowProblems,
  phaseNames,
  stepsOf,
  stagesOf,
  expr,
  byId,
  historyFor,
  deviations,
  modalities,
  ranges,
  conversations,
} from './behavior.mjs';
import { evaluateOnline, simulate, job } from './online.mjs';

import { renderDiagram, focusDiagram, gateMeaning } from './diagram.mjs';
import { NodeDrafts } from './editor-state.mjs';

const tabs = {
  tree: '任务树',
  graph: '依赖图',
  change: '状态记录',
  outside: '计划外动作',
  window: '指导窗口',
  source: '原始事件',
  demo: '能力仿真',
  eval: '在线评测',
};
const checkpoints = {
  printer: [8.147, 9.704, 11.151, 12.701, 12.94, 14.777, 17.7, 21.8, 27.7, 31.8],
  coffee: [
    20.2, 27.1, 28.433, 28.617, 28.996, 31.097, 32.933, 33.162, 34.4, 35.2, 42.5, 50.623, 51.64, 55.3,
  ],
};
const pct = (n) => (n == null ? '—' : (n * 100).toFixed(1) + '%');
const fieldTime = (id, value, name) =>
  `<label>${name}<input type="number" step="0.001" id="${id}" min="0" value="${value}"></label>`;
const check = (id, name, v) =>
  `<label class="check"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}>${name}</label>`;
const setOf = (sel) => [...document.querySelectorAll(sel + ':checked')].map((x) => x.value);
const format = (o) => JSON.stringify(o, null, 2);
const jump = (t) => `<button class="jump" data-at="${Number(t)}">${round(t)} s</button>`;
const label = (d, id) => byId(d, id)?.label || id;
const inputList = (values, checked, key) =>
  values
    .map(
      ([v, l]) =>
        `<label class="check"><input type="checkbox" class="${key}" value="${esc(v)}" ${checked.includes(v) ? 'checked' : ''}>${esc(l)}</label>`
    )
    .join('');

export function reviewPanel(S, media, side, commit, openCase) {
  const drafts = new NodeDrafts();
  let captureNode = null;
  const capture = () => captureNode?.();
  function discardDrafts() {
    capture();
    if (drafts.dirty && !confirm('行为树有尚未保存的节点编辑，放弃这些修改？')) return false;
    captureNode = null;
    drafts.clear();
    return true;
  }
  function closePanel() {
    if (!discardDrafts()) return false;
    $('dialog').close();
    return true;
  }
  window.addEventListener('beforeunload', (e) => {
    if (!$('dialog').open || !$('labBody')) return;
    capture();
    if (drafts.dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  let tab,
    selected,
    t,
    logicFocus = null,
    fitGraph = false,
    scene = 0,
    frame = 0,
    report = null,
    trace = null,
    alignment = {};
  const doc = () => S.doc,
    dur = () => doc().video.duration;
  const current = () => stateAt(doc(), t, S.showHistory);
  const all = () => stepsOf(doc()).map((e) => [e.id, e.label + ' (' + e.id + ')']);
  const open = (which, focus) => {
    const prior =
      focus || (S.edit?.kind === 'fine' || S.edit?.kind === 'coarse' ? S.edit.id : S.edit?.parent);
    if (!S.doc || !side.leave()) return;
    side.list();
    media.pause();
    captureNode = null;
    drafts.clear();
    logicFocus = null;
    fitGraph = false;
    tab = which;
    t = media.now();
    selected =
      byId(doc(), prior)?.id || current().active[0] || stepsOf(doc())[0]?.id || stagesOf(doc())[0]?.id;
    trace = report = null;
    alignment = {};
    modal(
      '行为树与在线评测',
      `<div class="labtabs">${Object.entries(tabs)
        .map(([k, v]) => `<button data-lab="${k}">${v}</button>`)
        .join('')}</div>
     <div id="labTime"></div><div id="labBody"></div>`,
      true
    );
    $('dialog').classList.add('lab');
    click('dismiss', closePanel);
    $('dialog').oncancel = (e) => {
      if (!discardDrafts()) e.preventDefault();
    };
    bind($('dialog'), '[data-lab]', (el) => {
      if (el.dataset.lab === tab) return;
      logicFocus = null;
      tab = el.dataset.lab;
      paint();
    });
    paint();
  };
  click('tree', () => open('tree'));
  click('online', () => open('eval'));
  function save(fn, savedNode = null) {
    try {
      const next = structuredClone(doc());
      fn(next);
      const errors = flowProblems(next);
      if (errors.length) return notify(errors[0].msg);
      commit((d) => Object.assign(d, next));
      if (savedNode) {
        captureNode = null;
        drafts.delete(savedNode);
      }
      report = trace = null;
      paint();
      notify('已保存到「' + doc().author + '」');
    } catch (e) {
      notify(e.message);
    }
  }
  function go(time) {
    if (!Number.isFinite(time) || time < 0 || time > dur()) return notify('请输入视频范围内的时间');
    t = round(time);
    media.seek(t);
    paint();
  }
  function timeBar() {
    const a = $('labTime');
    a.hidden = tab === 'demo' || tab === 'eval';
    if (a.hidden) {
      a.innerHTML = '';
      return;
    }
    const points =
      checkpoints[doc().video.id] || [...new Set(doc().events.map((x) => x.start))].slice(0, 10);
    a.innerHTML = `<div class="timeRow"><b>${esc(doc().video.title)}</b><input type="range" id="labSeek" min="0" max="${dur()}" value="${t}" step=".001">
     <input type="number" aria-label="秒数" step=".001" id="labSec" value="${t}"><span>秒</span>
     ${check('historyMode', '历史对话', S.showHistory)}<button id="goFrame">查看画面 ${icon('chev', 14)}</button></div>
     <div class="timepoints">${points.map(jump).join('')}</div>`;
    $('labSeek').oninput = (e) => ($('labSec').value = e.target.value);
    $('labSeek').onchange = $('labSec').onchange = (e) => go(e.target.valueAsNumber);
    $('historyMode').onchange = (e) => {
      S.showHistory = e.target.checked;
      media.seek(t);
      paint();
    };
    click('goFrame', () => {
      if (!closePanel()) return;
      media.seek(t);
    });
  }
  function paint() {
    capture();
    captureNode = null;
    const body = $('labBody');
    const pending = $('pendingNodes');
    if (pending) pending.remove();
    const updatePending = () => {
      capture();
      const label = $('pendingNodes');
      if (label) {
        label.textContent = drafts.dirty ? '未保存节点 · ' + drafts.ids.join('、') : '';
        label.hidden = !drafts.dirty;
      }
    };
    const label = document.createElement('small');
    label.id = 'pendingNodes';
    label.className = 'warn';
    body.before(label);
    body.oninput = updatePending;
    body.onchange = updatePending;
    body.onclick = (ev) => {
      if (ev.target.closest('#addClause,[data-minus]')) updatePending();
    };

    $('dialog')
      .querySelectorAll('[data-lab]')
      .forEach((el) => el.classList.toggle('on', el.dataset.lab === tab));
    timeBar();
    body.innerHTML = '';
    ({ tree, graph, change, outside, window: windows, source, demo, evaluate: online, eval: online })[
      tab
    ](body);
    updatePending();
    bind($('dialog'), '[data-at]', (b) => go(+b.dataset.at));
    bind(body, '[data-edit]', (b) => {
      if (!closePanel()) return;
      side.select(b.dataset.edit);
    });
    bind(body, '[data-goto]', (b) => {
      logicFocus = null;
      tab = b.dataset.goto;
      paint();
    });
    $('dialog').scrollTop = 0;
  }
  const status = (state) => `<span class="status status-${state}">${phaseNames[state]}</span>`;
  const names = (ids) => esc(ids.map((x) => label(doc(), x)).join('、') || '无');
  function facts(s) {
    return `<div class="facts">${[
      ['仍有效的阶段', s.completed],
      ['当前步骤', s.active],
      ['失效待恢复', s.invalid],
      ['可开始', s.ready],
    ]
      .map(([a, b]) => `<div><small>${a}</small><strong>${names(b)}</strong></div>`)
      .join('')}</div>`;
  }
  function picker() {
    return `<label>步骤<select id="nodePick">${opts(all(), selected)}</select></label>`;
  }
  function tree(body) {
    const d = doc(),
      s = current(),
      nodes = stepsOf(d);
    if (!d.events.some((x) => ['fine', 'coarse'].includes(x.kind))) {
      body.innerHTML =
        '<p>先在工作台新增粗标和细标，再设置依赖。可以切换到打印机或咖啡机查看完整示例。</p>';
      return;
    }
    const e = byId(d, selected) || nodes[0] || stagesOf(d)[0];
    selected = e.id;
    const draft = drafts.get(e);
    const graph = dependencyGraph(d, t);
    const logic = logicState(graph, s);
    const connectors = (x) =>
      graph.nodes
        .filter((n) => n.target === x.id)
        .map((g) => {
          const condition = logic.get(g.id);
          const refs = condition.inputs
            .map((id) => {
              const v = graph.nodes.find((n) => n.id === id);
              return v.kind === 'step' ? id : '第 ' + v.group + ' 组 OR';
            })
            .join('、');
          return `<button class="treeLogic" data-gate="${esc(g.id)}" data-owner="${esc(x.id)}" data-op="${g.operator}">
        <strong>${g.operator}</strong><span>${esc(refs)}</span>
        <small>${condition.hidden ? '未生效' : `${condition.count}/${condition.inputs.length}　${condition.passed ? '✓ 已满足' : '未满足'}`}</small></button>`;
        })
        .join('');
    const node = (
      x
    ) => `<button class="branch ${x.kind} ${selected === x.id ? 'sel' : ''}" data-focus="${esc(x.id)}">
      <span><b>${esc(x.label)}</b><small>${esc(x.id)}${x.optional ? '　备选' : ''}</small></span>${status(s.phase.get(x.id))}
      ${x.kind === 'fine' && x.gates?.flat().length === 1 ? `<em>↳ ${esc(expr(x))}</em>` : ''}</button>${connectors(x)}`;
    const children = stagesOf(d)
      .map(
        (g) =>
          `<div class="subtree">${node(g)}<div>${nodes
            .filter((x) => x.parent === g.id)
            .map(node)
            .join('')}</div></div>`
      )
      .join('');
    body.innerHTML = `${facts(s)}
    <div class="labcols"><section><div class="rootGoal">${esc(d.goal || '尚未填写目标')}</div>
    <div class="branches">${children}${nodes
      .filter((n) => !byId(d, n.parent))
      .map(node)
      .join('')}</div>
    <p class="footnote">缩进表示步骤归属。点击步骤下方的 AND 或 OR，可在依赖图中查看各项条件。</p></section>
    <section class="panel"><div class="row"><h3 class="flex">${esc(e.id)}　${esc(e.label)}</h3><button data-edit="${esc(e.id)}">编辑片段</button></div>
    <label>可观察的完成标准<input id="standard" maxlength="300" value="${esc(e.criterion || '')}" placeholder="例如，纸托立稳后不回落"></label>
    ${d.sourceRecord ? `<label>原始证据编号，逗号分隔<input id="sourceRefs" placeholder="例如 9, 11" value="${esc(e.sourceIds?.join(', '))}"></label>` : ''}
    <div class="row">${fieldTime('available', e.from || 0, '计划生效时间（秒）')}${check('fromSpeech', '仅对话组可见', e.needsDialogue)}</div>
    ${
      e.kind === 'fine'
        ? `<h3>必要前置</h3><p>每组任选一个（OR），各组都要满足（AND）。没有前置时可直接开始。</p>
     <div id="clauses"></div>
     <button id="addClause">＋ 添加条件组</button>
     ${check('optional', '备选路径节点，不单独要求完成', e.optional)}
     <small>当前条件　${esc(expr(e, (id) => label(d, id)))}</small>
     <button data-goto="change">查看与记录状态变化</button>`
        : '<p>阶段内所有非备选步骤都完成且结果仍有效，才记为阶段完成。请按完成标准核对画面。</p>'
    }
    <p class="footnote">切换节点、时间点或页签会保留本窗口的草稿。请逐个点击“保存节点”。关闭窗口前会提醒未保存的修改。</p>
    <button class="primary" id="storeGates">保存节点</button></section></div>`;
    bind(body, '[data-focus]', (b) => {
      if (b.dataset.focus === selected) return;
      selected = b.dataset.focus;
      paint();
    });
    bind(body, '[data-gate]', (b) => {
      selected = b.dataset.owner;
      logicFocus = b.dataset.gate;
      tab = 'graph';
      paint();
    });
    const branch = body.querySelector('.branch.sel');
    if (branch) {
      const pane = body.querySelector('.branches');
      pane.scrollTop =
        branch.getBoundingClientRect().top - pane.getBoundingClientRect().top - pane.clientHeight / 2;
    }
    let groups = structuredClone(draft.groups);
    $('standard').value = draft.standard;
    $('available').value = draft.available;
    if ($('sourceRefs')) $('sourceRefs').value = draft.sourceRefs;
    $('fromSpeech').checked = draft.fromSpeech;
    if ($('optional')) $('optional').checked = draft.optional;
    captureNode = () =>
      drafts.set(e, {
        standard: $('standard').value,
        available: $('available').value,
        sourceRefs: $('sourceRefs')?.value ?? draft.sourceRefs,
        fromSpeech: $('fromSpeech').checked,
        optional: $('optional')?.checked ?? draft.optional,
        groups,
      });
    function renderGroups() {
      $('clauses').innerHTML = groups
        .map(
          (
            group,
            i
          ) => `<div class="clause"><div class="row"><strong class="flex">第 ${i + 1} 组，满足其一</strong><button data-minus="${i}" aria-label="删除条件组">移除</button></div>
      <div class="picks">${inputList(
        all().filter(([v]) => v !== e.id),
        group,
        'pick' + i
      )}</div></div>`
        )
        .join('');
      bind(body, '[data-minus]', (b) => {
        groups.splice(+b.dataset.minus, 1);
        renderGroups();
      });
      $('clauses').onchange = () => {
        groups = groups.map((_, i) => setOf('.pick' + i));
      };
    }
    if (e.requirement) {
      $('addClause').hidden = true;
      $('clauses').textContent = '该节点使用递归条件，请在「逐条审核 → 前置版本」编辑。';
    } else if (e.kind === 'fine') {
      renderGroups();
      click('addClause', () => {
        groups.push([]);
        renderGroups();
      });
    }
    click('storeGates', () =>
      save((next) => {
        const v = byId(next, e.id);
        v.criterion = $('standard').value.trim();
        if (missingCriterion(v)) throw Error('请先写完成标准');
        if ($('sourceRefs')) {
          const ids = $('sourceRefs')
            .value.trim()
            .split(/[,，\s]+/)
            .filter(Boolean)
            .map(Number);
          if (
            ids.some((id) => !next.sourceRecord.events.some((r) => r.id === id)) ||
            new Set(ids).size !== ids.length
          )
            throw Error('原始编号不存在或重复');
          v.sourceIds = ids;
        }
        Object.assign(v, {
          from: $('available').valueAsNumber,
          needsDialogue: $('fromSpeech').checked,
          reviewed: false,
        });
        if (e.kind === 'fine') Object.assign(v, { gates: groups, optional: $('optional').checked });
      }, e.id)
    );
  }
  function graph(body) {
    const d = doc(),
      s = current(),
      nodes = stepsOf(d);
    if (!nodes.length) {
      body.innerHTML = '<p>先新增细标，再到任务树里配置前置。</p>';
      return;
    }
    const step =
      nodes.find((n) => n.id === selected) || nodes.find((n) => n.parent === selected) || nodes[0];
    selected = step.id;
    const focus = logicFocus || selected;
    const view = renderDiagram(d, s, focus);
    const gate = view.states.get(logicFocus);
    const focused = view.vertices.get(logicFocus);
    const summary = gate
      ? `<div class="gateInfo"><b>${focused.operator}　${gateMeaning[focused.operator]}</b>
      <span class="status status-${gate.passed ? 'done' : 'blocked'}">${gate.hidden ? '尚未生效' : gate.passed ? '已满足' : '未满足'}</span>
      <span>用于「${esc(step.label)}」</span></div>
      <div class="gateInputs">${gate.inputs.map((id) => `<button class="${view.colors(id)}" data-input="${esc(id)}">${esc(view.name(id))}</button>`).join('')}</div>`
      : `<b>${esc(step.label)}</b>　${esc(expr(step, (id) => label(d, id)))}`;
    body.innerHTML = `${facts(s)}<div class="row"><h3 class="flex">执行条件</h3>
     <select id="focusStage" style="max-width:220px" aria-label="定位子任务">${opts([['', '定位子任务'], ...stagesOf(d).map((e) => [e.id, e.label])], step.parent)}</select>
     <button id="fitGraph">适应宽度</button><button id="realGraph">原比例</button></div>
     ${view.html}
     <div class="row flowSummary"><div class="flex">${summary}</div><button data-goto="tree">编辑前置</button><button data-goto="change">状态证据</button></div>
     <p>菱形 AND 要求全部输入满足，OR 满足一项即可。数字为已满足数 / 输入总数。绿线表示满足，红线表示失效，灰线表示尚未满足。</p>`;
    focusDiagram(view, focus, fitGraph);
    const choose = (id) => {
      const v = view.vertices.get(id);
      logicFocus = v.kind === 'logic' ? id : null;
      selected = v.target || id;
      paint();
    };
    bind(body, '[data-node]', (b) => choose(b.dataset.node));
    bind(body, '[data-input]', (b) => choose(b.dataset.input));
    $('focusStage').onchange = (e) => {
      selected = nodes.find((n) => n.parent === e.target.value)?.id || selected;
      logicFocus = null;
      paint();
    };
    click('fitGraph', () => {
      fitGraph = true;
      focusDiagram(view, focus, true);
    });
    click('realGraph', () => {
      fitGraph = false;
      focusDiagram(view, focus, false);
    });
  }

  function alternateDemo(body) {
    const inputs = [
      { id: 'F28', label: '打开仓口' },
      { id: 'F26', label: '从盒中取胶囊' },
      { id: 'F_READY', label: '拿好预备胶囊' },
    ];
    const target = { id: 'F29', label: '放入胶囊', gates: [['F28'], ['F26', 'F_READY']] };
    const d = { events: [...inputs, target].map((n) => ({ ...n, kind: 'fine' })) };
    const choices = new Set(['F_READY']);
    function draw() {
      const allowed = prerequisites(target, choices);
      const s = {
        done: [...choices],
        invalid: [],
        phase: new Map(inputs.map((n) => [n.id, choices.has(n.id) ? 'done' : 'ready'])),
      };
      s.phase.set(target.id, allowed ? 'ready' : 'blocked');
      const view = renderDiagram(d, s, null);
      $('logicDemo').innerHTML =
        `<p>点击左侧步骤切换完成状态。${allowed ? '两个条件都已满足，可以放入胶囊。' : choices.has('F28') ? '已开仓，还需要任意一颗合适的胶囊。' : '仓口尚未打开，暂不能放入胶囊。'}</p>${view.html}`;
      for (const el of body.querySelectorAll('[data-node]')) {
        const key = el.dataset.node;
        if (!inputs.some((n) => n.id === key)) {
          el.setAttribute('aria-disabled', 'true');
          el.tabIndex = -1;
          continue;
        }
        el.setAttribute('aria-pressed', String(choices.has(key)));
        el.onclick = () => {
          if (!choices.delete(key)) choices.add(key);
          draw();
          $('logicDemo').querySelector(`[data-node="${key}"]`).focus({ preventScroll: true });
        };
      }
    }
    draw();
  }

  function change(body) {
    const d = doc(),
      s = current();
    if (!stepsOf(d).length) {
      body.innerHTML = '<p>请先创建一个细动作。</p>';
      return;
    }
    const e = stepsOf(d).find((x) => x.id === selected) || stepsOf(d)[0];
    selected = e.id;
    const historyRows = historyFor(e)
      .map(
        (
          x
        ) => `<div class="record">${jump(x.time)}${status(x.state)}<span class="flex">${esc(x.reason)}</span>
      ${e.changes?.some((c) => c.time === x.time) ? `<button data-del="${x.time}">删除</button>` : '<small>动作证据</small>'}</div>`
      )
      .join('');
    body.innerHTML = `${facts(s)}<div class="labcols"><section class="stack">${picker()}
   <div class="row">${status(s.phase.get(e.id))}<span>${esc(e.criterion || e.evidence)}</span></div>
   <h3>状态与证据</h3><div>${historyRows}</div>
   <p>动作结束默认待核验。手动记录覆盖同一时刻的自动状态。失效后，未达标的必要前置会阻塞后续步骤。恢复时给原步骤再记一次“已完成”。</p>
   <p>本步的有效时间为动作证据与计划生效时间的较晚者。当前计划从 ${Math.max(e.from || 0, byId(d, e.parent)?.from || 0)} 秒起可用。</p>
   </section><section class="panel"><h3>给 ${esc(e.id)} 添加证据</h3>
   ${fieldTime('stateTime', t, '证据时刻（秒）')}<label>状态<select id="phase">${opts(
     ['active', 'done', 'invalid', 'pending', 'unknown', 'failed'].map((v) => [v, phaseNames[v]]),
     'done'
   )}</select></label>
   <label>证据与原因<textarea id="why" placeholder="写清可见变化，包括失效原因或恢复依据"></textarea></label>
   <button class="primary" id="addState">保存本次状态</button>
   <button data-goto="tree">返回任务树</button></section></div>`;
    $('nodePick').onchange = (x) => {
      selected = x.target.value;
      paint();
    };
    bind(body, '[data-del]', (b) =>
      save((next) => {
        const v = byId(next, selected);
        v.changes = v.changes.filter((x) => x.time !== +b.dataset.del);
        v.reviewed = false;
      })
    );
    click('addState', () =>
      save((next) => {
        const v = byId(next, selected),
          time = round($('stateTime').valueAsNumber);
        const change = { state: $('phase').value, time, reason: $('why').value.trim() };
        if (!change.reason || !Number.isFinite(time) || time < 0 || time > dur())
          throw Error('请填写有效时间和证据');
        v.changes = [...(v.changes || []).filter((x) => x.time !== time), change].sort(
          (a, b) => a.time - b.time
        );
        v.reviewed = false;
        t = time;
        media.seek(t);
      })
    );
  }
  function removeRecords(body, key) {
    bind(body, '[data-kill]', (b) =>
      save((d) => {
        d[key] = d[key].filter((_, i) => i !== +b.dataset.kill);
      })
    );
  }
  function outside(body) {
    const d = doc();
    body.innerHTML = `<div class="labcols"><section><h3>计划外动作</h3>
   <p>先判断结果是否改变。重试仍归原步骤。开盒可新增为取胶囊的前置，已有合格胶囊则可作为替代路径。纯粹的分支切换无需报错。</p>
   ${(d.outside || []).map((o, i) => `<div class="record">${jump(o.time)}<span class="flex"><b>${deviations[o.kind]}　${esc(o.target)}</b><br>${esc(o.reason)}</span><button data-kill="${i}">移除</button></div>`).join('')}
   <button data-goto="tree">检查修订后的依赖</button></section>
   <section class="panel">${fieldTime('offTime', t, '判定时刻（秒）')}
   <label>操作判断<select id="kindOut">${opts(Object.entries(deviations), 'retry')}</select></label>
   <label>目标步骤<select id="offTarget">${opts([['', '无关动作可留空'], ...all()], selected)}</select></label>
   <label>依据<textarea id="explain" placeholder="新动作改变了什么，为什么能或不能推进目标？"></textarea></label>
   <p>新增或替代时先在主界面创建细标，再选它为目标。可指定后继，自动增加前置或放入同一任选组。</p>
   <label>受影响的后继<select id="child">${opts([['', '无'], ...all()], '')}</select></label>
   <label>替代哪个原前置<select id="replaces">${opts([['', '无'], ...all()], '')}</select></label>
   <button id="saveOut" class="primary">记录并更新任务树</button></section></div>`;
    removeRecords(body, 'outside');
    click('saveOut', () =>
      save((next) => {
        const time = $('offTime').valueAsNumber,
          target = $('offTarget').value,
          kind = $('kindOut').value,
          child = byId(next, $('child').value),
          old = $('replaces').value;
        if (!target && kind !== 'unrelated') throw Error('请选择目标');
        if (['addition', 'alternative'].includes(kind)) {
          const v = byId(next, target);
          v.from = time;
          v.reviewed = false;
          if (child?.requirement || child?.versions?.length)
            throw Error('请在逐条审核的前置版本中修改此步骤');
          if (kind === 'alternative') {
            const group = child?.gates?.find((g) => g.includes(old));
            if (!group) throw Error('请选择后继和它的原前置');
            group.push(target);
            v.optional = byId(next, old).optional = true;
            byId(next, old).reviewed = false;
          } else if (child) (child.gates ??= []).push([target]);
          if (child) child.reviewed = false;
        }
        (next.outside ??= []).push({ id: uid(), time, kind, target, reason: $('explain').value.trim() });
      })
    );
  }

  function windows(body) {
    const d = doc();

    const row = (x, button) =>
      `<div class="record">${jump(x.start)}<div class="flex"><b>${{ wait: '等待', stop: '撤下', unknown: '证据不足', guide: '提醒' }[x.action]} 至 ${x.end} 秒</b>　${esc((x.modes || []).map((k) => modalities[k]).join(' / '))}<br>${names(x.targets || [])}　${esc(x.reason)}${x.needsDialogue ? '（仅历史组）' : ''}</div>${button}</div>`;
    const live = current().windows.map((x) =>
      x.action !== 'guide'
        ? { wait: '保持等待', stop: '撤下提示', unknown: '证据不足' }[x.action]
        : '可提示 ' + (x.targets || []).map((x) => label(d, x)).join(' 或 ')
    );
    body.innerHTML = `<div class="labcols"><section><h3>当前决策　${esc(live.join('，') || '未指定')}</h3>
    <p>从证据充分起，到恢复或提示失去作用前。报错默认生成一条窗口，可编辑报错取消该规则。需要更细的时机或多种合法动作时改用自定义窗口。</p>
    ${
      d.video.astra
        ? gaps(d)
            .map(([a, b]) => `<button class="fillGap" data-gap="${a},${b}">补标 ${a}–${b} 秒</button>`)
            .join(' ')
        : ''
    }
    ${ranges(d)
      .map((w) => {
        const i = (d.windows || []).findIndex((e) => e.id === w.id);
        return row(
          w,
          i >= 0
            ? `<button data-kill="${i}">移除</button>`
            : `<button data-edit="${esc(w.id)}">报错</button>`
        );
      })
      .join('')}</section>
   <section class="panel"><h3>新增决策窗口</h3><div class="row">${fieldTime('winA', S.range[0] ?? t, '最早充分（秒）')}${fieldTime('winB', S.range[1] ?? Math.min(dur(), round(t + 2)), '停止（秒）')}</div>
   <label>决策<select id="decision"><option value="guide">需要指导</option><option value="wait">应当等待</option><option value="stop">应撤下提示</option><option value="unknown">证据不足</option></select></label>
   <div id="guideOptions" class="stack"><label>给用户的指导语<input id="winText" maxlength="500"></label><label>停止条件<input id="winStop" maxlength="300"></label><label>可接受的目标步骤</label><div class="picks">${inputList(all(), [selected], 'targetIds')}</div>
   <label>可接受的提示方式</label><div class="picks">${inputList(Object.entries(modalities), ['text'], 'modes')}</div>
   <label>视觉目标区域（左，上，右，下）<input id="area" placeholder="0.22, 0.36, 0.57, 0.82"></label>
   <label>参考报错的图示（可选）<select id="cueExample">${opts([['', '按目标区域判定'], ...d.events.filter((e) => e.kind === 'error' && e.cue).map((e) => [e.id, e.label])], '')}</select></label></div>
   ${check('heard', '仅对历史对话组计分', false)}<label>适用条件与依据<input id="condition" placeholder="说明为什么该提醒或等待"></label>
   <button id="storeWin" class="primary">保存窗口</button></section></div>`;
    $('decision').onchange = () => ($('guideOptions').hidden = $('decision').value !== 'guide');
    bind(body, '[data-gap]', (b) => {
      const [a, z] = b.dataset.gap.split(',');
      $('winA').value = a;
      $('winB').value = z;
      goToGap(a);
    });
    function goToGap(a) {
      media.seek(Number(a));
      $('decision').focus();
    }
    removeRecords(body, 'windows');
    click('storeWin', () =>
      save((next) => {
        const w = {
          id: uid(),
          action: $('decision').value,
          start: $('winA').valueAsNumber,
          end: $('winB').valueAsNumber,
          reason: $('condition').value.trim(),
          needsDialogue: $('heard').checked,
        };
        if (!w.reason) throw Error('请说明适用条件');
        if (w.action === 'guide') {
          w.correction = $('winText').value.trim();
          w.stopWhen = $('winStop').value.trim();
          w.targets = setOf('.targetIds');
          w.modes = setOf('.modes');
          if ($('area').value.trim())
            w.area = $('area')
              .value.trim()
              .split(/[,，\s]+/)
              .map(Number);
          w.cue = byId(next, $('cueExample').value)?.cue;
        }
        if (
          ranges(next).some(
            (x) => x.start < w.end && x.end > w.start && (next.video.astra || x.action !== w.action)
          )
        )
          throw Error('与已有指导窗口重叠，请先调整时间');
        (next.windows ??= []).push(w);
      })
    );
  }
  function source(body) {
    const d = doc(),
      events = d.sourceRecord?.events || [],
      dialogue = conversations(d);
    body.innerHTML = `<div class="labcols"><section><div class="row"><h3 class="flex">原始事件　${events.length} 条</h3>
    ${events.length ? '<button id="rawExport">导出原始记录</button>' : '<button id="sourceImport">关联 HoloAssist 记录</button>'}</div>
    <p>原始编号与属性只读保存。已标问答和助手候选不作为原始对话。右侧只显示已结束的对话，关闭历史对话可模拟主测。</p>
    <div class="sourceLog">${events.map((e) => `<details><summary>#${esc(e.id)}　${esc(e.label)}　${round(e.start)}–${round(e.end)} s</summary><p>${esc(format(e.attributes))}</p>${jump(e.start)}</details>`).join('') || '可绑定原始 JSON 或单条 JSONL。'}</div>
    <input type="file" id="rawFile" hidden accept=".json,.jsonl"></section>
    <section class="panel"><h3>已结束的对话　${S.showHistory ? dialogue.filter((x) => x.end <= t).length : 0} / ${dialogue.length}</h3>
    <div class="sourceLog">${
      S.showHistory
        ? dialogue
            .filter((x) => x.end <= t)
            .map(
              (r) =>
                `<div class="record">${jump(r.end)}<span class="flex"><b>${esc(r.role)}</b>　${esc(r.text)}<small>${esc(r.intent || '')}</small></span></div>`
            )
            .join('')
        : '主测屏蔽对话'
    }</div>
    <div class="row">${fieldTime('da', Math.max(0, round(t - 1)), '开始') + fieldTime('db', t, '结束')}</div>
    <label>说话人<select id="speaker">${d.video.astra ? '<option>用户</option><option>豆包</option>' : '<option>操作者</option><option>指导者</option>'}</select></label>
    <label>补录原话<input id="spoken" maxlength="1000"></label><button id="addSpeech">记录对话</button>
    ${(d.dialogues || []).map((x, i) => `<div class="record"><span class="flex">${esc(x.text)}</span><button data-kill="${i}">移除</button></div>`).join('')}</section></div>`;
    removeRecords(body, 'dialogues');
    click('addSpeech', () =>
      save((next) =>
        (next.dialogues ??= []).push({
          start: $('da').valueAsNumber,
          end: $('db').valueAsNumber,
          role: $('speaker').value,
          id: uid(),
          text: $('spoken').value.trim(),
        })
      )
    );
    if (events.length)
      click('rawExport', () =>
        download('HoloAssist-source.jsonl', JSON.stringify(d.sourceRecord) + '\n')
      );
    else {
      click('sourceImport', () => $('rawFile').click());
      $('rawFile').onchange = async (evt) => {
        const file = evt.target.files[0];
        if (!file) return;
        try {
          if (file.size > 8 * 1024 * 1024) throw Error('请仅提供单条视频记录');
          const r = JSON.parse(await file.text());
          if (
            !r.video_name ||
            !Array.isArray(r.events) ||
            r.events.some(
              (e) =>
                !Number.isFinite(e.start) ||
                !Number.isFinite(e.end) ||
                e.end < e.start ||
                !e.attributes ||
                typeof e.label !== 'string'
            ) ||
            new Set(r.events.map((e) => e.id)).size !== r.events.length
          )
            throw Error('原始记录不完整');
          if (
            !confirm('请核对会话 ' + r.video_name + ' 与当前视频完全对应，时间轴均从 0 开始。确认关联？')
          )
            return;
          save((next) => (next.sourceRecord = r));
        } catch (e) {
          notify(e.message);
        }
      };
    }
  }
  const simulations = [
    [
      '初始建树',
      'printer',
      [
        [0, '收到装纸目标', '先保留任务目标。没有动作证据，不能判定已完成。'],
        [0, '拆解子目标', '准备纸托、装入纸张、调整导纸板分别设置可见结果。'],
        [
          0,
          '列出必要前置',
          '稳住机身 → 抬起纸托。插纸还需拿好纸张。仿真预先列出导纸板，实际在线示例到 31.800 秒才加入。',
        ],
      ],
    ],
    [
      '并行切换',
      'coffee',
      [
        [27.1, '抓住拉杆', '拉杆和取胶囊是可换序的两个分支。'],
        [28.996, '转到胶囊', '保留拉杆进度。切换本身不算错误。'],
        [31.097, '正在拿起', '此时还未拿好。32.933 秒才有完成证据。'],
        [34.4, '达到 AND 条件', '仓口打开且胶囊在手，允许放入。实际动作始于 35.200 秒。'],
      ],
    ],
    [
      '计划外操作',
      'coffee',
      [
        [28.996, '原计划', '开仓口 AND 取得胶囊。'],
        [28.996, '先开盒', '开盒有用，但不证明胶囊在手。'],
        [28.996, '分支 A，新增', '可并行增加开盒步骤，若盒未开则将它作为取胶囊的前置。'],
        [
          28.996,
          '分支 B，替代',
          '仓口已开 AND（从盒子取出 OR 已有合格的预取胶囊）。空壳不能满足这个条件。',
        ],
      ],
    ],
    [
      '失效与恢复',
      'printer',
      [
        [11.151, '纸托就绪', '仿真假设已开始插纸，真实录像到 17.883 秒才插纸。'],
        [12.701, '纸托掉落', '保留 F6，撤销 F9，阻塞 F14 与 F15。'],
        [13.2, '正在恢复', '重新抬起仍在进行，不能放行插纸。'],
        [14.777, '撤下纠正', '纸托已恢复。完整录像中 F13 到 17.700 秒才完成，此前仍要等待。'],
      ],
    ],
    [
      '模态选择',
      'printer',
      [
        [9.704, '定位偏差', 'D7 关联 F9。文字能说明动作，点能定位。'],
        [9.704, '辨别需求', '问位置时标出部件。问运动方向时要另给方向信息。'],
        [
          9.704,
          '箭头加文字',
          '从 (0.82,0.38) 指向 (0.61,0.72) 的箭头只用于定位，向上抬由文字解释。11.151 秒撤下。',
        ],
      ],
    ],
  ];
  function demo(body) {
    const [heading, id, frames] = simulations[scene],
      [at, name, explain] = frames[frame];
    body.innerHTML = `<div class="scenario">${simulations.map(([title], i) => `<button data-scene="${i}" class="${i === scene ? 'tint' : ''}">${i + 1}　${title}</button>`).join('')}</div>
    <div class="panel"><div class="row"><h2 class="flex">${heading}</h2><span>规则仿真，未调用模型</span></div>
      <div class="sequence">${frames.map((f, i) => `<button data-frame="${i}" class="${i === frame ? 'primary' : ''}">${f[1]}</button>`).join('')}</div>
      <h3>${frame + 1} / ${frames.length}　${name}</h3><p>${explain}</p>
      ${scene === 2 && frame === 3 ? '<div id="logicDemo"></div>' : ''}
      <div class="row"><button id="demoPrev" ${frame === 0 ? 'disabled' : ''}>上一步</button><button id="demoNext" ${frame === frames.length - 1 ? 'disabled' : ''}>下一步</button><span class="flex"></span>
      <button id="caseAt">查看${id === 'printer' ? '打印机' : '咖啡机'}原案 ${at} 秒</button></div>
    </div>`;
    if ($('logicDemo')) alternateDemo(body);
    bind(body, '[data-scene]', (b) => {
      scene = +b.dataset.scene;
      frame = 0;
      paint();
    });
    bind(body, '[data-frame]', (b) => {
      frame = +b.dataset.frame;
      paint();
    });
    click('demoPrev', () => {
      frame--;
      paint();
    });
    click('demoNext', () => {
      frame++;
      paint();
    });
    click('caseAt', async () => {
      if (!closePanel()) return;
      await openCase(id, at);
      open('tree');
    });
  }
  function online(body) {
    const d = doc(),
      n = ranges(d).filter((x) => x.action === 'guide').length;
    const missing = d.events.filter(missingCriterion).length;
    body.innerHTML = `<div class="panel"><div class="row"><h3 class="flex">${esc(d.video.title)}　${n} 个候选指导窗口</h3><button data-goto="window">编辑窗口</button></div>
    <p>规则仿真只验证评分器。真实模型请导出评测配置，使用包内 online.py 逐拍回放，再导入输出文件。配置由评测端保管，禁止整份发给模型。</p>
    <small>${missing ? '有 ' + missing + ' 个节点未写完成标准。' : ''}${d.events.some((e) => !e.reviewed) || issues(d).length ? '当前为未审稿，读数仅供调试。' : '请核查任务覆盖后再用于正式评价。'}</small>
    <div class="row"><label>结构条件<select id="groupPlan">${opts(
      [
        ['given', '给定任务结构'],
        ['generate', '只给目标，自行建树'],
      ],
      trace?.mode || 'given'
    )}</select></label>
    <label>对话条件<select id="groupSpeech">${opts(
      [
        ['blind', '主测，隐藏导师对话'],
        ['history', '仅开放已结束对话'],
      ],
      trace?.history ? 'history' : 'blind'
    )}</select></label>
    ${fieldTime('period', trace?.interval || 0.5, '采样间隔（秒）')}</div>
    <div class="row actionMenu"><button class="tint" id="simulate">规则自检</button><button id="twice">模拟重复提醒</button><button id="release">导出评测配置</button><button id="clip">保存当前视频</button><button class="primary" id="ingest">导入模型轨迹</button><input type="file" hidden accept=".json" id="traceFile"></div></div>
    <div id="flowReport"></div>`;
    const options = () => [
      $('groupPlan').value,
      $('groupSpeech').value === 'history',
      $('period').valueAsNumber,
    ];
    function show(r) {
      const mapping = r === trace ? alignment : {};
      report = evaluateOnline(d, r, mapping);
      trace = r;
      alignment = mapping;
      const a = report;
      const rows = [
        [
          '任务分解',
          '覆盖 ' +
            pct(a.decomposition.recall) +
            '，多加 ' +
            pct(a.decomposition.extraRate) +
            '，归属 ' +
            pct(a.decomposition.membership),
        ],
        [
          '依赖推理',
          '前置边 F1 ' +
            pct(a.dependency.f1) +
            '，条件正确 ' +
            pct(a.dependency.logic) +
            '，并行遗漏 ' +
            pct(a.dependency.parallelOmission),
        ],
        ['完成状态', '阶段 F1 ' + pct(a.completion.f1) + '，多判完成 ' + pct(a.completion.premature)],
        [
          '当前定位',
          '阶段准确 ' +
            pct(a.location.stageAccuracy) +
            '，活动步骤 F1 ' +
            pct(a.location.f1) +
            '，下一步 F1 ' +
            pct(a.location.next.f1),
        ],
        [
          '计划外操作',
          '分类召回 ' + pct(a.outsidePlan.recall) + '，修订正确 ' + pct(a.outsidePlan.correctRevisions),
        ],
        [
          '失效追踪',
          '失效 F1 ' +
            pct(a.invalidation.f1) +
            '，提前放行 ' +
            pct(a.invalidation.prematureRelease) +
            '，恢复时延 ' +
            (a.invalidation.delaySeconds == null ? '—' : round(a.invalidation.delaySeconds) + ' 秒'),
        ],
        [
          '提醒时机',
          '时机与动作 F1 ' +
            pct(a.timing.f1) +
            '，漏 ' +
            a.timing.missed +
            '，窗外 ' +
            a.timing.outside +
            '，重复 ' +
            a.timing.repeats,
        ],
        ['提示模态', '模态接受 ' + pct(a.modality.accepted) + '，定位命中 ' + pct(a.modality.localized)],
      ];
      $('flowReport').innerHTML =
        `<div class="row"><h3 class="flex">${a.source}　${a.ticks} 拍　${a.history ? '历史组' : '主测'}　${a.mode === 'given' ? '给定结构' : '自建结构'}</h3><button id="saveStats">导出明细</button></div>
      <p>时机、可执行动作、模态与位置联合 F1　<b>${pct(a.joint.f1)}</b>　话术语义另审。无可评分项显示 —。</p>
      <table class="metricTable"><tbody>${rows.map(([name, value]) => `<tr><th>${name}</th><td>${value}</td></tr>`).join('')}</tbody></table>
      <details><summary>查看指导与逐拍分歧（${a.details.length + a.disagreements.length}）</summary>
       ${a.details
         .slice(0, 70)
         .map((x) => `<p>${x.time} 秒　${esc(x.result)}　${esc(x.target)}　${esc(x.text)}</p>`)
         .join('')}
       ${a.disagreements
         .slice(0, 25)
         .map(
           (x) => `<p>${x.time} 秒　${esc(x.differences.map((y) => y.field + '不符').join('，'))}</p>`
         )
         .join('')}</details>`;
      if (a.mode === 'generate') {
        const seen = new Map();
        for (const f of trace.frames)
          if (f.plan)
            for (const type of ['stages', 'steps'])
              for (const v of f.plan[type]) seen.set(v.id, { type, v });
        const list = Array.from(seen.values());
        $('flowReport').insertAdjacentHTML(
          'beforeend',
          `<details><summary>人工对齐自由命名的节点（${list.length}）</summary>
       <p>默认按名称和完成标准完全匹配。只有动作对象与结果等价时才指定对应关系。</p>
       ${list.map(({ v, type }, i) => `<label>${esc(v.id)}　${esc(v.label)}　${esc(v.criterion)}<select id="align${i}">${opts([['', '自动匹配'], ...(type === 'steps' ? stepsOf(d) : stagesOf(d)).map((e) => [e.id, e.id + ' ' + e.label])], alignment[v.id])}</select></label>`).join('')}
       <button id="realign">应用对齐并重新计分</button></details>`
        );
        click('realign', () => {
          const map = list.map(({ v }, i) => [v.id, $('align' + i).value]).filter((x) => x[1]);
          if (new Set(map.map((x) => x[1])).size !== map.length)
            return notify('同一个参考节点不能重复匹配');
          alignment = Object.fromEntries(map);
          show(trace);
        });
      }
      click('saveStats', () => download('OVO-在线评测明细.json', format({ report, trace, alignment })));
    }
    const safe = (fn) => async () => {
      try {
        await fn();
      } catch (err) {
        notify(err.message);
      }
    };
    click(
      'simulate',
      safe(() => show(simulate(d, ...options())))
    );
    click(
      'twice',
      safe(() => show(simulate(d, ...options(), true)))
    );
    click(
      'release',
      safe(() => download('OVO-评测配置.json', format(job(d, ...options()))))
    );
    click('clip', () => {
      const a = document.createElement('a');
      a.href = $('player').src;
      a.download = d.video.source + (d.video.offset || d.sourceRecord ? '.mp4' : '');
      a.click();
    });
    click('ingest', () => $('traceFile').click());
    $('traceFile').onchange = safe(async () => {
      const f = $('traceFile').files[0];
      if (!f) return;
      if (f.size > 32 * 1024 * 1024) throw Error('请分段评测');
      const parsed = JSON.parse(await f.text());
      show(parsed.trace || parsed);
      paint();
    });
    if (trace) show(trace);
  }
  return open;
}
