import { $, esc, click, bind, opts, notify, icon } from './ui.mjs';
import { round, order, between, uid, validCue, readDoc, issues, time as timestamp } from './core.mjs';
import {
  stepsOf,
  stagesOf,
  byId,
  stateAt,
  phaseNames,
  modalities,
  historyFor,
  deviations,
  ranges,
} from './behavior.mjs';
import { auditRows as keys, idOf, rowStatus } from './audit-records.mjs';
import { baseRule, prettyRule, setRule } from './requirements.mjs';
import { reviewCounts, reviewDashboard, gaps, recordReview, recheckEvidence } from './progress.mjs';

const tabs = {
  overview: '八项核对',
  plan: '任务分解',
  rules: '前置版本',
  revisions: '计划修订',
  dialogue: '对话转写',
  evidence: '画面证据',
  states: '执行状态',
  deviation: '偏差与恢复',
  guidance: '指导与多模态提示',
  history: '审核历史',
};
const decisions = { guide: '应提醒', wait: '应等待', stop: '应撤下', unknown: '证据不足' };
const serial = (seq, prefix) => {
  let i = 1;
  while (seq.includes(prefix + String(i).padStart(3, '0'))) i++;
  return prefix + String(i).padStart(3, '0');
};
const fields = (x) => Object.entries(x);
const when = (o) => o.time_s ?? o.start_s ?? o.time ?? o.start ?? 0;
const title = (key, r) =>
  key === 'rules'
    ? r.label + ' · ' + (r.versions?.length || 0) + ' 个版本'
    : key === 'states'
      ? r.label + ' · ' + phaseNames[r.state]
      : key === 'guidance'
        ? decisions[r.action] + '　' + (r.correction || r.reason)
        : key === 'deviation'
          ? (deviations[r.kind] || '偏差') + '　' + (r.reason || r.evidence)
          : r.label || r.observation || r.text || r.change || '待补';
// Preserve the original evidence keys (including unresolved ones) when reviewing older drafts.
function evidenceOptions(doc) {
  const rows = new Map();
  for (const e of doc.astra?.details?.events || []) {
    if (e.event_id) rows.set(e.event_id, {
      source: '画面', text: e.observation, at: e.frame_pts_s ?? e.end_s,
    });
  }
  for (const line of doc.dialogues || []) {
    if (line.id && ['用户', '操作者'].includes(line.role))
      rows.set('L' + line.id, { source: '原话结束', text: line.text, at: line.end });
  }
  return rows;
}

function evidencePicker(group, options, saved, boundary, seek) {
  const { proof: key } = group.dataset;
  const title = key === 'begin' ? '开始' : '结束';
  const selected = new Set(saved || []);
  const ids = [...new Set([...selected, ...options.keys()])];
  const rows = ids.map((id) => {
    const entry = options.get(id);
    const at = entry?.at;
    const stamp = Number.isFinite(at)
      ? `<button class="proofTime" data-proof-time="${at}" title="定位到主视频" aria-label="回看 ${esc(id)}，${at} 秒">${icon('locate', 14)}${timestamp(at)}</button>`
      : '';
    return `<div class="proofRow">
      ${stamp}<label><input type="checkbox" class="p_${key}" value="${esc(id)}" ${selected.has(id) ? 'checked' : ''}>
      <span class="proofMeta">${esc(entry?.source || '旧引用')} <strong>${esc(id)}</strong></span>
      <span class="proofText">${esc(entry ? entry.text || '暂无说明' : '当前稿没有对应的可用证据，已保留原编号。')}</span></label>
      <div class="proofWarning" hidden></div></div>`;
  });
  group.innerHTML = `<div class="proofHeading"><h3>${title}证据</h3><span aria-live="polite"></span>
    <button data-picker="${key}" class="tint" aria-expanded="false" aria-controls="proof-${key}">选择证据</button></div>
    <input type="search" hidden placeholder="搜索编号、原话或画面描述" aria-label="搜索${title}证据">
    <div id="proof-${key}" class="proofList">${rows.join('')}</div>
    <div class="proofEmpty"></div>`;
  const toggle = group.querySelector('[data-picker]');
  const search = group.querySelector('input[type=search]');
  const list = group.querySelector('.proofList');
  const empty = group.querySelector('.proofEmpty');
  const cards = [...list.children];
  function update() {
    const expanded = !search.hidden;
    const query = search.value.trim().toLowerCase();
    const limit = boundary.valueAsNumber;
    let count = 0, visible = 0;
    for (const card of cards) {
      const input = card.querySelector('input');
      const entry = options.get(input.value);
      const warn = card.querySelector('.proofWarning');
      const late = Number.isFinite(limit) && entry?.at > limit + 0.001;
      warn.hidden = !late;
      if (late) warn.textContent = '晚于' + title + '时间 ' + round(entry.at - limit) + ' 秒';
      if (input.checked) count++;
      card.hidden = expanded
        ? !card.querySelector('label').textContent.toLowerCase().includes(query)
        : !input.checked;
      if (!card.hidden) visible++;
    }
    group.querySelector('[aria-live]').textContent = '已选 ' + count;
    toggle.textContent = expanded ? '收起' : count ? '更改证据' : '选择证据';
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.disabled = !ids.length;
    empty.hidden = !!visible;
    empty.textContent = !ids.length ? '请先补充画面证据或用户原话。' :
      expanded ? '没有匹配的证据' : '尚未选择';
  }
  toggle.onclick = () => {
    search.hidden = !search.hidden;
    search.value = '';
    update();
    list.scrollTop = 0;
    if (!search.hidden) search.focus({ preventScroll: true });
  };
  search.oninput = (event) => {
    event.stopPropagation(); // Filtering is a view change, not an annotation edit.
    update();
    list.scrollTop = 0;
  };
  list.onchange = update;
  boundary.addEventListener('input', update);
  bind(list, '[data-proof-time]', (b) => seek(+b.dataset.proofTime));
  update();
}

function ruleEditor(container, rule, steps) {
  const tree = structuredClone(rule);
  const choices = steps.map((x) => [x.id, x.label + ' · ' + x.id]);
  function render() {
    container.replaceChildren();
    function group(expr, root, level) {
      const op = expr.all ? 'all' : 'any',
        items = expr[op],
        box = document.createElement('div');
      box.className = 'ruleBox';
      box.innerHTML = `<div class="row"><select aria-label="逻辑关系">${opts(
        [
          ['all', 'AND · 全部满足'],
          ['any', 'OR · 满足其一'],
        ],
        op
      )}</select><button data-child>＋步骤</button><button data-group ${level >= 5 ? 'disabled' : ''}>＋条件组</button></div>`;
      box.querySelector('select').onchange = (e) => {
        delete expr[op];
        expr[e.target.value] = items;
        render();
      };
      box.querySelector('[data-child]').onclick = () => {
        if (!choices.length) return notify('暂无其他可选步骤');
        items.push(choices[0][0]);
        render();
      };
      box.querySelector('[data-group]').onclick = () => {
        items.push(op === 'any' ? { all: [] } : { any: [] });
        render();
      };
      items.forEach((item, i) => {
        const row = document.createElement('div');
        row.className = 'row';
        if (typeof item === 'string') {
          row.innerHTML = `<select class="flex" aria-label="前置步骤">${opts(choices, item)}</select>`;
          row.querySelector('select').onchange = (e) => (items[i] = e.target.value);
        } else group(item, row, level + 1);
        const b = document.createElement('button');
        b.textContent = '移除';
        b.onclick = () => {
          items.splice(i, 1);
          render();
        };
        row.append(b);
        box.append(row);
      });
      root.append(box);
    }
    group(tree, container, 0);
  }
  render();
  return tree;
}
export function audit(ctx, first = 'overview', focus, create, resume) {
  const { S, media, commit, side } = ctx, d = S.doc;
  const duration = d.video.duration;
  const [focusId, focusTime] = first === 'rules' && focus ? focus.split('@') : [focus];
  let tab = Object.hasOwn(tabs, first) ? first : 'overview',
    cursor = create || resume?.newRow ? -1 : focusId ? Math.max(0,
      keys(d, tab).findIndex((x, i) => (idOf(tab, x) || String(i)) === focusId)
    ) : 0,
    version = focusTime === 'new' ? (byId(d, focusId)?.versions?.length || 0)
      : byId(d, focusId)?.versions?.findIndex((v) => v.time_s === Number(focusTime)) ?? -1,
    listenUntil = null,
    currentRule,
    shape = null;
  const clock = () => round(media.now());
  const seek = (t) => media.seek(Math.max(0, Math.min(duration, t)));
  const safe = (fn) => {
    try {
      fn();
    } catch (e) {
      notify(e.message);
    }
  };
  const leave = () => !ctx.hasDraft();
  const go = (key, index = 0) => {
    if (!leave()) return;
    tab = key;
    create = null;
    cursor = index;
    version = -1;
    paint();
  };
  const identifier = (r, i) => {
    const key = tab + ':' + (idOf(tab, r) || i);
    if (tab !== 'rules' || i !== cursor || version < 0) return key;
    return key + '@' + (r.versions?.[version]?.time_s ?? 'new');
  };
  const note = (r, i) => d.astra?.reviews?.[identifier(r, i)];
  function tick(t) {
    if (listenUntil != null && t >= listenUntil) {
      listenUntil = null;
      media.pause();
    }
    if (!$('auTime')) return;
    $('auTime').textContent = round(t) + ' s';
    const snapshot = $('auSnapshot');
    if (!snapshot.parentElement.open) return;
    const state = stateAt(d, t);
    snapshot.textContent = [
      ['执行中', state.active], ['有效', state.done], ['受阻', state.blocked], ['可执行', state.ready],
    ].map(([name, ids]) => name + ' ' + (ids.join('、') || '—')).join('　');
  }
  function focusRule(row, locate = false) {
    if (tab !== 'rules') return;
    cursor = row.index;
    version = row.version;
    paint(locate);
  }
  const pane = ctx.page('audit', {
    tick, focusRule, reset: () => paint(false), refresh: () => paint(false),
    currentRule: () => tab === 'rules' ? currentRule : null,
    restoreRule(rule) {
      const steps = stepsOf(d);
      if (tab === 'rules' && $('ruleRoot'))
        currentRule = ruleEditor($('ruleRoot'), rule, steps.filter((_, i) => i !== cursor));
    },
  });
  if (!pane) return;
  pane.innerHTML = `<div class="auditNav row">
    <select id="auditTabs" aria-label="审核类别">${opts(fields(tabs), tab)}</select>
    <button id="auOverview">八项核对</button></div><div id="auditBody" class="deskScroll"></div>`;
  $('auditTabs').onchange = (ev) => {
    go(ev.target.value);
    ev.target.value = tab;
  };
  click('auOverview', () => go('overview'));
  function paint(locate = true) {
    const last = clock();
    listenUntil = null;
    shape = null;
    const body = $('auditBody');
    const entries = keys(d, tab), current = entries[cursor];
    const location = { tab, newRow: cursor < 0, focus: current ? identifier(current, cursor).slice(tab.length + 1) : '' };
    ctx.rememberAudit(d, location);
    body.onscroll = () => { location.offset = body.scrollTop; };
    body.scrollTop = 0;
    $('auditTabs').value = tab;
    $('auOverview').hidden = tab === 'overview';
    if (tab === 'overview') {
      const cards = reviewDashboard(d);
      body.innerHTML = `<p>按当前稿件的标注和审核记录检查。整例复核在「案例核对」中单独确认。</p>
   <div class="capGrid">${cards
     .map(
       (x) =>
         `<button data-cap="${x.tab}" data-number="${x.number}" class="is-${x.status === '已具备' ? 'done' : x.status === '待补' ? 'partial' : 'na'}"><b>${x.number}　${x.name}<span>${x.status}</span></b><code>${x.file}</code><small>${esc(x.reason)}</small></button>`
     )
     .join('')}</div>
   <div class="row"><button id="toPlan">初始计划与修订</button><button id="toExport" class="primary">导出标注</button></div>`;
      bind(body, '[data-cap]', (el) => {
        const card = cards[Number(el.dataset.number) - 1];
        if (card.target) ctx.jump(card.target);
        else go(card.tab);
      });
      click('toPlan', () => go('revisions'));
      click('toExport', () => {
        $('export').click();
      });
      return;
    }
    if (tab === 'history') {
      body.innerHTML = `<h3>本稿的审核记录</h3>${
        (d.astra?.history || [])
          .slice()
          .reverse()
          .map(
            (x) =>
              `<p>${esc(x.time)} · ${esc(x.author)} · ${esc(x.key)} · ${esc(x.status)}　${esc(x.note)}</p>`
          )
          .join('') || '<p>暂无记录</p>'
      }`;
      return;
    }
    const existing = current,
      item = existing || {},
      key = identifier(item, cursor);
    const canCreate = !['plan', 'rules'].includes(tab);
    const begin = existing ? when(item) : (create?.gap?.[0] ?? S.range[0] ?? last),
      finish = item.end ?? item.end_s ?? create?.gap?.[1] ?? S.range[1] ?? Math.min(round(begin + 2), duration);
    body.innerHTML = `<div class="auditGrid"><section>
   <div class="row auditTransport"><button id="auPrev">上一帧</button><b id="auTime"></b><button id="auNext">下一帧</button><button id="auJump">回到该条</button></div>
   <div class="row"><h3 class="flex">共 ${entries.length} 条</h3><button id="auNew">${canCreate ? '新增' : '主窗口新增步骤'}</button></div>
   <div class="auditEntries">${entries.map((r, i) => `<button class="choice ${cursor === i ? 'active' : ''}" data-entry="${i}"><span><b>${esc(when(r))}s　${esc(rowStatus(d, tab, r, i, identifier(r, i)) || '待审')}</b>${esc(title(tab, r))}</span></button>`).join('') || '<p>暂无记录。</p>'}</div>
   <details><summary>查看当前执行状态</summary><p id="auSnapshot"></p></details>
   </section><section class="stack panel" id="auditForm"></section></div>`;
    $('auSnapshot').parentElement.ontoggle = () => tick(clock());
    const targetTime = tab === 'rules' ? item.versions?.[version]?.time_s ?? (item.versions?.[0]?.time_s <= begin ? 0 : begin)
      : tab === 'guidance' && item.cue ? item.frame ?? begin : begin;
    if (locate) {
      seek(targetTime);
      if (tab === 'rules' && existing) ctx.focusGraph(item.id);
    }
    tick(clock());
    click('auPrev', () => seek(clock() - 1 / 30));
    click('auNext', () => seek(clock() + 1 / 30));
    click('auJump', () => seek(targetTime));
    click('auNew', () => {
      if (canCreate) go(tab, -1);
      else if (leave()) side.add(stagesOf(d).length ? 'fine' : 'coarse');
    });
    bind(body, '[data-entry]', (b) => go(tab, +b.dataset.entry));
    body.querySelector('.auditEntries .active')?.scrollIntoView({ block: 'nearest' });
    const form = $('auditForm');
    if (!canCreate && !existing) {
      form.innerHTML = '<p>请先在主窗口创建阶段和细步骤。</p>';
      return;
    }
    const stepOptions = stepsOf(d).map((n) => [n.id, n.label + ' · ' + n.id]);
    const candidates = evidenceOptions(d);
    const proof = Array.from(candidates, ([id, entry]) => [id, id + ' ' + entry.text]);
    const input = (k, name, v, kind = 'text') =>
      `<label>${name}${kind === 'number' ? `<button class="useNow" data-field="${k}">取当前</button>` : ''}<input id="au_${k}" type="${kind}" step=".001" value="${esc(v)}" maxlength="1000"></label>`;
    const num = (k, name, v) => input(k, name, v, 'number');
    const select = (k, name, pairs, v) =>
      `<label>${name}<select id="au_${k}">${opts(pairs, v)}</select></label>`;
    const picks = (k, name, pairs, arr = []) =>
      `<div><b>${name}</b><div class="auditPicks">${pairs.map(([v, label]) => `<label><input type="checkbox" class="p_${k}" value="${esc(v)}" ${arr?.includes(v) ? 'checked' : ''}>${esc(label)}</label>`).join('') || '<small>暂无可选项</small>'}</div></div>`;
    const step = () =>
      select(
        'node',
        '关联细步骤',
        [['', '请选择'], ...stepOptions],
        item.node || item.parent || item.target || item.step_ids?.[0]
      );
    const period = () =>
      `<div class="row">${num('start', '开始（秒）', begin)}${num('end', '结束（秒）', finish)}</div>`;
    const reason = (v) =>
      `<label>判断依据<textarea id="au_reason" rows="2" maxlength="1000">${esc(v)}</textarea></label>`;
    const confidence = () =>
      select(
        'confidence',
        '置信度',
        ['待核', '高', '中', '低'].map((x) => [x, x]),
        item.confidence
      );
    const data = item.astraDeviation || {};
    let html = '';
    if (tab === 'plan') {
      html =
        input('label', '阶段或动作', item.label) +
        input('object', '对象', item.object) +
        input('criterion', '验收判据', item.criterion) +
        input('result', '观察到的结果', item.observedResult) +
        input('maintain', '持续有效条件', item.maintain) +
        num('from', '步骤首次可知（秒）', item.from || 0) +
        picks('ids', '关联证据', proof, item.evidenceIds);
    } else if (tab === 'rules') {
      const versions = item.versions || [],
        record = versions[version];
      html = `<b>${esc(item.label)}</b><div class="minirow"><button data-ver="-1">原条件</button>${versions.map((v, i) => `<button data-ver="${i}">${v.time_s}s</button>`).join('')}<button data-ver="${versions.length}">＋时间版本</button></div><small>${version < 0 ? '原始条件' : '版本 ' + (version + 1)} · ${esc(prettyRule(record?.requires || baseRule(item)))}</small>`;
      if (version >= 0)
        html += num('time', '生效时间（秒）', record?.time_s ?? last) + reason(record?.reason);
      else html += input('rationale', '依赖依据', item.rationale?.join('，'));
      html +=
        '<div id="ruleRoot"></div><small>空 AND 表示无前置。嵌套组至少两项。修改后请重新核对状态与指导。</small>';
    } else if (tab === 'dialogue') {
      html =
        period() +
        select(
          'role',
          '说话人',
          [
            ['用户', '用户'],
            ['豆包', '豆包'],
          ],
          ['指导者', '豆包'].includes(item.role) ? '豆包' :
            item.role ? '用户' : create?.role || ($('trackMode').value === 'assistant' ? '豆包' : '用户')
        ) +
        `<button id="auListen">试听本句</button>
          <label>逐句原话<textarea id="au_text" maxlength="3000" placeholder="听不清处写 [听不清]">${esc(item.text)}</textarea></label>` +
        input('intent', '意图与关联对象', item.intent) +
        input('summary', '概括', item.summary) +
        confidence();
    } else if (tab === 'revisions') {
      html =
        '<h3>初始计划</h3><p>' +
        esc(d.astra?.initial || '尚未填写，请在案例核对中补充') +
        '</p>' +
        num('time', '修订时间（秒）', begin) +
        input('change', '修订内容', item.change) +
        reason(item.reason) +
        picks('ids', '修订证据', proof, item.evidence_ids);
    } else if (tab === 'states') {
      html =
        step() +
        num('time', '状态变更时间（秒）', begin) +
        select(
          'state',
          '执行状态',
          ['active', 'done', 'pending', 'failed', 'invalid', 'unknown'].map((k) => [k, phaseNames[k]]),
          item.state
        ) +
        reason(item.reason) +
        picks('ids', '状态证据', proof, item.evidenceIds);
    } else if (tab === 'evidence') {
      html =
        period() +
        num('frame', '证据帧（秒）', item.frame_pts_s ?? begin) +
        input('kind', '事件类型', item.kind || '可见结果') +
        input('observation', '可见变化，单条只记录一个变化', item.observation) +
        confidence() +
        picks('steps', '对应步骤', stepOptions, item.step_ids) +
        picks(
          'utterances',
          '对应原话',
          (d.dialogues || []).filter((x) => x.id).map((x) => [x.id, x.role + ' · ' + x.text]),
          item.utterance_ids
        );
    } else if (tab === 'deviation') {
      html =
        step() +
        num('time', '判定时间（秒）', begin) +
        select('kind', '类型', fields(deviations), item.kind || 'retry') +
        reason(item.evidence || item.reason) +
        input('effect', '对计划的影响', data.plan_change, 'text') +
        picks('ids', '偏差证据', proof, data.event_ids) +
        num('completed', '首次完成（秒，可空）', data.completed_at_s) +
        num('invalid', '失效（秒，可空）', data.invalidated_at_s) +
        picks('blocked', '受阻步骤', stepOptions, data.blocked_ids) +
        num('recovered', '恢复（秒，可空）', data.recovered_at_s) +
        picks('recovery', '恢复证据', proof, data.recovery_evidence);
      if (item.kind === 'error' && item.start != null)
        html += '<p>该条关联主窗口报错，类别、时段与纠正语在主窗口修改。</p>';
    } else if (tab === 'guidance') {
      shape = item.cue ? structuredClone(item.cue) : null;
      html =
        `<div class="minirow">${gaps(d)
          .map(([a, b]) => `<button data-hole="${a},${b}">缺 ${a}–${b}s</button>`)
          .join('')}</div>` +
        period() +
        select('action', '决策', fields(decisions), item.action || 'guide') +
        reason(item.reason) +
        '<section class="proofGroup" data-proof="begin" aria-label="开始证据"></section>' +
        '<section class="proofGroup" data-proof="finish" aria-label="结束证据"></section>' +
        `<label class="inline"><input type="checkbox" id="au_cut" ${item.truncated ? 'checked' : ''}>片尾仍有效，标为截断</label>` +
        '<section id="auGuide" class="stack">' +
        picks('targets', '可接受的目标步骤', stepOptions, item.targets) +
        input('text', '指导语', item.correction) +
        input('voiceText', '语音台词（可选）', item.voiceText) +
        input('acceptable', '可接受动作 · 以 | 分隔', item.acceptable?.join('|')) +
        picks('modes', '可接受模态', fields(modalities), item.modes || ['text']) +
        input('preferred', '首选方案', item.preferred || '文字') +
        input('stop', '停止条件', item.stopWhen) +
        '<small>位置请在主窗口的视觉轨逐秒核对。此处只预览已标记的时刻。</small>' +
        input('area', '可接受区域 · 左 上 右 下', item.area?.join(' ')) +
        input('direction', '方向含义或适用条件', item.direction) +
        '</section>';
    }
    const review = note(item, cursor);
    form.innerHTML =
      html +
      input('note', '审核备注', review?.note) +
      `<details><summary>原始记录与证据</summary><pre class="astraPrompt">${esc(JSON.stringify(review?.original || item, null, 2))}</pre></details>
   <div class="auditButtons"><button id="auReset">恢复原稿</button><button id="auRevise">需修订</button><button id="auPass">通过</button><button id="auSave" class="primary">保存修改</button></div>`;
    const field = (k) => $('au_' + k),
      str = (k) => field(k).value.trim(),
      time = (k) => (str(k) === '' ? null : field(k).valueAsNumber);
    if (tab === 'dialogue') {
      click('auListen', () => {
        const mode = str('role') === '豆包' ? 'assistant' : 'user';
        const track = $('trackMode');
        if (!track.querySelector('[value=' + mode + ']').disabled) {
          track.value = mode;
          track.onchange();
        }
        const start = time('start'), end = time('end');
        if (!between(start, 0, duration) || !between(end, 0, duration) || end <= start)
          return notify('请先填写本句起止时间');
        seek(start);
        listenUntil = end;
        media.play();
      });
    }
    const picksOf = (k) => Array.from(form.querySelectorAll('.p_' + k + ':checked'), (el) => el.value);
    const need = (ok, msg) => {
      if (!ok) throw Error(msg);
    };
    bind(form, '[data-field]', (b) => {
      const target = field(b.dataset.field);
      target.value = clock();
      target.dispatchEvent(new Event('input', { bubbles: true }));
    });
    if (tab === 'rules') {
      bind(form, '[data-ver]', (b) => {
        if (leave()) {
          version = +b.dataset.ver;
          paint(version < (item.versions?.length || 0));
        }
      });
      currentRule = ruleEditor(
        $('ruleRoot'),
        item.versions?.[version]?.requires ||
          (version < 0 ? baseRule(item) : item.versions?.at(-1)?.requires || baseRule(item)),
        stepsOf(d).filter((x) => x !== item)
      );
      $('ruleRoot').onclick = (ev) => {
        if (ev.target.closest('button')) side.markPage();
      };
    }
    if (tab === 'guidance') {
      evidencePicker(form.querySelector('[data-proof=begin]'), candidates, item.startEvidence, field('start'), seek);
      evidencePicker(form.querySelector('[data-proof=finish]'), candidates, item.endEvidence, field('end'), seek);
      field('action').onchange = () => {
        $('auGuide').hidden = str('action') !== 'guide';
      };
      field('action').onchange();
      bind(form, '[data-hole]', (b) => {
        const [a, z] = b.dataset.hole.split(',');
        // A gap is a new interval. Never reuse the selected window's ID or evidence.
        if (existing) {
          if (!leave()) return;
          cursor = -1;
          create = { gap: [+a, +z] };
          paint();
          return;
        }
        field('start').value = a;
        field('end').value = z;
        seek(+a);
        for (const k of ['start', 'end']) field(k).dispatchEvent(new Event('input', { bubbles: true }));
      });
    }

    // A verdict or note alone must not rewrite an automatic state as an
    // override, change imported IDs, or reopen another reviewer's work.
    const fieldsSnapshot = () => JSON.stringify(Array.from(
      form.querySelectorAll('input:not(#au_note):not([type=search]),select,textarea'),
      (el) => [el.id, el.value, el.checked]
    ));
    const initialFields = fieldsSnapshot();
    function save(status, reset = false, remove = false) {
      const unchanged = existing && !reset && !remove && initialFields === fieldsSnapshot();
      const next = structuredClone(d),
        a = (next.astra ??= {}),
        details = (a.details ??= {});
      const clone = keys(next, tab)[cursor],
        t = field('time') ? time('time') : null;
      const start = field('start') ? time('start') : begin,
        end = field('end') ? time('end') : finish;
      const ids = picksOf('ids');
      const restore = reset ? review?.original : null;
      if (reset) need(restore, '暂无已保存的原稿');
      if (!reset && !remove) {
        if (field('start'))
          need(
            between(start, 0, duration) && between(end, 0, duration) && start < end,
            '请核对起止时间'
          );
        if (field('time')) need(between(t, 0, duration) && (tab === 'states' || t < duration),
          tab === 'states' ? '状态时刻超出视频范围' : '变更时刻须在片尾之前');
        if (field('reason')) need(str('reason'), '请写判断依据');
      }
      let saved = clone, ruleChanged = false;
      function replace(rows, value) {
        if (unchanged) return;
        if (remove) {
          rows.splice(cursor, 1);
          return;
        }
        saved = restore ? structuredClone(restore) : value;
        if (existing) rows[cursor] = saved;
        else rows.push(saved);
        rows.sort((x, y) => when(x) - when(y));
      }
      if (tab === 'plan') {
        if (!unchanged) Object.assign(
          clone,
          restore || {
            label: str('label'),
            object: str('object'),
            criterion: str('criterion'),
            observedResult: str('result'),
            maintain: str('maintain'),
            from: time('from'),
            evidenceIds: ids,
          }
        );
        need(clone.label && clone.criterion, '请填节点名称和验收判据');
        clone.reviewed = status === '通过';
        if (clone.reviewed)
          need(!issues(next).some((x) => x.id === clone.id), '请先修正该节点的质检问题');
      } else if (tab === 'rules') {
        if (version < 0) {
          if (restore) {
            clone.requirement = restore.requirement;
            clone.gates = restore.gates;
            clone.rationale = restore.rationale;
          } else {
            if (JSON.stringify(currentRule) !== JSON.stringify(baseRule(item)))
              setRule(clone, -1, currentRule);
            if (str('rationale') !== (item.rationale?.join('，') || ''))
              clone.rationale = [str('rationale')].filter(Boolean);
          }
        } else {
          const list = (clone.versions ??= []);
          if (remove) list.splice(version, 1);
          else if (restore) {
            const original = restore.versions?.find((v) => v.time_s === list[version]?.time_s);
            need(original, '新增的版本可直接移除');
            list[version] = structuredClone(original);
          } else list[version] = { ...list[version], time_s: t, reason: str('reason'), requires: currentRule };
          list.sort((x, y) => x.time_s - y.time_s);
        }
        ruleChanged = JSON.stringify(clone) !== JSON.stringify(item);
        if (ruleChanged) clone.reviewed = false;
      } else if (tab === 'dialogue') {
        const rows = (next.dialogues ??= []),
          role = str('role'),
          prefix = role === '用户' ? 'U' : 'A';
        const id =
          clone?.id && clone.role === role
            ? clone.id
            : serial(
                rows.map((x) => x.id),
                prefix
              );
        if (!remove) need(str('text') || restore, '请填写原话');
        replace(rows, {
          ...clone,
          id,
          start,
          end,
          role,
          text: str('text'),
          intent: str('intent'),
          summary: str('summary'),
          confidence: str('confidence'),
        });
        if (!remove) a[saved.role === '用户' ? 'noUser' : 'noAssistant'] = false;
      } else if (tab === 'evidence') {
        const rows = (details.events ??= []),
          frame = time('frame');
        if (!reset && !remove)
          need(
            str('observation') && between(frame, start, end) && frame < end,
            '请填写观察，定位帧须在该事件区间内'
          );
        replace(rows, {
          ...clone,
          event_id:
            clone?.event_id ||
            serial(
              rows.map((x) => x.event_id),
              'V'
            ),
          start_s: start,
          end_s: end,
          frame_pts_s: frame,
          kind: str('kind'),
          observation: str('observation'),
          confidence: str('confidence'),
          source: '视频',
          step_ids: picksOf('steps'),
          utterance_ids: picksOf('utterances'),
        });
        if (!unchanged) a.review = a.guideReview = false;
      } else if (tab === 'revisions') {
        if (!remove && !reset) need(str('change'), '请填写修订内容');
        replace((details.revisions ??= []), {
          id: clone?.id || uid(),
          time_s: t,
          change: str('change'),
          reason: str('reason'),
          evidence_ids: ids,
        });
        if (!unchanged) a.review = false;
      } else if (tab === 'states') {
        const node = byId(next, restore?.node || str('node')),
          at = restore?.time ?? t;
        need(node && at >= (node.from || 0) && at <= duration, '选择已引入的目标步骤，时间不能超过片尾');
        if (existing && !unchanged) {
          const old = byId(next, item.node);
          old.changes = (old.changes || []).filter((x) => x.time !== item.time);
          if (
            !remove &&
            (at !== item.time || node.id !== item.node) &&
            [old.start, old.end].includes(item.time)
          )
            old.changes.push({ time: item.time, state: 'unknown', reason: '原自动状态已调整' });
          old.reviewed = false;
        }
        const change = {
          time: at,
          state: restore?.state || str('state'),
          reason: restore?.reason || str('reason'),
          evidenceIds: restore?.evidenceIds || ids,
        };
        if (!remove && !unchanged) {
          need(!node.changes?.some((x) => x.time === at), '该步骤在此时刻已有状态');
          if (change.state === 'invalid')
            need(
              historyFor(node).some((x) => x.time < at && x.state === 'done'),
              '失效前需要有完成记录'
            );
          (node.changes ??= []).push(change);
          node.changes.sort((x, y) => x.time - y.time);
          node.reviewed = false;
        }
        saved = { key: node.id + '@' + at };
      } else if (tab === 'deviation') {
        const detail = {
          ...data,
          type: deviations[str('kind')],
          event_ids: ids,
          plan_change: str('effect'),
          completed_at_s: time('completed'),
          invalidated_at_s: time('invalid'),
          blocked_ids: picksOf('blocked'),
          recovered_at_s: time('recovered'),
          recovery_evidence: picksOf('recovery'),
        };
        const times = [detail.completed_at_s, detail.invalidated_at_s, detail.recovered_at_s].filter(
          (x) => x != null
        );
        if (!remove && !reset) {
          need(
            times.every((x, i) => between(x, 0, duration) && (!i || x > times[i - 1])),
            '完成、失效和恢复时间须递增'
          );
          need(str('node') || ['unrelated', 'uncertain'].includes(str('kind')), '请选择关联步骤');
        }
        if (unchanged) {
          saved = clone;
        } else if (clone?.start != null) {
          need(
            (str('kind') === 'error' && clone.start === t) || reset,
            '已有报错的类别与时段在主窗口修改'
          );
          Object.assign(
            clone,
            restore || {
              parent: str('node'),
              evidence: str('reason'),
              astraDeviation: detail,
              reviewed: false,
            }
          );
        } else {
          const row = restore || {
            id: clone?.id || uid(),
            time: t,
            kind: str('kind'),
            target: str('node'),
            reason: str('reason'),
            astraDeviation: detail,
          };
          if (remove) next.outside = next.outside.filter((o) => o.id !== clone.id);
          else if (clone) Object.assign(clone, row);
          else (next.outside ??= []).push(row);
          saved = row;
        }
      } else if (tab === 'guidance') {
        const wins = (next.windows ??= []);
        let row = {
          ...(clone?.action === str('action') ? clone : {}),
          id: clone?.id || uid(),
          action: str('action'),
          reason: str('reason'),
          start,
          end,
          startEvidence: picksOf('begin'),
          endEvidence: picksOf('finish'),
          truncated: field('cut').checked,
        };
        if (restore) row = structuredClone(restore);
        else if (row.action === 'guide' && !remove) {
          if (shape) {
            need(
              validCue(shape) && between(item.frame, start, end) && item.frame < end,
              '原图示将越界，请在主窗口核对逐秒位置'
            );
          }
          Object.assign(row, {
            targets: picksOf('targets'),
            modes: picksOf('modes'),
            correction: str('text'),
            voiceText: picksOf('modes').includes('voice') ? str('voiceText') : '',
            textOnlyReason: shape ? '' : item.textOnlyReason,
            cueRating: shape && JSON.stringify(shape) === JSON.stringify(item.cue) ? item.cueRating : '',
            displayEnd: shape ? item.displayEnd : undefined,
            promptDraft: status !== '通过',
            needsDialogue: item.needsDialogue,
            from: item.from,
            preferred: str('preferred'),
            stopWhen: str('stop'),
            cue: shape || undefined,
            frame: shape ? item.frame : null,
            direction: str('direction'),
            acceptable: str('acceptable').split('|').filter(Boolean),
            area: str('area')
              ? str('area')
                  .split(/[\s,，]+/)
                  .map(Number)
              : undefined,
          });
          if (item.cueTrack?.length) {
            need(
              item.cueTrack.every((key) => key.time >= start && key.time < end),
              '视觉关键帧将越界'
            );
            row.cueTrack = item.cueTrack;
            row.visualReviewed = item.visualReviewed && item.start === start && item.end === end;
          }
          need(row.correction, '请填写可直接说给用户的指导语');
          if (shape && !row.modes.includes(shape.type))
            throw Error('请选择已画图示对应的模态，或清除图示');
          if (row.displayEnd != null && !(row.frame < row.displayEnd && row.displayEnd <= end))
            throw Error('请核对图示撤下时间');
        }
        if (existing) {
          const fromError = next.events.find((e) => e.id === item.id && e.kind === 'error');
          if (fromError) fromError.skipWindow = true;
          const idx = wins.findIndex((w) => w.id === item.id);
          if (idx >= 0) {
            // Keep the exact imported window (including unexposed fields) for a pure decision.
            if (unchanged) {
              row = wins[idx];
              if (row.action === 'guide' && (row.promptDraft || status !== '通过'))
                row.promptDraft = status !== '通过';
            }
            wins.splice(idx, 1);
          }
          for (const w of wins) {
            if (remove || w.visualOnly) continue;
            if (w.end === item.start && row.start !== item.start) {
              w.end = row.start;
              if (w.displayEnd != null) w.displayEnd = Math.min(w.displayEnd, w.end);
              w.endEvidence = [];
              delete a.reviews?.['guidance:' + w.id];
            }
            if (w.start === item.end && row.end !== item.end) {
              w.start = row.end;
              w.startEvidence = [];
              delete a.reviews?.['guidance:' + w.id];
            }
            if (w.cue && w.frame != null)
              need(w.frame >= w.start && w.frame < w.end, '相邻窗口的定位帧将越界');
            if (w.cueTrack)
              need(
                w.cueTrack.every((key) => key.time >= w.start && key.time < w.end),
                '相邻窗口的视觉关键帧将越界'
              );
          }
        }
        if (!remove) {
          need(
            !ranges(next).some((w) => w.start < row.end && w.end > row.start),
            '指导区间重叠，先核对相邻窗口'
          );
          wins.push(row);
          wins.sort((a, b) => a.start - b.start);
          saved = row;
        }
      }
      const newKey = tab === 'rules' && version >= 0
        ? remove || reset ? key : 'rules:' + saved.id + '@' + t
        : tab + ':' + (idOf(tab, saved) || cursor);
      if (existing && key !== newKey) delete a.reviews?.[key];
      recordReview(next, newKey, status, str('note'), existing || saved);
      if (remove || reset) delete a.reviews[newKey];
      if (ruleChanged) recheckEvidence(next, item.id);
      const checked = readDoc(next, next.video);
      if (tab === 'rules') {
        if (remove) version = -1;
        else if (version >= 0 && !reset)
          version = saved.versions.findIndex((v) => v.time_s === t);
      } else {
        cursor = remove ? 0 : Math.max(0,
          keys(checked, tab).findIndex((x, i) => identifier(x, i) === newKey));
      }
      create = null;
      commit((doc) => Object.assign(doc, checked));
      if (ctx.failed()) return;
      if (tab === 'rules' && status === '通过') {
        const row = reviewCounts(d, newKey).next;
        if (!row) return notify('依赖关系已全部审核通过');
        focusRule(row, true);
      }
      notify('已保存 · ' + status);
    }
    if (
      existing &&
      (['evidence', 'revisions', 'dialogue', 'guidance'].includes(tab) ||
        (tab === 'states' && byId(d, item.node).changes?.some((c) => c.time === item.time)) ||
        (tab === 'deviation' && item.start == null) ||
        (tab === 'rules' && item.versions?.[version]))
    ) {
      const b = document.createElement('button');
      b.textContent = tab === 'rules' ? '移除版本' : '移除此条';
      b.className = 'danger';
      form.append(b);
      b.onclick = () => safe(() => save('已移除', false, true));
    }
    $('auReset').disabled = !review?.original;
    click('auReset', () => safe(() => save('已恢复', true)));
    click('auSave', () => safe(() => save('已修改')));
    click('auRevise', () => safe(() => save('需修订')));
    click('auPass', () => safe(() => save('通过')));
  }
  // Restoring a page must not jump away from the frame being checked.
  paint(!resume);
  if (Number.isFinite(resume?.offset)) $('auditBody').scrollTop = resume.offset;
}
