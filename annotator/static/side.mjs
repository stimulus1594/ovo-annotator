import { guideList, guideEditor, newOrExisting } from './guide-editor.mjs';
import { guideRows, promptIssues, reviewedGuide, promptLabel, modeLabel } from './guidance.mjs';
import { linkedGuidance, planRemoval } from './dependency-edit.mjs';
import { categories, kinds, order, time, uid, round, validCue, issues, between } from './core.mjs';
import { $, icon, click, bind, esc, opts, notify, modal } from './ui.mjs';
import { flowProblems, eventsAt, phaseNames, stateAt } from './behavior.mjs';
import { isVisualWindow, visualFrames, visualSeconds, pendingSecond } from './visual-track.mjs';
import { changeEventKind, hasTypeDataLoss } from './editor-state.mjs';

const side = $('side');
const kindLabels = {
  coarse: '阶段目标',
  fine: '动作与对象',
  error: '错误动作',
  qa: '用户问题',
  issue: '标注疑问',
};
const placeholders = {
  coarse: '例如，打开电池仓',
  fine: '例如，翻起仓盖',
  error: '例如，盖板方向拉反',
  qa: '例如，现在能拉出来吗？',
  issue: '例如，手遮住卡扣',
};
const choices = Object.entries(kinds);

export function sidebar(S, media, commit, onDraftChange, onNodeSaved, onLinkedRemoval) {
  let guides = false,
    page = null,
    visiblePrompts = [],
    filter = 'all',
    query = '',
    status = '',
    tools = false,
    scroll = 0,
    before = '',
    active = '',
    located = null,
    keyTime = 0,
    visualParent = '';
  const { reviewMode } = S;
  const events = () => S.doc.events;
  const dirty = () => !!page?.dirty || (!!S.edit && before !== JSON.stringify(S.edit));
  function markPage(dirty = true) {
    if (!page) return;
    page.dirty = dirty;
    $('pagePending').hidden = !dirty;
  }
  function markMode(key) {
    for (const b of $('workModes').querySelectorAll('[data-page]'))
      b.setAttribute('aria-pressed', String(b.dataset.page === key));
  }
  function openPage(key, options) {
    if (!leave()) return false;
    if ($('list')) scroll = $('list').scrollTop;
    page = options;
    markMode(key);
    side.innerHTML = `<div id="pagePending" hidden>有未保存的修改<button class="plain">放弃修改</button></div>
      <div id="deskBody"></div>`;
    $('deskBody').oninput = (ev) => {
      if (ev.target.id !== 'auditTabs') markPage();
    };
    $('pagePending').querySelector('button').onclick = () => {
      markPage(false);
      options.reset();
    };
    if (innerWidth <= 880) side.scrollIntoView({ block: 'nearest' });
    media.timeline();
    return true;
  }
  function leave(force = false) {
    if (!force && page?.dirty) {
      notify('请先在右侧保存或放弃修改');
      return false;
    }
    if (!force && dirty() && !confirm('放弃尚未保存的编辑？')) return false;
    if (page) markMode('list');
    page = null;
    if (S.edit?.kind === 'guide') media.stopGuide();
    S.edit = null;
    media.draw(null);
    return true;
  }
  function timeChange(t, force = false) {
    if (page) return page.tick?.(t);
    if (S.edit || !$('list')) return;
    // Several rows can start together. Keep the clicked row until the clock moves.
    if (located && located.time !== t) located = null;
    const hit = events().filter(
      (e) => e.start <= t && t < e.end && eventsAt(e).some((part) => part.start <= t && t < part.end)
    );
    const selected =
      hit.find((e) => e.kind === 'error') ||
      hit.find((e) => e.kind === 'qa') ||
      hit.find((e) => e.kind === 'fine') ||
      hit[0];
    const currentHint = visiblePrompts.find((w) => w.start <= t && t < w.end);
    const id =
      located?.id ??
      (guides
        ? currentHint?.id || ''
        : selected?.id || (filter === 'all' && currentHint ? 'prompt:' + currentHint.id : ''));
    if (active === id && !force) return;
    active = id;
    const list = $('list');
    for (const row of list.querySelectorAll('.item')) {
      const current = (guides ? row.dataset.guideId : row.dataset.id) === id;
      row.classList.toggle('current', current);
      if (current && S.followTree && !located) {
        const pane = list.getBoundingClientRect(),
          pos = row.getBoundingClientRect();
        if (pos.top < pane.top || pos.bottom > pane.bottom)
          list.scrollTop += pos.top - pane.top - (pane.height - pos.height) / 2;
      }
    }
  }
  function bindListRows() {
    const pane = $('list');
    located = null;
    for (const row of pane.querySelectorAll('.item')) {
      const id = row.dataset.guideId ?? row.dataset.id;
      const guideId = row.dataset.guideId ?? (id.startsWith('prompt:') ? id.slice(7) : null);
      const edit = () => (guideId != null ? editGuide(guideId) : select(id));
      row.setAttribute('aria-describedby', 'listHint');
      row.onclick = (event) => {
        if (event.detail > 1) return;
        const item =
          guideId != null
            ? visiblePrompts.find((w) => w.id === guideId)
            : events().find((e) => e.id === id);
        if (!item) return;
        located = { id, time: round(item.start) };
        media.seek(item.start);
      };
      row.ondblclick = edit;
      row.onkeydown = (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        if (!event.repeat) edit();
      };
    }
    pane.scrollTop = scroll;
    timeChange(media.now(), true);
  }
  function list() {
    if (page) markMode('list');
    page = null;
    if (S.edit?.kind === 'guide') media.stopGuide();
    S.edit = null;
    media.draw(null);
    const prompts = (visiblePrompts = guideRows(S.doc)),
      unreviewed = prompts.filter((w) => !reviewedGuide(S.doc, w) || promptIssues(w).length);
    const count = (k) => events().filter((e) => k === 'all' || k === e.kind).length;
    const tabs = [['all', '全部'], ...choices.filter(([k]) => k !== 'issue' || count(k))];
    if (!tabs.some(([k]) => k === filter)) filter = 'all';
    side.innerHTML = `<div class="head"><div class="flex">
      <div class="row"><h2>标注列表</h2><span class="count">${guides ? prompts.length : events().length + prompts.length}</span></div>
      <small id="listHint">单击定位，双击编辑</small></div>
      <button id="search" class="mini" title="搜索与筛选" aria-label="搜索与筛选">${icon('search')}</button>
      <button id="filter" class="mini" title="按标注状态筛选" aria-label="按标注状态筛选">${icon('filter')}</button></div>
      ${reviewMode ? `<div class="guideBar"><button id="guideMode" aria-pressed="${guides}" title="独立标注正常操作和纠错提示">${icon('locate', 16)}多模态提示 <b>${prompts.length}</b>${unreviewed.length ? '<small>' + unreviewed.length + ' 待审</small>' : ''}</button><button id="addGuide" title="按 M 标注当前时段的提示" aria-label="新增多模态提示">${icon('plus', 16)}提示</button></div>` : ''}
      <div id="filtertools" ${tools ? '' : 'hidden'}><input id="query" placeholder="搜索动作或证据" value="${esc(query)}">
      <select aria-label="标注状态" id="status">${opts(
        [
          ['', '全部状态'],
          ['pending', '待确认'],
          ['done', '已确认'],
        ],
        status
      )}</select></div>
      <div class="filters">${tabs.map(([k, label]) => `<button data-tab="${k}" class="${!guides && k === filter ? 'selected' : ''}">${label}</button>`).join('')}
        ${reviewMode ? '' : `<button id="guideMode" class="${guides ? 'selected' : ''}" aria-pressed="${guides}" title="多模态提示">提示</button>`}</div>
      <div id="list"></div>
      <div class="foot listActions"><button id="new" class="primary">${icon('plus', 16)}新增标注</button>
        ${reviewMode ? '' : `<button id="addGuide" title="新增多模态提示（M）" ${guides ? 'hidden' : ''}>${icon('locate', 15)}提示</button>`}
        <button id="report" class="danger" title="标注操作报错（E）">${icon('flag', 15)}${reviewMode ? '操作报错' : '报错'}</button></div>`;
    function show() {
      if (guides) {
        $('list').innerHTML = guideList(S.doc, query, status);
        bindListRows();
        return;
      }
      const hints = prompts.map((w) => ({
        id: 'prompt:' + w.id,
        kind: 'guide',
        start: w.start,
        end: w.end,
        label: promptLabel(w),
        evidence: modeLabel(w),
        correction: w.voiceText,
        reviewed: reviewedGuide(S.doc, w) && !promptIssues(w).length,
      }));
      const rows = order([...events(), ...hints]).filter(
        (e) =>
          (filter === 'all' || e.kind === filter) &&
          (!status || e.reviewed === (status === 'done')) &&
          [e.label, e.evidence, e.correction].join(' ').toLowerCase().includes(query.toLowerCase())
      );
      $('list').innerHTML =
        rows
          .map(
            (e) => `<button class="item ${e.kind}" data-id="${esc(e.id)}" title="${esc(e.evidence)}">
        <span class="chip">${e.kind === 'guide' ? '提示' : kinds[e.kind]}</span>
        <span class="flex"><strong>${esc(e.label)}</strong><time>${time(e.start)} – ${time(e.end)}</time>${e.kind === 'guide' ? '<small class="combinedModes">' + esc(e.evidence) + '</small>' : ''}</span>
        <span class="chev ${e.reviewed ? 'verified' : ''}" aria-label="${e.reviewed ? '已确认' : '待确认'}">${icon(e.reviewed ? 'check' : 'chev', 16)}</span></button>`
          )
          .join('') ||
        `<div class="empty">${icon('mark', 26)}<p>${events().length ? '没有匹配的标注' : '按 I 和 O 选好时段，再新增标注'}</p></div>`;
      bindListRows();
    }
    show();
    click('guideMode', () => {
      guides = !guides;
      filter = 'all';
      scroll = 0;
      query = status = '';
      list();
    });
    click('addGuide', () => editGuide());
    bind(side, '[data-tab]', (el) => {
      guides = false;
      scroll = 0;
      filter = el.dataset.tab;
      list();
    });
    click('search', () => {
      tools = !tools;
      if (!tools) {
        query = '';
        status = '';
      }
      list();
      if (tools) $('query').focus();
    });
    click('filter', () => {
      tools = true;
      list();
      $('status').focus();
      $('status').showPicker?.();
    });
    $('query').oninput = (e) => {
      query = e.target.value;
      scroll = 0;
      show();
    };
    $('status').onchange = (e) => {
      status = e.target.value;
      scroll = 0;
      show();
    };
    if (guides) $('new').innerHTML = icon('plus') + '新增提示';
    else if (!reviewMode && filter !== 'all') {
      $('new').innerHTML = icon('plus', 16) + '新增' + kinds[filter];
      $('report').hidden = filter === 'error';
    }
    click('new', () =>
      guides ? editGuide() : add(filter === 'all' ? (count('coarse') ? 'fine' : 'coarse') : filter)
    );
    click('report', () => add('error'));
    media.timeline();
  }
  function editGuide(id, recovered) {
    if (!leave()) return;
    const e = recovered || newOrExisting(S, media, id);
    if ($('list')) scroll = $('list').scrollTop;
    guides = true;
    query = status = '';
    S.edit = e;
    before = JSON.stringify(e);
    media.pause();
    guideEditor({ S, media, leave, list, commit, onChange: onDraftChange, selectVisual });
    media.timeline();
    media.seek(e.cue ? e.frame : e.start);
    if (innerWidth <= 880) side.scrollIntoView({ block: 'nearest' });
  }
  function setType(e, kind) {
    changeEventKind(e, kind);
    if (kind === 'error') {
      e.category = '其他';
      e.until = Math.min(S.doc.video.duration, round(e.end + 2));
      e.parent =
        events().find((x) => x.kind === 'fine' && x.start <= e.start && x.end >= e.start)?.id || '';
    }
    if (kind === 'fine')
      e.parent =
        events().find((x) => x.kind === 'coarse' && x.start <= e.start && x.end >= e.end)?.id || '';
  }
  function start(e) {
    guides = false;
    if ($('list')) scroll = $('list').scrollTop;
    S.edit = e;
    before = JSON.stringify(e);
    media.pause();
    editor();
    media.timeline();
    if (innerWidth <= 880) side.scrollIntoView({ block: 'nearest' });
  }
  function select(id) {
    const e = events().find((x) => x.id === id);
    if (!e || !leave()) return;
    start(structuredClone(e));
    media.seek(e.kind === 'error' ? e.end : e.start);
  }
  function selectVisual(id, at, parent) {
    if (S.edit?.kind === 'visual' && S.edit.id === id) return focusKey(at);
    const w = S.doc.windows?.find((row) => row.id === id && row.action === 'guide');
    if (!w || !leave()) return;
    visualParent =
      parent || w.targets?.find((id) => events().some((e) => e.id === id && e.kind === 'fine')) || '';
    if (!visualSeconds(w.start, w.end).length) return notify('请选择不超过 5000 秒的有效时段');
    keyTime = at ?? pendingSecond(w) ?? w.start;
    start(structuredClone({ ...w, kind: 'visual', cueTrack: visualFrames(w) }));
    media.seek(keyTime);
  }
  function addVisual(step) {
    if (dirty() || !events().some((e) => e.id === step.id)) return notify('请先保存当前细标');
    const [a, b] = S.range;
    const useRange = a >= step.start && b <= step.end && a < b;
    modal(
      '新建逐秒视觉标注',
      `<div class="row">
      <label class="flex">开始（秒）<input id="visualStart" type="number" step=".001" min="${step.start}" max="${step.end}" value="${useRange ? a : step.start}"></label>
      <label class="flex">结束（秒）<input id="visualEnd" type="number" step=".001" min="${step.start}" max="${step.end}" value="${useRange ? b : step.end}"></label></div>
      <button class="primary" id="createVisual">开始标注</button>`
    );
    click('createVisual', () => {
      const startAt = round($('visualStart').valueAsNumber);
      const endAt = round($('visualEnd').valueAsNumber);
      if (
        !between(startAt, step.start, step.end) ||
        !between(endAt, step.start, step.end) ||
        startAt >= endAt ||
        endAt - startAt > 5000
      )
        return notify('请选择细标范围内的有效时段（最长 5000 秒）');
      $('dialog').close();
      visualParent = step.id;
      keyTime = startAt;
      start({
        kind: 'visual',
        visualOnly: true,
        action: 'guide',
        id: uid(),
        targets: [step.id],
        start: startAt,
        end: endAt,
        modes: [],
        cueTrack: [],
        visualReviewed: false,
      });
      before = '';
      media.seek(keyTime);
    });
  }
  function focusKey(at) {
    const w = S.edit;
    if (!between(at, w.start, w.end) || at === w.end) return notify('请选择指导窗口内的时间');
    if (!visualSeconds(w.start, w.end).includes(at) && !w.cueTrack.some((r) => r.time === at))
      return notify('请从逐秒列表选择要标注的画面');
    keyTime = at;
    media.draw(null);
    media.seek(at);
    visualEditor();
  }
  function changeKey(cue, remove = false) {
    const w = S.edit;
    w.cueTrack = w.cueTrack.filter((row) => row.time !== keyTime);
    if (!remove) w.cueTrack.push({ time: keyTime, cue });
    w.cueTrack.sort((a, b) => a.time - b.time);
    w.visualReviewed = false;
    if (!remove) {
      const next = pendingSecond(w, keyTime);
      if (next != null) return (focusKey(next), media.timeline());
    }
    media.seek(keyTime);
    visualEditor();
    media.timeline();
  }
  function saveVisual(reviewed) {
    if (media.isDrawing()) return notify('请先完成画面标记或退出绘制');
    const { kind, ...w } = structuredClone(S.edit);
    const first = w.cueTrack.find((row) => row.cue);
    const pending = pendingSecond(w);
    if (reviewed && pending != null) {
      focusKey(pending);
      return notify('请标完每一秒，或将该秒标记为不可见');
    }
    w.cue = first?.cue;
    w.frame = first?.time ?? null;
    w.visualReviewed = reviewed;
    const previous = S.doc.windows?.find((row) => row.id === w.id);
    const changed = !previous || JSON.stringify(w.cueTrack) !== JSON.stringify(visualFrames(previous));
    if (!first || changed) delete w.displayEnd;
    if (!w.visualOnly && !w.cueTrack.length) delete w.cueTrack;
    if (first) delete w.textOnlyReason;
    if (!w.visualOnly && changed) w.promptDraft = true;
    const types = visualFrames(w).flatMap((row) => (row.cue ? [row.cue.type] : []));
    w.modes = [...new Set([...(w.modes || []).filter((m) => m === 'text' || m === 'voice'), ...types])];
    if (!w.visualOnly && !w.modes.length) w.modes = ['text'];
    if (!w.modes.length) delete w.preferred;
    else if (changed || !w.preferred) w.preferred = modeLabel(w).replaceAll(' + ', '＋');
    if (changed) {
      delete w.area;
      delete w.cueRating;
    }
    if (!w.cue) delete w.direction;
    const next = previous
      ? S.doc.windows.map((row) => (row.id === w.id ? w : row))
      : [...(S.doc.windows || []), w];
    const problem = flowProblems({ ...S.doc, windows: next })[0];
    if (problem) return notify(problem.msg);
    leave(true);
    commit((doc) => {
      doc.windows = next;
      const rev = doc.astra?.reviews?.['guidance:' + w.id];
      if (changed && rev && rev.status !== '需修订') rev.status = '待审';
      if (doc.astra)
        (doc.astra.history ??= []).push({
          time: new Date().toISOString(),
          author: doc.author,
          key: 'visual:' + w.id,
          status: reviewed ? '已复核' : '待复核',
          note: '逐秒视觉标注',
        });
    });
    if (w.cueTrack || w.visualOnly) selectVisual(w.id, keyTime, visualParent);
  }
  function visualEditor() {
    const w = S.edit;
    const row = w.cueTrack.find((r) => r.time === keyTime);
    const label = (key) =>
      !key ? '待标注' : { point: '点', box: '矩形框', arrow: '箭头' }[key.cue?.type] || '不可见';
    const keys = new Map(w.cueTrack.map((key) => [key.time, key]));
    const times = visualSeconds(w.start, w.end);
    const grid = new Set(times);
    const legacy = [...keys.keys()].filter((t) => !grid.has(t));
    const onGrid = grid.has(keyTime);
    const targets = (w.targets || []).flatMap((id) =>
      events().filter((e) => e.id === id && e.kind === 'fine')
    );
    const saved = S.doc.windows?.some((row) => row.id === w.id);
    side.innerHTML = `<div class="head"><button class="mini" id="back" aria-label="返回列表">${icon('back')}</button><h2>编辑标注</h2><span class="meta">${w.visualReviewed ? (reviewMode ? '已复核' : '已完成') : '待完成'}</span></div>
      <div class="editor"><h3>逐秒视觉标注</h3>
      ${w.visualOnly ? '' : '<button id="backToGuide">编辑多模态提示</button>'}
      ${targets.length ? `<div class="visualLinks">${targets.map((step) => `<button data-visual-parent="${esc(step.id)}">${esc(step.label)}</button>`).join('')}</div>` : ''}
      ${w.correction ? `<p>${esc(w.correction)}</p>` : ''}
      <p class="visualInfo">${time(w.start)} 至 ${time(w.end)} · ${times.filter((t) => keys.has(t)).length}/${times.length} 秒已标<br>当前 ${time(keyTime)} · ${label(row)}</p>
      <small>每秒单独核对。目标被遮挡或离开画面时选“不可见”。</small>
      <div class="minirow">${onGrid ? `<button id="drawVisualPoint">${icon('dot', 15)}标点</button><button id="drawVisualBox">${icon('locate', 15)}画框</button>${w.visualOnly ? '' : '<button id="drawVisualArrow">箭头</button>'}<button id="hideVisualKey">不可见</button>` : '<small>旧稿位置，仅在原时刻预览。</small>'}
        ${row ? `<button id="removeVisualKey" class="mini" title="删除本次标记" aria-label="删除本次标记">${icon('trash', 15)}</button>` : ''}</div>
      ${legacy.length ? `<details><summary>旧稿原始位置（${legacy.length}）</summary>${legacy.map((at) => `<button data-key="${at}">${time(at)} · ${label(keys.get(at))}</button>`).join('')}</details>` : ''}
      <div class="visualKeys">${times.map((at) => `<button data-key="${at}" aria-pressed="${at === keyTime}"><span>${time(at)}</span><span>${label(keys.get(at))}</span></button>`).join('')}</div></div>
      <div class="foot">${w.visualOnly && saved ? `<button id="deleteVisual" class="mini" title="删除视觉标注" aria-label="删除视觉标注">${icon('trash')}</button>` : ''}<button id="saveVisual">保存草稿</button><button class="primary" id="reviewVisual">${icon('check')}${reviewMode ? '确认复核' : '保存标注'}</button></div>`;
    click('back', () => {
      if (visualParent) select(visualParent);
      else if (leave()) list();
    });
    bind(side, '[data-visual-parent]', (el) => select(el.dataset.visualParent));
    if ($('backToGuide')) click('backToGuide', () => editGuide(w.id));
    bind(side, '[data-key]', (el) => focusKey(+el.dataset.key));
    if ($('drawVisualArrow')) click('drawVisualArrow', () => media.draw('arrow', keyTime));
    if (onGrid) {
      click('drawVisualPoint', () => media.draw('point', keyTime));
      click('drawVisualBox', () => media.draw('box', keyTime));
      click('hideVisualKey', () => {
        media.draw(null);
        changeKey(null);
      });
    }
    if (row)
      click('removeVisualKey', () => {
        media.draw(null);
        changeKey(null, true);
        if (!onGrid) focusKey(pendingSecond(w) ?? w.start);
      });
    click('saveVisual', () => saveVisual(false));
    click('reviewVisual', () => saveVisual(true));
    if ($('deleteVisual'))
      click('deleteVisual', () => {
        if (!confirm('删除这条视觉标注？可以用撤销恢复。')) return;
        leave(true);
        commit((doc) => (doc.windows = doc.windows.filter((row) => row.id !== w.id)));
        if (visualParent) select(visualParent);
      });
    side.querySelector('[data-key][aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }
  function add(kind, parentId) {
    if (!leave()) return;
    const at = media.now(),
      d = S.doc.video.duration;
    const a =
      S.range[0] ??
      Math.max(
        0,
        round(Math.min(S.range[1] ?? at, d) - (S.range[1] != null || kind === 'error' ? 2 : 0))
      );
    const b =
      S.range[1] ?? Math.min(d, round(S.range[0] != null ? a + 2 : kind === 'error' ? at : at + 2));
    const end = b > a ? b : Math.min(d, round(a + 1));
    const e = {
      id: uid(),
      start: a < end ? a : Math.max(0, round(end - 1)),
      end,
      label: '',
      evidence: '',
      source: '人工',
      reviewed: false,
    };
    setType(e, kind);
    const parent = events().find((x) => x.id === parentId && x.kind === 'coarse');
    if (kind === 'fine' && parent && parent.start <= e.start && e.start < parent.end) {
      if (S.range[1] == null) e.end = Math.min(e.end, parent.end);
      if (e.end <= parent.end) e.parent = parent.id;
    }
    start(e);
    $('label').focus();
  }
  function mark(i) {
    const t = media.now();
    if (S.edit?.kind === 'visual') {
      const { start, end } = S.edit;
      const grid = visualSeconds(start, end);
      return focusKey(grid[Math.min(grid.length - 1, Math.max(0, Math.round(t - start)))]);
    }
    if (S.edit) {
      const el = $(i ? 'end' : 'start');
      el.value = t;
      el.dispatchEvent(new Event('input'));
      return;
    }
    S.range[i] = t;
    if (S.range[0] != null && S.range[1] != null && S.range[1] <= S.range[0]) S.range[1 - i] = null;
    media.range();
  }
  function editor() {
    if (S.edit.kind === 'visual') return visualEditor();
    const e = S.edit,
      old = events().find((v) => v.id === e.id),
      k = e.kind;
    const error = k === 'error',
      qa = k === 'qa',
      fine = k === 'fine';
    const visuals = fine
      ? (S.doc.windows || []).filter((w) => isVisualWindow(w) && w.targets?.includes(e.id))
      : [];
    const parents = order(
      events().filter((v) => v.id !== e.id && v.kind === (fine ? 'coarse' : 'fine'))
    );
    const field = (key, name, placeholder) =>
      `<label>${name}<textarea id="${key}" maxlength="1200" placeholder="${placeholder}">${esc(e[key])}</textarea></label>`;
    const stamp = (
      key,
      title
    ) => `<label>${title}<div class="field"><input id="${key}" type="number" step="0.001" min="0" max="${S.doc.video.duration}" value="${e[key]}">
      <button class="mini" data-stamp="${key}" title="使用当前播放时间" aria-label="将${title}设为当前时间">${icon('in', 15)}</button></div></label>`;
    const settings = fine || k === 'coarse' ? `<details class="nodeProperties">
      <summary>节点属性 · 生效时间与条件</summary>
      <label>首次可知（秒）<input id="from" type="number" min="0" max="${S.doc.video.duration}" step=".001" value="${esc(e.from ?? 0)}"></label>
      <label><input id="needsDialogue" type="checkbox" ${e.needsDialogue ? 'checked' : ''}> 仅对话组可见</label>
      ${fine ? `<label><input id="optional" type="checkbox" ${e.optional ? 'checked' : ''}> 备选步骤，不单独要求完成</label>` : ''}
      ${S.doc.sourceRecord ? `<label>原始证据编号（逗号分隔）<input id="sourceRefs" value="${esc((e.sourceIds || []).join(', '))}"></label>` : ''}
    </details>` : '';
    const link = `<label>${fine ? '所属阶段' : qa ? '问答后接续的动作（可选）' : '目标细动作'}<select id="parent">${opts([['', '暂未关联'], ...parents.map((v) => [v.id, v.label + ' · ' + v.start + 's'])], e.parent)}</select></label>`;
    side.innerHTML = `<div class="head"><button class="mini" id="back" aria-label="返回列表">${icon('back')}</button><h2>${old ? '编辑标注' : '新增标注'}</h2><span class="meta">${esc(e.source)}${reviewMode ? ' · ' + (e.reviewed ? '已确认' : '待复核') : ''}</span></div>
      <div class="editor">
        <div class="modes">${choices.map(([key, title]) => `<button data-kind="${key}" class="${key} ${key === k ? 'active' : ''}">${title}</button>`).join('')}</div>
        <div class="row">${stamp('start', '开始（秒）') + stamp('end', '结束（秒）')}</div>
        <label>${kindLabels[k]}<input id="label" maxlength="160" placeholder="${placeholders[k]}" value="${esc(e.label)}"></label>
        ${fine || k === 'coarse' ? `<label>完成标准<input id="criterion" maxlength="300" placeholder="什么结果出现才算完成？" value="${esc(e.criterion)}"></label>` : ''}
        ${
          fine && !e.parts?.length
            ? `<label>动作结束时的结果<select id="result">${opts(
                [
                  ['pending', reviewMode ? '待核验' : '暂不确定'],
                  ['done', '已完成，有可见证据'],
                  ['invalid', '结果失效'],
                ],
                e.result || 'pending'
              )}</select></label>`
            : ''
        }
        ${fine && reviewMode ? `<p class="footnote">动作结果与标注审核是两种状态。结果在动作结束后生效，左侧圆点显示当前播放时刻的动作状态。手动记录可覆盖同一时刻的结果。${e.parts?.length ? '此动作包含多个片段，请在“标注质检 → 状态记录”中记录核验结果。' : ''}</p><button id="resultAt">查看动作结束时状态</button>` : ''}
        ${
          error
            ? `<label>错误类别<select id="category">${opts(
                categories.map((c) => [c, c]),
                e.category
              )}</select></label>`
            : ''
        }
        ${fine || error || qa ? link : ''}
        ${field('evidence', qa ? '用户原话与上下文' : k === 'issue' ? '问题依据与处理结论' : error ? '错误依据' : '可见结果与证据', '写出能在画面或原声中复核的事实')}
        ${
          fine
            ? `<section class="visualLinks"><div class="row"><h3 class="flex">视觉标注</h3><button id="newVisual">${icon('plus', 15)}逐秒视觉标注</button></div>
          ${visuals.map((w) => `<button class="visualLink" data-linked-visual="${esc(w.id)}"><span>${time(w.start)}–${time(w.end)}</span><small>${w.visualReviewed ? (reviewMode ? '已复核' : '已完成') : '待完成'}</small></button>`).join('')}</section>`
            : ''
        }
        ${settings}
        ${error || qa ? field('correction', qa ? '预期回答' : '纠正提示语', '一句话说清接下来怎么做') : ''}
        ${
          error
            ? `<div class="panel">
          <h3>多模态提示</h3><small>在关联细标中逐秒标记目标位置。旧图示仅在原错误结束帧显示。</small>
          ${e.cue ? '<button id="clear">清除原图示</button>' : ''}
          ${
            e.cue
              ? `<small>${{ point: '点', arrow: '箭头', box: '框' }[e.cue.type]}　(${e.cue.x}, ${e.cue.y})${e.cue.type !== 'point' ? ` → (${e.cue.x2}, ${e.cue.y2})` : ''}</small>
              <div class="row"><label>颜色<input type="color" id="cueColor" value="${esc(e.cue.color || '#e5483f')}"></label>
              ${e.cue.type === 'point' ? `<label>半径 / 帧宽<input id="cueRadius" type="number" step="0.001" min="0.001" max="0.1" value="${e.cue.radius || 0.016}"></label>` : `<label>线宽<input type="number" min="1" max="20" id="cueWidth" value="${e.cue.width || 5}"></label>`}</div>
              ${
                e.cue.type === 'arrow'
                  ? `<label>箭头用途<select id="cueRole">${opts(
                      [
                        ['movement', '表示移动方向'],
                        ['locate', '只定位部件，动作由文字说明'],
                      ],
                      e.cue.role || 'movement'
                    )}</select></label>`
                  : ''
              }`
              : `<label>仅用文字的原因<input id="textOnlyReason" placeholder="如，部件被遮挡" value="${esc(e.textOnlyReason)}"></label>`
          }
          <div class="row">${stamp('until', '提示结束（秒）')}<button id="preview">${icon('play', 14)}定位预览</button></div>
          <button id="speak">${icon('volume', 16)}试听纠正语</button>
          <label><input id="skipWindow" type="checkbox" ${e.skipWindow ? 'checked' : ''}> 只保留候选，不自动计为指导窗口</label>
          ${
            e.cue && (reviewMode || e.cueRating === 'misleading')
              ? `<label>图文与仅文字相比<select id="cueRating">${opts(
                  [
                    ['', '未评估'],
                    ['helpful', '更容易定位或辨明方向'],
                    ['neutral', '没有额外帮助'],
                    ['misleading', '指错位置或有遮挡'],
                    ['uncertain', '无法判断'],
                  ],
                  e.cueRating
                )}</select></label>
          <small>在画面右上切换仅看文字和显示图示，按实际观感记录。</small>`
              : ''
          }
        </div>`
            : ''
        }
        <p class="footnote" ${reviewMode ? '' : 'hidden'}>${k === 'issue' ? '写明结论后点确认，未解决的疑问会阻止验收。' : '“确认标注”表示已复核内容，不会自动把动作记为完成。保存草稿（或改为待复核）会保存当前修改并取消审核确认。'}</p>
        ${reviewMode && e.sourceIds?.length ? `<p class="footnote">原始事件 #${esc(e.sourceIds.join('、#'))} · 原片偏移 +${S.doc.video.offset} s</p>` : ''}
      </div>
      <div class="foot">${old ? `<button id="remove" class="mini" title="删除标注" aria-label="删除标注">${icon('trash')}</button>` : ''}<button id="save">${reviewMode && e.reviewed ? '改为待复核' : '保存草稿'}</button><button class="primary" id="confirm">${icon('check')}${reviewMode ? '确认标注' : '保存标注'}</button></div>`;
    if ($('resultAt'))
      click('resultAt', () => {
        if (!between(e.end, 0, S.doc.video.duration)) return notify('请先填写有效的结束时间');
        media.seek(e.end);
        onDraftChange();
        const preview = { ...S.doc, events: [...S.doc.events.filter((x) => x.id !== e.id), e] };
        const phase = stateAt(preview, e.end, S.showHistory).phase.get(e.id);
        notify(
          '结束时动作状态 · ' + phaseNames[phase] + '　审核 · ' + (e.reviewed ? '已确认' : '待复核')
        );
      });
    if (fine) {
      click('newVisual', () => addVisual(e));
      bind(side, '[data-linked-visual]', (el) => selectVisual(el.dataset.linkedVisual, undefined, e.id));
    }
    for (const key of ['needsDialogue', 'optional']) {
      const field = $(key);
      if (field) field.onchange = () => {
        e[key] = field.checked;
        onDraftChange();
      };
    }
    if ($('sourceRefs')) $('sourceRefs').oninput = (ev) => {
      e.sourceIds = ev.target.value.split(/[,，\s]+/).filter(Boolean).map(Number);
    };
    for (const key of [
      'from',
      'label',
      'criterion',
      'result',
      'evidence',
      'parent',
      'category',
      'correction',
      'textOnlyReason',
      'cueRating',
      'start',
      'end',
      'until',
    ]) {
      const el = $(key);
      if (!el) continue;
      el.oninput = () => {
        e[key] = el.type === 'number' ? round(el.valueAsNumber) : el.value;
        if (e.cueRating && ['end', 'correction', 'until'].includes(key)) {
          delete e.cueRating;
          if ($('cueRating')) $('cueRating').value = '';
        }
        media.overlay();
        onDraftChange();
      };
    }
    bind(side, '[data-stamp]', (el) => {
      const f = $(el.dataset.stamp);
      f.value = media.now();
      f.dispatchEvent(new Event('input'));
    });
    bind(side, '[data-kind]', (b) => {
      if (b.dataset.kind === k) return;
      if (
        hasTypeDataLoss(e, b.dataset.kind) &&
        !confirm('切换类型会清除不适用于新类型的完成标准、前置、状态记录或提示内容，继续吗？')
      )
        return;
      setType(e, b.dataset.kind);
      media.draw(null);
      editor();
      onDraftChange();
    });
    if (error) {
      $('skipWindow').onchange = () => (e.skipWindow = $('skipWindow').checked);
      for (const [field, key] of Object.entries({
        cueWidth: 'width',
        cueRadius: 'radius',
        cueColor: 'color',
        cueRole: 'role',
      })) {
        const input = $(field);
        if (!input) continue;
        input.oninput = () => {
          e.cue[key] = input.type === 'number' ? input.valueAsNumber : input.value;
          delete e.cueRating;
          $('cueRating').value = '';
          media.overlay();
        };
      }
      if ($('clear'))
        click('clear', () => {
          delete e.cue;
          delete e.cueRating;
          media.draw(null);
          redraw();
        });
      click('preview', () => {
        media.draw(null);
        media.seek(e.end);
        $('viewer').scrollIntoView({ block: 'nearest' });
      });
      click('speak', () => {
        media.speak(e.correction);
      });
    }
    click('back', () => {
      if (leave()) list();
    });
    if (old)
      click('remove', () => {
        try {
          if (linkedGuidance(S.doc, e.id).length) return onLinkedRemoval(e.id);
          const { next, impact } = planRemoval(S.doc, e.id);
          if (!confirm('删除「' + old.label + '」？' + (impact ? impact + '。' : '') + '可撤销。')) return;
          leave(true);
          commit((doc) => Object.assign(doc, next));
        } catch (error) {
          notify(error.message);
        }
      });
    click('save', () => save(false));
    click('confirm', () => save(true));
  }
  function redraw() {
    const top = side.querySelector('.editor').scrollTop;
    editor();
    side.querySelector('.editor').scrollTop = top;
    media.overlay();
  }
  function save(reviewed) {
    const e = structuredClone(S.edit);
    const d = S.doc.video.duration;
    if (!e.label.trim()) return notify('请填写名称');
    if (!between(e.start, 0, d) || !between(e.end, 0, d) || e.end <= e.start)
      return notify('时段需要在视频内，结束晚于开始');
    if (e.kind === 'error' && (!between(e.until, e.end, d) || (e.cue && !validCue(e.cue))))
      return notify('请检查提示坐标和结束时间');
    if (media.isDrawing()) return notify('请完成画面标记或退出绘制');
    e.label = e.label.trim();
    e.reviewed = reviewed;
    const old = events().find((x) => x.id === e.id);
    if (S.doc.sourceRecord && (e.kind === 'fine' || e.kind === 'coarse') && e.sourceIds) {
      const ids = new Set(S.doc.sourceRecord.events.map((x) => x.id));
      if (e.sourceIds.some((id) => !ids.has(id)) || new Set(e.sourceIds).size !== e.sourceIds.length)
        return notify('原始证据编号不存在或重复');
    }
    const changed = { ...S.doc, events: [...events().filter((x) => x.id !== e.id), e] };
    if (e.parts?.length === 1) {
      e.parts[0].start = e.start;
      e.parts[0].end = e.end;
    }
    const problems = flowProblems(changed);
    if (problems.length) return notify(problems[0].msg);
    if (old && old.kind !== e.kind && events().some((x) => x.parent === e.id))
      return notify('请先调整引用此项的标注');
    if (
      old &&
      e.cue &&
      old.end !== e.end &&
      JSON.stringify(old.cue) === JSON.stringify(e.cue) &&
      !confirm('目标帧有变化，已核对提示位置仍准确吗？')
    )
      return;
    if (reviewed) {
      const problem = issues({ ...S.doc, events: [...events().filter((x) => x.id !== e.id), e] }).find(
        (x) => x.id === e.id
      );
      if (problem) return notify(problem.msg);
    }
    if (dirty() && old) e.edited = true;
    if (e.cue) delete e.textOnlyReason;
    leave(true);
    S.range = [];
    if (filter !== 'all' && filter !== e.kind) filter = 'all';
    commit((doc) => {
      doc.events = order([...doc.events.filter((x) => x.id !== e.id), e]);
    });
    if (e.kind === 'coarse' || e.kind === 'fine') onNodeSaved(e);
  }
  function reset() {
    guides = false;
    scroll = 0;
    filter = 'all';
    status = '';
    query = '';
    tools = false;
    list();
  }
  // A recovery draft belongs to one saved revision. It is never committed by
  // restoring it and is not included in progress, exports or review history.
  function pageFields() {
    const fields = new Map();
    for (const el of side.querySelectorAll('.deskScroll input, .deskScroll textarea, .deskScroll select')) {
      if (el.type === 'search' || el.closest('#ruleRoot')) continue;
      const key = el.id || (el.type === 'checkbox' && JSON.stringify([el.className, el.value]));
      if (key) fields.set(key, el);
    }
    return fields;
  }
  function recoveryDraft() {
    if (!dirty()) return;
    const revision = S.doc.revision;
    if (S.edit) return { revision, edit: S.edit };
    const fields = Array.from(pageFields(), ([key, el]) =>
      [key, el.type === 'checkbox' ? el.checked : el.value]);
    return { revision, fields, rule: page?.currentRule?.() };
  }
  function recoverDraft(draft, place) {
    if (!draft || draft.revision !== S.doc.revision) return false;
    if (page && Array.isArray(draft.fields)) {
      const controls = pageFields();
      if (draft.fields.some(([key]) => !controls.has(key))) return false;
      for (const [key, value] of draft.fields) {
        const el = controls.get(key);
        if (el.type === 'checkbox') el.checked = value;
        else el.value = value;
      }
      if (draft.rule) page.restoreRule?.(draft.rule);
      $('au_action')?.onchange();
      for (const list of side.querySelectorAll('.proofList')) list.onchange();
      markPage();
    } else if (!page && draft.edit?.id === place.id && draft.edit?.kind === place.kind) {
      const item = draft.edit;
      if (!item) return false;
      if (item.kind === 'guide') editGuide(item.id, item);
      else {
        if (item.kind === 'visual') {
          keyTime = place.keyTime;
          visualParent = place.visualParent;
        }
        start(item);
      }
      before = '';
    } else return false;
    notify('已恢复上次未保存的编辑，请核对后保存');
    return true;
  }
  function location() {
    const { kind, id } = S.edit || {};
    return {
      guides, filter, status, query, tools, kind, id,
      scroll: $('list')?.scrollTop ?? scroll,
      ...(kind === 'visual' ? { keyTime, visualParent } : {}),
    };
  }
  function resume(place) {
    guides = !!place.guides;
    filter = place.filter || 'all';
    status = place.status || '';
    query = typeof place.query === 'string' ? place.query : '';
    tools = !!place.tools;
    scroll = Number(place.scroll) || 0;
    list();
    const { id, kind } = place;
    if (!id) return;
    if (kind === 'visual') {
      const w = S.doc.windows?.find((x) => x.id === id && x.action === 'guide');
      if (!w) return;
      const time = visualSeconds(w.start, w.end).includes(place.keyTime) ? place.keyTime : undefined;
      selectVisual(id, time, place.visualParent);
    } else if (kind === 'guide') {
      if (guideRows(S.doc).some((w) => w.id === id)) editGuide(id);
    } else if (events().some((e) => e.kind === kind && e.id === id)) select(id);
  }
  return {
    location,
    resume,
    recoveryDraft,
    recoverDraft,
    openPage,
    markPage,
    inPage: () => !!page,
    focusRule: (row) => page?.focusRule?.(row),
    afterCommit() {
      if (!page) return list();
      const offset = side.querySelector('.deskScroll')?.scrollTop ?? 0;
      markPage(false);
      page.refresh();
      const scrollArea = side.querySelector('.deskScroll');
      if (scrollArea) scrollArea.scrollTop = offset;
      media.timeline();
    },
    reset,
    list,
    select,
    editGuide,
    selectVisual,
    add,
    leave,
    dirty,
    mark,
    timeChange,
    drawn(c) {
      if (S.edit?.kind !== 'visual') return;
      const cue = {
        ...c,
        color: '#e5483f',
        ...(c.type === 'point' ? { radius: 0.016 } : { width: 5 }),
        ...(c.type === 'arrow' ? { role: 'movement' } : {}),
      };
      changeKey(cue);
    },
  };
}
