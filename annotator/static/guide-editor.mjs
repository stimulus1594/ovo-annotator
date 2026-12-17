import { $, esc, bind, click, icon, opts, notify } from './ui.mjs';
import { between, time } from './core.mjs';
import { stepsOf, modalities } from './behavior.mjs';
import {
  visualModes,
  guideRows,
  makeGuide,
  promptIssues,
  editGuidance,
  modeLabel,
  promptLabel,
  reviewedGuide,
} from './guidance.mjs';

const enabled = (on) => (on ? 'checked' : '');
const guideAt = (doc, t) => guideRows(doc).find((w) => w.start <= t && t < w.end);
const parts = (arr) => arr.map((x) => modalities[x]).join('＋');

export function guideList(doc, query, status) {
  const windows = guideRows(doc).filter(
    (w) =>
      (!status || reviewedGuide(doc, w) === (status === 'done')) &&
      [
        w.correction,
        w.voiceText,
        w.reason,
        w.preferred,
        modeLabel(w),
        ...stepsOf(doc)
          .filter((s) => w.targets?.includes(s.id))
          .map((x) => x.label),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase())
  );
  return (
    windows
      .map((w) => {
        const missing = promptIssues(w),
          approved = reviewedGuide(doc, w) && !missing.length;
        return `<button class="item guideItem" data-guide-id="${esc(w.id)}" title="${esc(promptLabel(w))}">
  <span class="flex"><span class="guideInfo"><b>${esc(modeLabel(w))}</b><small class="${approved ? 'ok' : ''}">${missing.length ? '缺' + esc(missing[0]) : approved ? '已确认' : '待复核'}</small></span>
  <strong>${esc(promptLabel(w))}</strong><time>${time(w.start)} – ${time(w.end)}</time></span>${icon('chev', 15)}</button>`;
      })
      .join('') ||
    `<div class="empty">${icon('locate', 25)}<p>${query || status ? '没有符合条件的提示' : '按 I / O 选时段，再点击「新增提示」。正常操作也可以加提示。'}</p></div>`
  );
}
export function newOrExisting(S, media, id) {
  const d = S.doc,
    t = media.now();
  const previous = id
    ? guideRows(d).find((w) => w.id === id)
    : S.range[0] == null
      ? guideAt(d, t)
      : null;
  return makeGuide(d, S.range, t, previous);
}
export function guideEditor({ S, media, leave, list, commit, onChange, selectVisual }) {
  const d = S.doc,
    w = S.edit,
    side = $('side'),
    existing = guideRows(d).find((x) => x.id === w.id);
  const stamp = (id, title, v) =>
    `<label>${title}<div class="field"><input id="${id}" type="number" min="0" max="${d.video.duration}" step="0.001" value="${esc(v)}"><button class="mini" data-stamp="${id}" title="取当前时间" aria-label="${title}取当前时间">${icon('locate', 14)}</button></div></label>`;
  const tick = (id, label, yes) =>
    `<label class="guideToggle"><input type="checkbox" id="${id}" ${enabled(yes)}>${label}</label>`;
  const targets = stepsOf(d);
  const targetsHtml = targets
    .map(
      (x) =>
        `<label class="guideTarget"><input type="checkbox" name="target" value="${esc(x.id)}" ${enabled(w.targets.includes(x.id))}>${esc(x.label)}<small>${esc(x.id)}</small></label>`
    )
    .join('');
  side.innerHTML = `<div class="head"><button class="mini" id="back" aria-label="返回提示列表">${icon('back')}</button><h2>多模态提示</h2><span class="flex"></span>${existing ? '<button class="mini" id="remove" title="移除提示" aria-label="移除提示">' + icon('trash') + '</button>' : ''}</div>
 <div class="editor guideEditor">
 <div class="row">${stamp('start', '开始（秒）', w.start)}${stamp('end', '结束（秒）', w.end)}</div>
 <div class="guideFormBlock"><h3>提示组合 <small>可以同时使用</small></h3>
 <div class="row">${tick('showText', '文字', w.modes.includes('text'))}${tick('useVoice', '语音', w.modes.includes('voice'))}</div>
 <label>指导语<textarea id="guideText" maxlength="1000" rows="2" placeholder="写下此时应该如何提示用户">${esc(w.correction)}</textarea></label>
 <div id="voiceFields"><label>语音台词<input id="voiceText" maxlength="1000" placeholder="留空时朗读指导语" value="${esc(w.voiceText)}"></label></div>
 <div class="row guideListen"><button id="speak">${icon('volume', 15)}试听</button><button id="preview">${icon('play', 14)}预览提示</button></div></div>
 <div class="guideFormBlock"><h3>画面标记 <small id="guideVisualStatus"></small></h3>
 ${d.windows?.some((v) => v.id === w.id) ? '<button id="trackEdit" type="button">逐秒标注位置' + (w.cueTrack?.length ? ' · ' + w.cueTrack.length + (w.visualReviewed ? ' 已复核' : ' 待复核') : '') + '</button>' : '<small>先保存提示，再打开它逐秒标位置。也可从细标直接新增。</small>'}
 <small id="shapeNote" ${S.reviewMode ? '' : 'hidden'}></small>
 <div id="guideShapeData">
 <label>方向含义或适用条件<input id="direction" value="${esc(w.direction)}" maxlength="300" placeholder="如箭头仅指位置"></label>
 <label>可接受区域 · 左 上 右 下<input id="guideArea" value="${esc(w.area?.join(' '))}" placeholder="可选，范围 0–1"></label>
 <label ${S.reviewMode || w.cueRating === 'misleading' ? '' : 'hidden'}>对照仅用语言的效果<select id="guideRating">${opts(
   [
     ['', '未评估'],
     ['helpful', '有帮助'],
     ['neutral', '无增益'],
     ['misleading', '误导或遮挡'],
     ['uncertain', '不确定'],
   ],
   w.cueRating || ''
 )}</select></label>
 </div>
 </div>
 <div><b>目标细步骤</b><div id="guideTargets">${targetsHtml || '<small>尚无细标，可以先存草稿，添加细标后再关联。</small>'}</div></div>
 <label>提醒依据<textarea rows="2" maxlength="1000" id="guideReason" placeholder="何时、为什么需要提醒">${esc(w.reason)}</textarea></label>
 <label>停止条件<input id="guideStop" maxlength="600" value="${esc(w.stopWhen)}" placeholder="何时不再需要这条提示"></label>
 ${tick('guideCut', '片尾仍有效，标记为截断', w.truncated)}
 <details class="nodeProperties" ${S.reviewMode || !w.preferred ? 'open' : ''}><summary>补充说明与首选组合</summary>
 <label id="noVisual">不用图示的原因（可选）<input id="guideNoVisual" value="${esc(w.textOnlyReason)}" maxlength="300" placeholder="如目标被遮挡，需先澄清"></label>
 <label>首选组合<input id="guidePreferred" maxlength="100" value="${esc(w.preferred)}" placeholder="如语音＋箭头"></label>
 </details>
 <small id="guideMissing"></small></div>
 <div class="foot"><button id="save">保存草稿</button><button class="primary" id="confirm">${icon('check', 15)}确认提示</button></div>`;
  const tracked = !!w.cueTrack?.length;
  if ($('trackEdit')) click('trackEdit', () => selectVisual(w.id));
  function update() {
    const cue = w.cue,
      visual = !!cue || w.modes.some((m) => visualModes.includes(m));
    $('voiceFields').hidden = !$('useVoice').checked;
    $('guideShapeData').hidden = !visual;
    $('noVisual').hidden = visual;
    $('guideVisualStatus').textContent = cue
      ? '已画' + modalities[cue.type]
      : visual
        ? '待定位'
        : '可选';
    $('shapeNote').textContent = w.cueTrack?.length
      ? '仅显示逐秒记录的位置，移动镜头后请重新核对。'
      : cue
        ? '旧图示仅在原标记时刻显示。'
        : '每秒独立标记，目标被遮挡时选择“不可见”。';
    const missing = promptIssues(w);
    $('guideMissing').textContent = missing.length
      ? '待补　' + missing.join('、')
      : '请回看原片，确认提示时机与对象。';
    onChange?.();
    media.overlay();
  }
  function updateModes() {
    w.modes = [
      ...($('showText').checked ? ['text'] : []),
      ...($('useVoice').checked ? ['voice'] : []),
      ...(w.cue && !tracked ? [w.cue.type] : w.modes.filter((x) => visualModes.includes(x))),
    ];
    w.preferred = parts(w.modes);
    $('guidePreferred').value = w.preferred;
    update();
  }
  for (const id of ['showText', 'useVoice']) $(id).onchange = updateModes;
  for (const [id, k] of Object.entries({
    guideText: 'correction',
    voiceText: 'voiceText',
    guideReason: 'reason',
    guideStop: 'stopWhen',
    direction: 'direction',
    guideNoVisual: 'textOnlyReason',
    guidePreferred: 'preferred',
    guideRating: 'cueRating',
  })) {
    $(id).oninput = () => {
      w[k] = $(id).value;
      update();
    };
  }
  for (const [id, k] of Object.entries({
    start: 'start',
    end: 'end',
  })) {
    $(id).oninput = () => {
      const t = $(id).valueAsNumber,
        old = w[k];
      w[k] = t;
      if (id === 'end' && w.displayEnd === old) {
        w.displayEnd = t;
      }
      if (id === 'start' && !w.cue) {
        w.frame = t;
      }
      update();
    };
    $(id).onchange = () => media.seek(w[k]);
  }
  bind(side, '[data-stamp]', (b) => {
    const el = $(b.dataset.stamp);
    el.value = media.now();
    el.dispatchEvent(new Event('input'));
  });
  $('guideTargets').onchange = () => {
    w.targets = Array.from(side.querySelectorAll('[name=target]:checked'), (x) => x.value);
    update();
  };
  $('guideCut').onchange = () => {
    w.truncated = $('guideCut').checked;
    update();
  };
  $('guideArea').oninput = () => {
    const v = $('guideArea').value.trim();
    w.area = v ? v.split(/[\s,，]+/).map(Number) : undefined;
    update();
  };
  click('speak', () => media.speak((w.modes.includes('voice') && w.voiceText?.trim()) || w.correction));
  click('preview', () => {
    media.draw(null);
    if (
      w.end <= w.start ||
      !between(w.start, 0, d.video.duration) ||
      !between(w.end, 0, d.video.duration)
    )
      return notify('请先核对起止时间');
    media.previewGuide(w);
    $('viewer').scrollIntoView({ block: 'nearest' });
  });
  click('back', () => {
    if (leave()) list();
  });
  function write(confirmed, remove = false) {
    try {
      if (media.isDrawing()) return notify('请完成或退出画面绘制');
      const { next, affected } = editGuidance(d, w, { confirmed, remove });
      if (
        affected.length &&
        !confirm('这段时间已有等待、撤下或证据不足的记录。用新提示替换重叠部分，并保留两侧原记录吗？')
      )
        return;
      if (remove && !confirm('移除此提示？原始操作记录会保留，可用撤销恢复。')) return;
      media.pause();
      leave(true);
      S.range = [];
      commit((doc) => Object.assign(doc, next));
      notify(remove ? '已移除提示' : confirmed ? '已确认多模态提示' : '已保存提示草稿');
    } catch (err) {
      notify(err.message);
    }
  }
  click('save', () => write(false));
  click('confirm', () => write(true));
  if (existing) click('remove', () => write(false, true));
  update();
}
