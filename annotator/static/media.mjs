import { guideRows, cueVisible, modeLabel, promptLabel } from './guidance.mjs';
import { round, time, order, validCue } from './core.mjs';
import { $, icon, click, bind, esc, notify } from './ui.mjs';
import { visualAt, visualFrames } from './visual-track.mjs';

const v = $('player'),
  plot = $('plot'),
  screen = $('screen'),
  svg = $('overlay');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const pct = (x, total) => (100 * x) / total + '%';
const pctX = (x, element) => {
  const rect = element.getBoundingClientRect();
  return clamp((x - rect.left) / rect.width, 0, 1);
};
function ready(video, event, signal) {
  signal?.throwIfAborted();
  return new Promise((ok, bad) => {
    const timeout = setTimeout(fail, 15000);
    function cleanup() {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
      video.removeEventListener(event, done);
      video.removeEventListener('error', fail);
    }
    function cancel() {
      cleanup();
      bad(signal.reason);
    }
    signal?.addEventListener('abort', cancel, { once: true });
    function fail() {
      cleanup();
      bad(Error('视频解码失败，请使用浏览器支持的 MP4 或 WebM'));
    }
    function done() {
      cleanup();
      ok();
    }
    video.addEventListener(event, done);
    video.addEventListener('error', fail);
  });
}

export async function inspect(src, signal) {
  const reader = document.createElement('video');
  reader.muted = true;
  reader.preload = 'auto';
  reader.playsInline = true;
  const loaded = ready(reader, 'loadeddata', signal);
  reader.src = src;
  try {
    await loaded;
  } catch (e) {
    reader.removeAttribute('src');
    reader.load();
    throw e;
  }
  if (!reader.videoWidth || !Number.isFinite(reader.duration) || reader.duration < 0.01)
    throw Error('视频无有效时长');
  return reader;
}

async function frameAt(reader, t, signal) {
  if (Math.abs(t - reader.currentTime) < 0.0001 && reader.readyState >= 2) return;
  const loaded = ready(reader, 'seeked', signal);
  reader.currentTime = t;
  await loaded;
}

// The Python and desktop servers both cap the JSON request at 48 MiB.
// Reserve space for JSON, timestamps and prompt overhead. Data URLs are ASCII.
function imageBudget(count, audioChars) {
  return Math.min(500000, Math.floor((47 * 1024 * 1024 - audioChars) / count));
}

function capture(reader, canvas, ctx, width, height, budget) {
  // Keep the original 768px Astra frame when possible. A complex frame can
  // require more compression or a smaller canvas, especially with a long WAV.
  for (let pass = 0; pass < 6; pass++) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.drawImage(reader, 0, 0, width, height);
    const url = canvas.toDataURL('image/jpeg', pass ? 0.68 : 0.8);
    if (!url.startsWith('data:image/jpeg;base64,')) throw Error('视频帧编码失败，请重试');
    if (url.length <= budget) return url;
    if (!pass) continue;
    const ratio = Math.min(0.88, Math.sqrt(budget / url.length) * 0.94);
    width = Math.max(1, Math.floor(width * ratio));
    height = Math.max(1, Math.floor(height * ratio));
  }
  throw Error('画面数据过大，请降低采样帧数或缩短选段');
}

export async function sample(src, start, end, onStep, limit = 60, signal, sampleTimes, audioChars = 0) {
  signal?.throwIfAborted();
  const reader = await inspect(src, signal);
  try {
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d');
    const scale = Math.min(
      1,
      (sampleTimes ? 768 : 512) / Math.max(reader.videoWidth, reader.videoHeight)
    );
    const width = Math.max(1, Math.round(reader.videoWidth * scale));
    const height = Math.max(1, Math.round(reader.videoHeight * scale));
    const count = sampleTimes?.length ?? Math.min(limit, Math.ceil((end - start) * 2));
    if (!count || count > limit) throw Error('请检查采样帧数和选段');
    const budget = imageBudget(count, audioChars);
    const frames = [];
    for (let i = 0; i < count; i++) {
      const t = sampleTimes?.[i] ?? round(start + ((end - start) * i) / count);
      signal?.throwIfAborted();
      await frameAt(reader, t, signal);
      signal?.throwIfAborted();
      frames.push({ time: t, url: capture(reader, canvas, ctx, width, height, budget) });
      onStep(i + 1, count);
    }
    return frames;
  } finally {
    reader.removeAttribute('src');
    reader.load();
  }
}

async function filmstrip(src) {
  const film = $('film'),
    ctx = film.getContext('2d');
  film.width = 1700;
  const reader = await inspect(src);
  const w = film.width / 13,
    h = film.height;
  const scale = Math.max(w / reader.videoWidth, h / reader.videoHeight);
  const sw = w / scale,
    sh = h / scale;
  for (let i = 0; i < 13; i++) {
    await frameAt(reader, (reader.duration * (i + 0.3)) / 13);
    if (src !== v.src) break;
    ctx.drawImage(
      reader,
      (reader.videoWidth - sw) / 2,
      (reader.videoHeight - sh) / 2,
      sw,
      sh,
      Math.floor(w * i),
      0,
      Math.ceil(w) - 1,
      h
    );
  }
  reader.removeAttribute('src');
}

function cueSVG(cue) {
  if (!cue) return '';
  const color = /^#[\da-f]{6}$/i.test(cue.color) ? cue.color : '#e5483f';
  const width = Number(cue.width) || 5;
  const w = svg.clientWidth,
    h = svg.clientHeight;
  const x = cue.x * w,
    y = cue.y * h;
  if (cue.type === 'point') {
    const radius = w * (Number(cue.radius) || 0.016);
    return `<circle cx="${x}" cy="${y}" r="${radius + 4}" fill="${color}55" stroke="white" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${radius}" fill="${color}" stroke="white" stroke-width="2"/>`;
  }
  const x2 = cue.x2 * w,
    y2 = cue.y2 * h,
    angle = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI;
  if (cue.type === 'box')
    return `<rect x="${Math.min(x, x2)}" y="${Math.min(y, y2)}" width="${Math.abs(x - x2)}" height="${Math.abs(y - y2)}" fill="${color}18" stroke="${color}" stroke-width="${width}"/>`;
  return [width + 4, width]
    .map(
      (s) =>
        `<g fill="none" stroke="${s === width ? color : 'white'}" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round"><path d="M${x} ${y}L${x2} ${y2}"/><path transform="translate(${x2} ${y2}) rotate(${angle})" d="M-15 -11L0 0 -15 11"/></g>`
    )
    .join('');
}

export function player(S, callbacks) {
  let drawing = null,
    origin = null,
    drag = null,
    raf = 0,
    textOnly = false,
    guidePreview = null,
    speaking = null;
  function stopGuide() {
    guidePreview = null;
    if (speaking && window.speechSynthesis) {
      speaking = null;
      window.speechSynthesis.cancel();
    }
  }
  function speak(text) {
    if (!text?.trim()) return notify('请填写语音台词或指导语');
    const synth = window.speechSynthesis;
    const voice = synth?.getVoices().find((v) => v.localService && /^zh([_-]|$)/i.test(v.lang));
    if (!voice) return notify('当前浏览器没有可用的本地中文语音，台词仍可保存');
    const msg = new SpeechSynthesisUtterance(text);
    msg.lang = voice.lang;
    msg.voice = voice;
    msg.onerror = (e) => {
      if (speaking === msg && e.error !== 'canceled') notify('请检查系统中文语音');
    };
    msg.onend = () => {
      if (speaking === msg) speaking = null;
    };
    if (speaking) synth.cancel();
    speaking = msg;
    synth.speak(msg);
  }
  window.speechSynthesis?.getVoices();
  function previewGuide(w) {
    stopGuide();
    seek(w.start);
    guidePreview = w;
    if (w.modes.includes('voice')) speak(w.voiceText?.trim() || w.correction);
    play();
  }
  const duration = () => S.doc?.video.duration || 1;
  const now = () => Math.min(round(v.currentTime), duration());
  function resize() {
    if (!v.videoWidth) return;
    const scale = Math.min(screen.clientWidth / v.videoWidth, screen.clientHeight / v.videoHeight);
    $('picture').style.width = v.videoWidth * scale + 'px';
    $('picture').style.height = v.videoHeight * scale + 'px';
    overlay();
  }
  function overlay() {
    if (!S.doc || origin) return;
    const t = now(),
      draft = S.edit;
    const editingGuide = draft?.kind === 'guide';
    const editingVisual = draft?.kind === 'visual';
    $('cueTools').hidden = !!drawing || !draft?.cue || !(draft.kind === 'error' || editingGuide);
    $('toggleCue').disabled = !draft?.cue;
    if (!draft || !draft.cue || drawing) textOnly = false;
    const toggle = textOnly ? '显示图示' : '仅看文字';
    if ($('toggleCue').textContent !== toggle) $('toggleCue').textContent = toggle;
    const active = (e) => e.kind === 'error' && t >= e.end && (t < e.until || t === e.end);
    const within = (w) => w.action === 'guide' && t >= w.start && t < w.end;
    const e =
      editingGuide || editingVisual
        ? within(draft)
          ? draft
          : null
        : draft?.kind === 'error'
          ? active(draft)
            ? draft
            : null
          : S.doc.windows?.find((w) => !w.visualOnly && within(w)) ||
            S.doc.events.find((x) => !x.skipWindow && active(x));
    const language = e?.action !== 'guide' || e.modes?.includes('text') || textOnly;
    const msg = drawing
      ? drawing === 'box'
        ? '拖动框选可操作区域'
        : drawing === 'arrow'
          ? '在画面上拖动，松开确定箭头方向'
          : '点击画面中的目标部件'
      : language
        ? e?.correction
        : null;
    const indicator = $('activePrompt');
    indicator.hidden = !e || !!drawing || !!draft;
    if (!indicator.hidden) {
      const label = e.action === 'guide' ? modeLabel(e) : '纠正提示';
      if (indicator.textContent !== label) indicator.textContent = label;
      indicator.onclick = () => callbacks.guide(e.id);
    }
    if ($('hint').textContent !== (msg || '')) $('hint').textContent = msg || '';
    $('hint').hidden = !msg;
    const manual =
      !editingGuide && !editingVisual && draft?.kind !== 'error'
        ? S.doc.windows?.filter(
            (w) => w.visualOnly && within(w) && (draft?.kind !== 'fine' || w.targets.includes(draft.id))
          )
        : [];
    const cue = manual?.length
      ? manual.map((w) => visualAt(w, t)).find(Boolean)
      : e?.action === 'guide'
        ? visualAt(e, t)
        : cueVisible(e, t)
          ? e.cue
          : null;
    const key = [textOnly, e?.id, JSON.stringify(cue), svg.clientWidth, svg.clientHeight].join(':');
    if (svg.dataset.key !== key) {
      svg.dataset.key = key;
      svg.innerHTML = textOnly ? '' : cueSVG(cue);
    }
  }
  function tick() {
    if (!S.doc) return;
    const t = now();
    if (guidePreview && t >= guidePreview.end) {
      guidePreview = null;
      v.pause();
      stopGuide();
    }
    $('clock').textContent = time(t);
    $('needle').style.left = pct(t, duration());
    if (!v.paused && !drag && +$('zoom').value > 1) reveal();
    callbacks.time(t);
    overlay();
  }
  function reveal() {
    const x = (now() / duration()) * plot.clientWidth,
      sc = $('scroll');
    if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth)
      sc.scrollLeft = x - sc.clientWidth * 0.3;
  }
  function seek(t, pause = true) {
    if (!Number.isFinite(t)) return;
    if (pause) v.pause();
    v.currentTime = clamp(t, 0, duration());
    tick();
    reveal();
  }
  let drawingTime;
  function draw(mode, at = S.edit?.end) {
    drawing = mode;
    if (mode) drawingTime = at;
    origin = null;
    $('cancelDraw').hidden = !mode;
    svg.classList.toggle('drawing', !!mode);
    svg.dataset.key = '';
    if (mode) {
      stopGuide();
      seek(at);
    }
    overlay();
  }
  const point = (e) => ({
    x: round(pctX(e.clientX, svg)),
    y: round(clamp((e.clientY - svg.getBoundingClientRect().top) / svg.clientHeight, 0, 1)),
  });
  svg.onpointerdown = (e) => {
    if (!drawing) return;
    svg.setPointerCapture(e.pointerId);
    origin = point(e);
  };
  function shape(e) {
    const p = point(e);
    if (drawing === 'box')
      return {
        type: 'box',
        x: Math.min(p.x, origin.x),
        y: Math.min(p.y, origin.y),
        x2: Math.max(p.x, origin.x),
        y2: Math.max(p.y, origin.y),
      };
    return drawing === 'point'
      ? { ...p, type: drawing }
      : { ...origin, type: drawing, x2: p.x, y2: p.y };
  }
  svg.onpointermove = (e) => {
    if (origin) svg.innerHTML = cueSVG(shape(e));
  };
  svg.onpointerup = (e) => {
    if (!origin) return;
    if (!v.paused || Math.abs(now() - drawingTime) > 0.017) {
      draw(null);
      return notify('画面已变化，请返回选定的秒重新标记');
    }
    const c = shape(e);
    origin = null;
    if (!validCue(c)) {
      notify(drawing === 'box' ? '请拖动出有效的矩形框' : '请画出有效的提示');
      svg.dataset.key = '';
      overlay();
      return;
    }
    draw(null);
    callbacks.drawn(c);
    overlay();
  };
  svg.onpointercancel = () => draw(null);
  click('cancelDraw', () => draw(null));
  click('toggleCue', () => {
    textOnly = !textOnly;
    seek(S.edit.kind === 'guide' ? S.edit.frame : S.edit.end);
  });
  function play() {
    if (drawing) draw(null);
    if (v.paused) {
      if (now() >= duration()) seek(0);
      v.play().catch(() => notify('视频暂时无法播放'));
    } else v.pause();
  }
  function buttons() {
    $('play').innerHTML = icon(v.paused ? 'play' : 'pause', 21);
    const muted = S.doc?.video.astra ? $('trackMode').value === 'mute' : v.muted;
    $('sound').innerHTML = icon(muted ? 'mute' : 'volume');
    $('sound').title = muted ? '取消静音' : '静音';
  }
  v.onplay = () => {
    buttons();
    function frame() {
      tick();
      if (!v.paused) raf = requestAnimationFrame(frame);
    }
    frame();
  };
  v.onpause = () => {
    if (guidePreview) stopGuide();
    cancelAnimationFrame(raf);
    buttons();
    tick();
  };
  v.onseeked = tick;
  v.onvolumechange = buttons;
  v.onerror = () => notify('无法播放视频，请检查格式');
  buttons();
  click('play', play);
  click('player', play);
  click('prev', () => seek(S.doc?.video.astra ? v.currentTime - 1 / 30 : now() - 0.1));
  click('next', () => seek(S.doc?.video.astra ? v.currentTime + 1 / 30 : now() + 0.1));
  click('sound', () => {
    if (S.doc?.video.astra) callbacks.mute();
    else v.muted = !v.muted;
  });
  click('full', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if ($('viewer').requestFullscreen) await $('viewer').requestFullscreen();
    else v.webkitEnterFullscreen?.();
  });
  $('rate').onchange = () => (v.playbackRate = parseFloat($('rate').value));
  new ResizeObserver(resize).observe(screen);

  function range() {
    const [a, b] = S.range;
    $('markIn').classList.toggle('set', a != null);
    $('markOut').classList.toggle('set', b != null);
    const set = a != null || b != null;
    $('range').innerHTML = set
      ? `${a ?? '…'} – ${b ?? '…'} s <button id="reset" aria-label="清除选区" class="mini">${icon('close', 14)}</button>`
      : '';
    if (set)
      click('reset', () => {
        S.range = [];
        range();
      });
    Object.assign($('selection').style, {
      display: set ? 'block' : 'none',
      left: pct(a ?? 0, duration()),
      width: pct((b ?? duration()) - (a ?? 0), duration()),
    });
  }
  function ruler() {
    const width = plot.clientWidth;
    if (!width) return;
    const length = duration(),
      step =
        [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 20, 30, 60, 120, 300, 600, 1200, 3600].find(
          (x) => (width * x) / length >= 86
        ) || length / 5;
    let content = '';
    for (let i = 0; i < Math.min(1500, Math.floor((length * 5) / step) + 1); i++) {
      const t = (i * step) / 5,
        x = pct(t, length);
      const label = step < 1 ? t.toFixed(2) + 's' : time(Math.round(t)).slice(0, -4);
      if (i % 5 === 0 && (i === 0 || ((length - t) / length) * width >= 28))
        content += `<span style="left:${x};${!i ? 'transform:none' : ''}">${label}</span>`;
      content += `<b class="${i % 5 === 0 ? 'major' : ''}" style="left:${x}"></b>`;
    }
    if ((length / step) % 1 < 0.1 || (length / step) % 1 > 0.72)
      content += `<span style="right:0;transform:none">${time(length).slice(0, -4)}</span>`;
    $('ruler').innerHTML = content;
  }
  new ResizeObserver(ruler).observe(plot);
  function zoom(z) {
    $('zoom').value = z;
    plot.style.width = 100 * Number($('zoom').value) + '%';
    reveal();
    ruler();
  }
  $('zoom').oninput = (e) => zoom(e.target.value);
  click('minus', () => zoom(+$('zoom').value - 0.5));
  click('plus', () => zoom(+$('zoom').value + 0.5));
  click('fit', () => zoom(1));
  function timeline() {
    const guides = guideRows(S.doc).map((w) => ({
      ...w,
      kind: 'guide',
      label: modeLabel(w) + ' · ' + promptLabel(w),
    }));
    const rows = [...S.doc.events, ...guides];
    const lanes = [
      ['coarse', 'group', '粗标'],
      ['fine', 'action', '细标'],
      ['error', 'flag', '报错'],
      ['qa', 'qa', '问答'],
      ['guide', 'locate', '提示'],
      ['visual', 'locate', '视觉'],
    ];
    if (rows.some((e) => e.kind === 'issue')) lanes.push(['issue', 'mark', '疑问']);
    $('lanes').innerHTML =
      `<div class="lane">${icon('film', 15)}视频</div>` +
      lanes.map(([kind, ic, name]) => `<div class="lane ${kind}">${icon(ic, 15)}${name}</div>`).join('');
    $('bars').innerHTML = lanes
      .map(([kind]) => {
        if (kind === 'visual') {
          const marks = (S.doc.windows || [])
            .filter((w) => w.action === 'guide')
            .flatMap((w) => {
              const frames = visualFrames(S.edit?.kind === 'visual' && S.edit.id === w.id ? S.edit : w);
              if (!frames.length && w.visualOnly)
                return [
                  `<button class="visualMark off" data-visual="${esc(w.id)}" data-key-time="${w.start}" style="left:${pct(w.start, duration())}" title="待标注" aria-label="待标注"></button>`,
                ];
              return frames.map(({ time: at, cue }) => {
                const label =
                  (cue?.type === 'point'
                    ? '点'
                    : cue?.type === 'arrow'
                      ? '箭头'
                      : cue
                        ? '矩形框'
                        : '不可见') +
                  ' · ' +
                  time(at) +
                  ' · ' +
                  (w.visualReviewed ? '已复核' : '待复核');
                return `<button class="visualMark ${cue ? '' : 'off'} ${S.edit?.kind === 'visual' && S.edit.id === w.id ? 'sel' : ''}" data-visual="${esc(w.id)}" data-key-time="${at}" style="left:${pct(at, duration())}" title="${label}" aria-label="${label}"></button>`;
              });
            });
          const errors = rows
            .filter((e) => e.kind === 'error' && e.cue && !e.skipWindow)
            .map(
              (e) =>
                `<button class="visualMark manual" data-block="${esc(e.id)}" style="left:${pct(e.end, duration())}" title="${esc(e.label)} · ${time(e.end)}" aria-label="${esc(e.label)}"></button>`
            );
          return `<div class="lane">${marks.concat(errors).join('')}</div>`;
        }
        const ends = [];
        const bars = order(rows.filter((e) => e.kind === kind)).map((e) => {
          let level = ends.findIndex((x) => x <= e.start);
          if (level === -1) level = ends.length;
          ends[level] = e.end;
          return { e, level };
        });
        return `<div class="lane">${bars
          .map(({ e, level }) => {
            const width = (e.end - e.start) / duration();
            return `<button ${kind === 'guide' ? 'data-guide-block' : 'data-block'}="${esc(e.id)}" class="block ${kind} ${S.edit?.id === e.id ? 'sel' : ''} ${width < 0.03 ? 'short' : ''}" style="left:${pct(e.start, duration())};width:${100 * width}%;height:${100 / ends.length}%;top:${(100 * level) / ends.length}%" title="${esc(e.label)} · ${e.start}–${e.end} s" aria-label="${esc(e.label)}">${ends.length > 1 || width < 0.055 ? '' : esc(e.label)}</button>`;
          })
          .join('')}</div>`;
      })
      .join('');
    // Navigating a review must keep the active form on screen.
    bind($('bars'), '[data-guide-block]', (el) => {
      const id = el.dataset.guideBlock;
      if (callbacks.reviewing()) seek(guides.find((e) => e.id === id)?.start);
      else callbacks.guide(id);
    });
    bind($('bars'), '[data-block]', (el) => {
      const id = el.dataset.block;
      if (callbacks.reviewing()) seek(S.doc.events.find((e) => e.id === id)?.start);
      else callbacks.select(id);
    });
    bind($('bars'), '[data-visual]', (el) => {
      const t = +el.dataset.keyTime;
      if (callbacks.reviewing()) seek(t);
      else callbacks.selectVisual(el.dataset.visual, t);
    });
    ruler();
    range();
    tick();
  }
  plot.onpointerdown = (e) => {
    if (e.target.closest('button') || e.button !== 0) return;
    plot.setPointerCapture(e.pointerId);
    const t = round(pctX(e.clientX, plot) * duration());
    drag = { x: e.clientX, t, select: e.target.closest('.lane') !== null || e.shiftKey };
    seek(t);
  };
  plot.onpointermove = (e) => {
    if (!drag) return;
    const t = round(pctX(e.clientX, plot) * duration());
    seek(t);
    if (drag.select && Math.abs(drag.x - e.clientX) > 4) {
      S.range = [Math.min(t, drag.t), Math.max(t, drag.t)];
      range();
    }
  };
  plot.onpointerup = plot.onpointercancel = () => (drag = null);
  async function open(src, at) {
    v.pause();
    const loading = ready(v, 'loadeddata');
    v.src = src;
    await loading;
    v.playbackRate = parseFloat($('rate').value);
    $('duration').textContent = time(duration());
    $('badge').textContent = S.doc.video.astra
      ? 'Astra  /  ' + S.doc.video.title
      : S.doc.video.offset || S.doc.sourceRecord
        ? 'HoloAssist  /  ' + S.doc.video.source
        : '本地视频';
    zoom(1);
    resize();
    seek(at);
    filmstrip(v.src).catch(() => notify('缩略图加载失败，仍可标注'));
  }
  return {
    speak,
    stopGuide,
    previewGuide,
    buttons,
    open,
    timeline,
    range,
    draw,
    overlay,
    play,
    seek,
    now,
    pause: () => v.pause(),
    isDrawing: () => !!drawing,
  };
}
