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

const names = { point: '标点', arrow: '箭头', box: '画框' };
const palette = { point: 'dot', arrow: 'arrow', box: 'full' };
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
 ${d.windows?.some((v) => v.id === w.id) ? '<button id="trackEdit" type="button">编辑视觉关键帧' + (w.cueTrack?.length ? ' · ' + w.cueTrack.length + (w.visualReviewed ? ' 已复核' : ' 待复核') : '') + '</button>' : ''}
 <div class="row guideShapes">${visualModes.map((m) => `<button id="${m}" data-shape="${m}">${icon(palette[m], 15)}${names[m]}</button>`).join('')}<button id="clear">清除</button></div>
 <small id="shapeNote">在视频上点击标点，拖动绘制箭头或框。</small>
 <div id="guideShapeData">
 <div class="row">${stamp('guideFrame', '定位帧（秒）', w.frame)}${stamp('guideUntil', '图示撤下（秒）', w.displayEnd)}</div>
 <div class="row"><label>颜色<input id="guideColor" type="color" value="${esc(w.cue?.color || '#e5483f')}"></label>
 <label id="widthLabel">线宽 px<input id="guideWidth" type="number" step="1" min="1" max="20" value="${w.cue?.width || 5}"></label>
 <label id="radiusLabel">半径 / 帧宽<input id="guideRadius" type="number" min=".001" max=".1" step=".001" value="${w.cue?.radius || 0.016}"></label></div>
 <label id="arrowRoleLabel">箭头用途<select id="guideArrowRole">${opts(
   [
     ['locate', '只定位目标'],
     ['movement', '指示运动方向'],
   ],
   w.cue?.role || 'movement'
 )}</select></label>
 <label>方向含义或适用条件<input id="direction" value="${esc(w.direction)}" maxlength="300" placeholder="如箭头仅指位置"></label>
 <label>可接受区域 · 左 上 右 下<input id="guideArea" value="${esc(w.area?.join(' '))}" placeholder="可选，范围 0–1"></label>
 <label>对照仅用语言的效果<select id="guideRating">${opts(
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
 <label id="noVisual">不用图示的原因（可选）<input id="guideNoVisual" value="${esc(w.textOnlyReason)}" maxlength="300" placeholder="如目标被遮挡，需先澄清"></label></div>
 <label>首选组合<input id="guidePreferred" maxlength="100" value="${esc(w.preferred)}" placeholder="如语音＋箭头"></label>
 <div><b>目标细步骤</b><div id="guideTargets">${targetsHtml || '<small>尚无细标，可以先存草稿，添加细标后再关联。</small>'}</div></div>
 <label>提醒依据<textarea rows="2" maxlength="1000" id="guideReason" placeholder="何时、为什么需要提醒">${esc(w.reason)}</textarea></label>
 <label>停止条件<input id="guideStop" maxlength="600" value="${esc(w.stopWhen)}" placeholder="何时不再需要这条提示"></label>
 ${tick('guideCut', '片尾仍有效，标记为截断', w.truncated)}
 <small id="guideMissing"></small></div>
 <div class="foot"><button id="save">保存草稿</button><button class="primary" id="confirm">${icon('check', 15)}确认提示</button></div>`;
  const tracked = !!w.cueTrack?.length;
  if ($('trackEdit')) click('trackEdit', () => selectVisual(w.id, w.frame ?? w.start));
  if (tracked) {
    side.querySelector('.guideShapes').hidden = true;
    for (const id of ['guideFrame', 'guideColor', 'guideWidth', 'guideRadius', 'guideArrowRole'])
      $(id).disabled = true;
    side.querySelector('[data-stamp="guideFrame"]').disabled = true;
  }
  const dirtyShape = () => {
    delete w.cueRating;
    $('guideRating').value = '';
  };
  function update() {
    const cue = w.cue,
      visual = !!cue || w.modes.some((m) => visualModes.includes(m));
    $('voiceFields').hidden = !$('useVoice').checked;
    $('guideShapeData').hidden = !visual;
    $('noVisual').hidden = visual;
    $('arrowRoleLabel').hidden = cue?.type !== 'arrow';
    $('widthLabel').hidden = cue?.type === 'point';
    $('radiusLabel').hidden = cue?.type !== 'point';
    $('clear').disabled = !visual;
    for (const k of visualModes) $(k).classList.toggle('tint', cue?.type === k);
    $('guideVisualStatus').textContent = cue
      ? '已画' + modalities[cue.type]
      : visual
        ? '待定位'
        : '可选';
    $('shapeNote').textContent = cue
      ? `${cue.x}, ${cue.y}` + (cue.type === 'point' ? '' : ` → ${cue.x2}, ${cue.y2}`)
      : '在视频上点击标点，拖动绘制箭头或框。';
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
    guideFrame: 'frame',
    guideUntil: 'displayEnd',
  })) {
    $(id).oninput = () => {
      const t = $(id).valueAsNumber,
        old = w[k];
      w[k] = t;
      if (id === 'end' && w.displayEnd === old) {
        w.displayEnd = t;
        $('guideUntil').value = $(id).value;
      }
      if (id === 'start' && !w.cue) {
        w.frame = t;
        $('guideFrame').value = $(id).value;
      }
      if (w.cue && id === 'guideFrame') dirtyShape();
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
  $('guideArrowRole').onchange = () => {
    if (w.cue?.type === 'arrow') {
      w.cue.role = $('guideArrowRole').value;
      dirtyShape();
      update();
    }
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
  for (const [id, k] of [
    ['guideColor', 'color'],
    ['guideWidth', 'width'],
    ['guideRadius', 'radius'],
  ]) {
    $(id).oninput = () => {
      if (w.cue) {
        w.cue[k] = k === 'color' ? $(id).value : $(id).valueAsNumber;
        dirtyShape();
        update();
      }
    };
  }
  function drawn(shape) {
    if (w.cue && w.area) {
      delete w.area;
      $('guideArea').value = '';
      notify('已重画图示，请重新核对可接受区域');
    }
    w.cue = {
      ...shape,
      ...(shape.type === 'arrow' ? { role: $('guideArrowRole').value } : {}),
      color: $('guideColor').value,
      ...(shape.type === 'point'
        ? { radius: $('guideRadius').valueAsNumber }
        : { width: $('guideWidth').valueAsNumber }),
    };
    dirtyShape();
    delete w.textOnlyReason;
    $('guideNoVisual').value = '';
    w.frame = media.now();
    $('guideFrame').value = w.frame;
    if (w.displayEnd <= w.frame || w.displayEnd > w.end) {
      w.displayEnd = w.end;
      $('guideUntil').value = w.end;
    }
    updateModes();
  }
  bind(side, '[data-shape]', (b) => {
    if (
      !between(w.start, 0, d.video.duration) ||
      !between(w.end, 0, d.video.duration) ||
      w.end <= w.start
    )
      return notify('请先设置有效时段');
    const t = media.now();
    media.draw(b.dataset.shape, t >= w.start && t < w.end ? t : w.start);
    if (innerWidth <= 880) $('viewer').scrollIntoView({ block: 'nearest' });
  });
  click('clear', () => {
    media.draw(null);
    delete w.cue;
    delete w.area;
    w.direction = '';
    $('guideArea').value = $('direction').value = '';
    w.modes = w.modes.filter((m) => !visualModes.includes(m));
    dirtyShape();
    updateModes();
  });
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
  return { drawn };
}
