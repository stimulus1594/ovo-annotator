import { $, esc, click, bind, modal, opts, notify } from './ui.mjs';
import { round, order, between, uid, validCue, readDoc, issues } from './core.mjs';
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
import { baseRule, prettyRule } from './requirements.mjs';
import { coverage, gaps } from './progress.mjs';

const tabs = {
  overview: '八项核对',
  plan: '任务树',
  rules: '前置版本',
  revisions: '计划修订',
  dialogue: '对话',
  evidence: '画面证据',
  states: '执行状态',
  deviation: '偏差与恢复',
  guidance: '指导与多模态提示',
  history: '审核历史',
};
const decisions = { guide: '应提醒', wait: '应等待', stop: '应撤下', unknown: '证据不足' };
const idOf = (tab, x) => x?.event_id || x?.id || x?.key || '';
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
const keys = (d, tab) => {
  const details = d.astra?.details || {};
  switch (tab) {
    case 'plan':
      return [...stagesOf(d), ...stepsOf(d)];
    case 'rules':
      return stepsOf(d);
    case 'evidence':
      return details.events || [];
    case 'revisions':
      return details.revisions || [];
    case 'dialogue':
      return d.dialogues || [];
    case 'states':
      return stepsOf(d)
        .flatMap((n) =>
          historyFor(n).map((x) => ({ ...x, key: n.id + '@' + x.time, node: n.id, label: n.label }))
        )
        .sort((a, b) => a.time - b.time);
    case 'deviation':
      return [...d.events.filter((x) => x.kind === 'error'), ...(d.outside || [])];
    case 'guidance':
      return ranges(d);
    default:
      return [];
  }
};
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
export function audit(ctx, first = 'overview') {
  const { S, media, commit, side } = ctx,
    d = S.doc,
    dlg = $('dialog');
  if (ctx.hasDraft()) return;
  media.pause();
  const duration = d.video.duration;
  let tab = Object.hasOwn(tabs, first) ? first : 'overview',
    cursor = 0,
    version = -1,
    currentRule,
    shape = null,
    drawing = '',
    origin,
    dirty = false,
    preview;
  const clock = () => round(preview?.currentTime ?? media.now());
  const seek = (t) => {
    const at = Math.max(0, Math.min(duration, t));
    if (Number.isFinite(at)) {
      preview.currentTime = at;
      media.seek(at);
    }
  };
  const safe = (fn) => {
    try {
      fn();
    } catch (e) {
      notify(e.message);
    }
  };
  const leave = () => !dirty || confirm('放弃当前表单未保存的修改？');
  const go = (key, index = 0) => {
    if (!leave()) return;
    dirty = false;
    tab = key;
    cursor = index;
    version = -1;
    paint();
  };
  const identifier = (r, i) => tab + ':' + (idOf(tab, r) || i);
  const note = (r, i) => d.astra?.reviews?.[identifier(r, i)];
  const setStatus = (next, key, status, note, original) => {
    const a = (next.astra ??= {});
    const prior = a.reviews?.[key];
    (a.reviews ??= {})[key] = { status, note, original: structuredClone(prior?.original ?? original) };
    (a.history ??= []).push({ time: new Date().toISOString(), key, status, note, author: d.author });
  };
  modal(
    'Astra · 逐条审核　' + d.video.title,
    `<nav id="auditTabs" class="labtabs"></nav><div id="auditBody"></div>`,
    true
  );
  dlg.classList.add('lab', 'auditDialog');
  dlg.querySelector('#dismiss').onclick = () => {
    if (leave()) dlg.close();
  };
  const clean = () => {
    preview?.pause();
    dlg.removeEventListener('keydown', shortcut);
    dlg.removeEventListener('cancel', cancel);
  };
  const cancel = (e) => {
    if (!leave()) e.preventDefault();
  };
  const shortcut = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      $('auSave')?.click();
    }
    if (
      !preview ||
      e.target.closest('input,select,textarea') ||
      !['ArrowLeft', 'ArrowRight'].includes(e.key)
    )
      return;
    e.preventDefault();
    seek(clock() + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 5 : 1 / 30));
  };
  dlg.addEventListener('close', clean, { once: true });
  dlg.addEventListener('cancel', cancel);
  dlg.addEventListener('keydown', shortcut);
  function paint() {
    const last = clock();
    preview?.pause();
    preview = null;
    shape = null;
    drawing = '';
    origin = null;
    const body = $('auditBody');
    $('auditTabs').innerHTML = fields(tabs)
      .map(
        ([k, label]) => `<button class="${k === tab ? 'on' : ''}" data-audit="${k}">${label}</button>`
      )
      .join('');
    bind(dlg, '[data-audit]', (el) => go(el.dataset.audit));
    if (tab === 'overview') {
      body.innerHTML = `<p>按标注内容检查可评测性。结构齐全仍需人工核对，表中状态不代表模型得分。</p>
   <div class="capGrid">${coverage(d)
     .map(
       (x) =>
         `<button data-cap="${x.tab}" class="is-${x.status === '已具备' ? 'done' : x.status === '待补' ? 'partial' : 'na'}"><b>${x.number}　${x.name}<span>${x.status}</span></b><code>${x.file}</code><small>${esc(x.reason)}</small></button>`
     )
     .join('')}</div>
   <div class="row"><button id="toCheck">案例核对</button><button id="toPlan">初始计划与修订</button><button id="toExport" class="primary">导出标注</button></div>`;
      bind(body, '[data-cap]', (el) => go(el.dataset.cap));
      click('toCheck', () => {
        dlg.close();
        $('astraCheck').click();
      });
      click('toPlan', () => go('revisions'));
      click('toExport', () => {
        dlg.close();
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
    const entries = keys(d, tab),
      existing = entries[cursor],
      item = existing || {},
      key = identifier(item, cursor);
    const canCreate = !['plan', 'rules'].includes(tab);
    const begin = existing ? when(item) : (S.range[0] ?? last),
      finish = item.end ?? item.end_s ?? S.range[1] ?? Math.min(round(begin + 2), duration);
    body.innerHTML = `<div class="auditGrid"><section>
   <div class="auditPreview"><video id="auditPlayer" muted playsinline preload="auto"></video><canvas id="auditDraw"></canvas></div>
   <div class="row auditTransport"><button id="auPrev">上一帧</button><b id="auTime">${begin}s</b><button id="auNext">下一帧</button><button id="auJump">主窗口定位</button></div>
   <div class="row"><h3 class="flex">${tabs[tab]} · ${entries.length}</h3><button id="auNew">${canCreate ? '新增' : '主窗口新增步骤'}</button></div>
   <div class="auditEntries">${entries.map((r, i) => `<button class="choice ${cursor === i ? 'active' : ''}" data-entry="${i}"><span><b>${esc(when(r))}s　${esc(note(r, i)?.status || (r.reviewed ? '通过' : '待审'))}</b>${esc(title(tab, r))}</span></button>`).join('') || '<p>暂无记录。</p>'}</div>
   <p id="auSnapshot"></p>
   </section><section class="stack panel" id="auditForm"></section></div>`;
    preview = $('auditPlayer');
    preview.src = ctx.source();
    preview.parentNode.style.aspectRatio = (d.video.width || 16) + ' / ' + (d.video.height || 9);
    preview.onseeked = () => {
      if (!preview || !$('auTime')) return;
      $('auTime').textContent = clock() + 's';
      const state = stateAt(d, clock());
      $('auSnapshot').textContent =
        '执行中 ' +
        (state.active.join('、') || '—') +
        '　有效 ' +
        (state.done.join('、') || '—') +
        '　受阻 ' +
        (state.blocked.join('、') || '—') +
        '　可执行 ' +
        (state.ready.join('、') || '—');
      redraw();
    };
    seek(begin);
    click('auPrev', () => seek(preview.currentTime - 1 / 30));
    click('auNext', () => seek(preview.currentTime + 1 / 30));
    click('auJump', () => {
      if (leave()) {
        media.seek(clock());
        dlg.close();
      }
    });
    click('auNew', () => {
      if (canCreate) go(tab, -1);
      else if (leave()) {
        dlg.close();
        $('new').click();
      }
    });
    bind(body, '[data-entry]', (b) => go(tab, +b.dataset.entry));
    body.querySelector('.auditEntries .active')?.scrollIntoView({ block: 'nearest' });
    const form = $('auditForm');
    if (!canCreate && !existing) {
      form.innerHTML = '<p>请先在主窗口创建阶段和细步骤。</p>';
      return;
    }
    const stepOptions = stepsOf(d).map((n) => [n.id, n.label + ' · ' + n.id]);
    const proof = (d.astra?.details?.events || [])
      .map((x) => [x.event_id, x.event_id + ' ' + x.observation])
      .concat(
        (d.dialogues || [])
          .filter((x) => x.id && x.role === '用户')
          .map((x) => ['L' + x.id, x.id + ' ' + x.text])
      );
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
    const reason = (v) => input('reason', '判断依据', v);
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
        input('rationale', '依赖依据 · 若调换顺序会缺什么', item.rationale?.join('，')) +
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
          item.role
        ) +
        input('text', '逐句原话', item.text) +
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
        picks('begin', '开始证据', proof, item.startEvidence) +
        picks('finish', '结束证据', proof, item.endEvidence) +
        `<label class="inline"><input type="checkbox" id="au_cut" ${item.truncated ? 'checked' : ''}>片尾仍有效，标为截断</label>` +
        '<section id="auGuide" class="stack">' +
        picks('targets', '可接受的目标步骤', stepOptions, item.targets) +
        input('text', '指导语', item.correction) +
        input('voiceText', '语音台词（可选）', item.voiceText) +
        input('acceptable', '可接受动作 · 以 | 分隔', item.acceptable?.join('|')) +
        picks('modes', '可接受模态', fields(modalities), item.modes || ['text']) +
        input('preferred', '首选方案', item.preferred || '文字') +
        input('stop', '停止条件', item.stopWhen) +
        num('frame', '定位帧（秒）', item.frame ?? begin) +
        num('displayEnd', '图示撤下（秒，默认随提示结束）', item.displayEnd) +
        `<div class="minirow"><button data-drawing="point">画点</button><button data-drawing="arrow">画箭头</button><button data-drawing="box">画框</button><button data-drawing="">清除</button></div>` +
        input('area', '可接受区域 · 左 上 右 下', item.area?.join(' ')) +
        input('direction', '方向含义或适用条件', item.direction) +
        `<div class="row">${input('color', '颜色', shape?.color || '#e5483f', 'color')}${num('width', '线宽 px', shape?.width || 5)}</div></section>`;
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
    const picksOf = (k) => Array.from(form.querySelectorAll('.p_' + k + ':checked'), (el) => el.value);
    form.oninput = () => (dirty = true);
    const need = (ok, msg) => {
      if (!ok) throw Error(msg);
    };
    bind(form, '[data-field]', (b) => {
      field(b.dataset.field).value = clock();
      dirty = true;
    });
    if (tab === 'rules') {
      bind(form, '[data-ver]', (b) => {
        if (leave()) {
          dirty = false;
          version = +b.dataset.ver;
          paint();
        }
      });
      currentRule = ruleEditor(
        $('ruleRoot'),
        item.versions?.[version]?.requires ||
          (version < 0 ? baseRule(item) : item.versions?.at(-1)?.requires || baseRule(item)),
        stepsOf(d).filter((x) => x !== item)
      );
      $('ruleRoot').onclick = () => (dirty = true);
    }
    if (tab === 'guidance') {
      field('action').onchange = () => {
        $('auGuide').hidden = str('action') !== 'guide';
      };
      field('action').onchange();
      bind(form, '[data-hole]', (b) => {
        const [a, z] = b.dataset.hole.split(',');
        field('start').value = field('frame').value = a;
        field('end').value = z;
        seek(+a);
        dirty = true;
      });
      field('frame').onchange = () => seek(time('frame'));
      bind(form, '[data-drawing]', (b) => {
        drawing = b.dataset.drawing;
        origin = null;
        if (!drawing) {
          for (const el of form.querySelectorAll('.p_modes'))
            if (['point', 'arrow', 'box'].includes(el.value)) el.checked = false;
          field('preferred').value = picksOf('modes')
            .map((m) => modalities[m])
            .join('＋');
          field('area').value = '';
          field('displayEnd').value = '';
          shape = null;
          redraw();
          dirty = true;
        } else {
          seek(time('frame'));
          notify(drawing === 'point' ? '在左侧画面点击目标' : '在左侧画面拖动标记');
        }
      });
      const canvas = $('auditDraw');
      const pos = (e) => {
        const rect = canvas.getBoundingClientRect();
        return {
          x: round(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))),
          y: round(Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))),
        };
      };
      canvas.onpointerdown = (e) => {
        if (drawing) {
          origin = pos(e);
          canvas.setPointerCapture(e.pointerId);
        }
      };
      canvas.onpointermove = (e) => {
        if (origin) {
          const p = pos(e);
          shape =
            drawing === 'point'
              ? { type: drawing, ...origin }
              : drawing === 'arrow'
                ? { type: drawing, ...origin, x2: p.x, y2: p.y }
                : {
                    type: drawing,
                    x: Math.min(origin.x, p.x),
                    y: Math.min(origin.y, p.y),
                    x2: Math.max(origin.x, p.x),
                    y2: Math.max(origin.y, p.y),
                  };
          redraw();
        }
      };
      canvas.onpointerup = (e) => {
        if (!origin) return;
        canvas.onpointermove(e);
        origin = null;
        if (!validCue(shape)) {
          shape = null;
          redraw();
          return notify('请重新画出有效图示');
        }
        for (const el of form.querySelectorAll('.p_modes'))
          if (['point', 'arrow', 'box'].includes(el.value)) el.checked = el.value === drawing;
        field('preferred').value = picksOf('modes')
          .map((m) => modalities[m])
          .join('＋');
        if (item.cue) field('area').value = '';
        field('frame').value = clock();
        drawing = '';
        dirty = true;
        redraw();
      };
      if (shape) seek(item.frame ?? begin);
    }

    function save(status, reset = false, remove = false) {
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
        if (field('time')) need(between(t, 0, duration) && t < duration, '变更时刻须在片尾之前');
        if (field('reason')) need(str('reason'), '请写判断依据');
      }
      let saved = clone;
      function replace(rows, value) {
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
        Object.assign(
          clone,
          restore || {
            label: str('label'),
            object: str('object'),
            criterion: str('criterion'),
            observedResult: str('result'),
            maintain: str('maintain'),
            from: time('from'),
            rationale: [str('rationale')].filter(Boolean),
            evidenceIds: ids,
          }
        );
        need(clone.label && clone.criterion, '请填节点名称和验收判据');
        clone.reviewed = status === '通过';
        if (clone.reviewed)
          need(!issues(next).some((x) => x.id === clone.id), '请先修正该节点的质检问题');
      } else if (tab === 'rules') {
        if (restore) {
          clone.versions = restore.versions;
          clone.requirement = restore.requirement;
          clone.gates = restore.gates;
          clone.rationale = restore.rationale;
        } else if (version < 0) {
          clone.requirement = currentRule;
          clone.gates = [];
          clone.rationale = [str('rationale')].filter(Boolean);
        } else {
          const list = (clone.versions ??= []);
          if (remove) list.splice(version, 1);
          else list[version] = { time_s: t, reason: str('reason'), requires: currentRule };
          list.sort((x, y) => x.time_s - y.time_s);
        }
        clone.reviewed = false;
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
        a.review = a.guideReview = false;
      } else if (tab === 'revisions') {
        if (!remove && !reset) need(str('change'), '请填写修订内容');
        replace((details.revisions ??= []), {
          id: clone?.id || uid(),
          time_s: t,
          change: str('change'),
          reason: str('reason'),
          evidence_ids: ids,
        });
        a.review = false;
      } else if (tab === 'states') {
        const node = byId(next, restore?.node || str('node')),
          at = restore?.time ?? t;
        need(node && at >= (node.from || 0) && at < duration, '选择已引入的目标步骤，时间应早于片尾');
        if (existing) {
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
        if (!remove) {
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
        if (clone?.start != null) {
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
            shape.color = str('color');
            shape.width = time('width');
            need(
              validCue(shape) && between(time('frame'), start, end) && time('frame') < end,
              '核对图示、线宽和定位帧'
            );
          }
          Object.assign(row, {
            targets: picksOf('targets'),
            modes: picksOf('modes'),
            correction: str('text'),
            voiceText: picksOf('modes').includes('voice') ? str('voiceText') : '',
            textOnlyReason: shape ? '' : item.textOnlyReason,
            cueRating: shape && JSON.stringify(shape) === JSON.stringify(item.cue) ? item.cueRating : '',
            displayEnd: shape ? (time('displayEnd') ?? end) : undefined,
            promptDraft: status !== '通过',
            needsDialogue: item.needsDialogue,
            from: item.from,
            preferred: str('preferred'),
            stopWhen: str('stop'),
            cue: shape || undefined,
            frame: shape ? time('frame') : null,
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
              row.frame === item.frame &&
                Object.keys({ ...shape, ...item.cue }).every(
                  (k) =>
                    (shape?.[k] ?? (k === 'color' ? '#e5483f' : k === 'width' ? 5 : undefined)) ===
                    (item.cue?.[k] ?? (k === 'color' ? '#e5483f' : k === 'width' ? 5 : undefined))
                ),
              '请在时间轴的视觉轨编辑图示和关键帧'
            );
            need(
              item.cueTrack.every((key) => key.time >= start && key.time < end),
              '视觉关键帧将越界'
            );
            row.cueTrack = item.cueTrack;
            row.visualReviewed = item.visualReviewed;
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
          if (idx >= 0) wins.splice(idx, 1);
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
      const newKey = tab + ':' + (idOf(tab, saved) || cursor);
      if (status === '需修订') a.review = false;
      if (existing && key !== newKey) delete a.reviews?.[key];
      setStatus(next, newKey, status, str('note'), existing || saved);
      if (remove || reset) delete a.reviews[newKey];
      if (tab === 'rules' || tab === 'states' || tab === 'revisions' || tab === 'evidence') {
        for (const [id, review] of Object.entries(a.reviews || {})) {
          if (id !== newKey && review.status === '通过' && /^(states|guidance|plan|deviation):/.test(id))
            review.status = '待审';
        }
      }
      const checked = readDoc(next, next.video);
      commit((doc) => Object.assign(doc, checked));
      dirty = false;
      cursor = remove
        ? 0
        : Math.max(
            0,
            keys(d, tab).findIndex((x, i) => identifier(x, i) === newKey)
          );
      version = -1;
      paint();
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
  function redraw() {
    const el = $('auditDraw');
    if (!el || !preview) return;
    const width = (el.width = 1000),
      height = (el.height = Math.round((1000 * d.video.height) / d.video.width));
    const pen = el.getContext('2d');
    if (!shape || tab !== 'guidance') return;
    pen.strokeStyle = $('au_color')?.value || shape.color || '#e5483f';
    pen.lineWidth = 4;
    const x = shape.x * width,
      y = shape.y * height,
      z = shape.x2 * width,
      w = shape.y2 * height;
    pen.beginPath();
    if (shape.type === 'point') pen.arc(x, y, width * (shape.radius || 0.015), 0, Math.PI * 2);
    else if (shape.type === 'box') pen.rect(x, y, z - x, w - y);
    else {
      pen.moveTo(x, y);
      pen.lineTo(z, w);
      const angle = Math.atan2(w - y, z - x);
      for (const a of [angle - 0.5, angle + 0.5]) {
        pen.moveTo(z, w);
        pen.lineTo(z - 24 * Math.cos(a), w - 24 * Math.sin(a));
      }
    }
    pen.stroke();
  }
  paint();
}
