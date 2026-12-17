import { audit } from './audit.mjs';
import { $, esc, click, notify, download } from './ui.mjs';
import { zipEntries, inputSource, sourceFiles, catalog, mapping, waveInfo, makeZip } from './case-files.mjs';
import { annotationProgress, progress, statusNames, coverage, dimensions, gaps } from './progress.mjs';
import { inspect } from './media.mjs';
import { round, samples } from './core.mjs';
import * as db from './storage.mjs';
import { reviewSheet, autoSheet } from './astra-panel.mjs';
import { exportCase, importCase } from './astra-format.mjs';

const roles = ['user', 'assistant'];
const rowKey = (r) =>
  'ovo:dataset:' + JSON.stringify([r.name, ...[r.video, r.user, r.assistant].map((x) => x?.size)]);
const saveZIP = (file, blob) => download(file, blob, 'application/zip');
const toText = (values) =>
  values
    .map(
      (s) =>
        '"' +
        String(s ?? '')
          .replace(/^[=+@\-\t\r]/, (x) => "'" + x)
          .replaceAll('"', '""') +
        '"'
    )
    .join(',');
const json = (data) => JSON.stringify(data, null, 2) + '\n';
const digest = async (blob) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), (x) =>
    x.toString(16).padStart(2, '0')
  ).join('');
const wrap =
  (fn) =>
  async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      notify(e.message || '读取失败，请重新选择文件');
    }
  };

export function dataset(ctx) {
  const { S, media, hasDraft, openVideo, switchDoc, side } = ctx;
  const work = $('casePanel').parentNode,
    v = $('player'),
    a = $('externalAudio'),
    track = $('trackMode');
  let rows = [],
    selected = null,
    loading = false,
    filter = '',
    externalURL = '',
    lastMode = 'user',
    preMuted = false;
  const blocked = () => {
    if (ctx.failed()) {
      notify('当前稿未写入浏览器，请先导出标注');
      return true;
    }
    if (loading || ctx.working()) {
      notify('当前材料正在处理中，请稍候');
      return true;
    }
    return hasDraft();
  };
  const reviewStatus = (r) => progress(r.doc, r.errors, r.flat);
  const status = (r) => S.reviewMode ? reviewStatus(r) : annotationProgress(r.doc, r.errors);
  function panel(open) {
    $('casePanel').hidden = !open;
    work.classList.toggle('withCases', open);
    $('showCases').setAttribute('aria-expanded', String(open));
    requestAnimationFrame(() => { if (S.doc) media.timeline(); });
  }
  function updateCatalogControls() {
    const local = !rows.length;
    $('casePanel').classList.toggle('library', local);
    $('caseStats').hidden = local;
    $('casePanel').querySelector('.caseBottom').hidden = local;
    $('libraryHint').hidden = !local;
    $('caseSearch').placeholder = local ? '搜索本机视频和示例' : '编号、名称或缺项';
    if (local) $('restoreCatalog').hidden = !localStorage.getItem('ovo:lastCase');
  }
  function refresh(scroll = false) {
    const q = $('caseSearch').value.trim().toLowerCase();
    if (!rows.length) {
      const library = ctx.library();
      $('caseCount').textContent = library.length + ' 个视频';
      $('caseList').innerHTML = library.map((v, i) => {
        const kind = Object.hasOwn(samples, v.id) ? '示例' : '本地';
        if (q && !(kind + ' ' + v.title).toLowerCase().includes(q)) return '';
        return `<button class="localCase" data-library="${i}" aria-current="${v.id === S.doc?.video.id}"
            title="${esc(v.title)}"><b>${esc(v.title)}</b><small>${kind} · ${v.duration} 秒</small></button>`;
      }).join('') || '<p>没有匹配的视频。</p>';
      const item = $('caseList').querySelector('[aria-current=true]');
      if (scroll && item) $('caseList').scrollTop = Math.max(0, item.offsetTop - 4);
      return;
    }
    const keep = new Set(
      Array.from(
        $('caseList').querySelectorAll('details[open]'),
        (el) => el.closest('[data-row]').dataset.row
      )
    );
    const list = rows.map((r) => ({ r, ...status(r) }));
    $('caseCount').textContent = rows.length + ' 例';
    $('caseStats').innerHTML = Object.entries(statusNames)
      .map(
        ([key, label]) =>
          `<button class="is-${key}" data-filter="${key}" aria-pressed="${key === filter}" title="点击筛选，再点取消"><b>${list.filter((x) => x.key === key).length}</b>${label}</button>`
      )
      .join('');
    $('caseList').innerHTML =
      list
        .map(({ r, key, label, missing }, i) => {
          const labels = missing.map((m) => m.label);
          if (
            (filter && key !== filter) ||
            (q && ![r.id, r.name, r.doc?.author, label, ...labels].join(' ').toLowerCase().includes(q))
          )
            return '';
          const tag = (m, j) =>
            `<button data-missing="${j}" title="定位缺项 · ${esc(m.label)}">${esc(m.label)}</button>`;
          return `<div class="caseCard is-${key}" data-row="${i}" data-status="${key}" data-current="${r === selected}" title="${esc([r.doc?.author, ...labels].filter(Boolean).join(' · '))}">
    <button data-open aria-label="${esc(r.id + ' ' + r.name + ' ' + label)}" aria-current="${r === selected}"><span class="caseId"><span>${r.id}</span>${label}</span><span class="caseTitle">${esc(r.name)}</span></button>
    <div class="caseTags" ${missing.length ? '' : 'hidden'}>${missing.slice(0, 2).map(tag).join('')}
    ${
      missing.length > 2
        ? `<details ${keep.has(String(i)) ? 'open' : ''}><summary>+${missing.length - 2} 项</summary><div class="moreTags">${missing
            .slice(2)
            .map((m, j) => tag(m, j + 2))
            .join('')}</div></details>`
        : ''
    }</div></div>`;
        })
        .join('') || '<p>没有符合条件的条目。</p>';
    const done = list.filter((x) => x.key === 'done').length;
    $('showCases').querySelector('span').textContent = `${done}/${rows.length}`;
    $('nextCase').disabled = done === rows.length;
    if (scroll) {
      const el = $('caseList').querySelector('[data-current=true]');
      if (el) $('caseList').scrollTop = el.offsetTop - 4;
    }
  }
  function onDoc() {
    if (!rows.length) return refresh(true);
    if (!selected || S.doc?.video.id !== selected.videoInfo?.id) return;
    selected.doc = S.doc;
    try {
      localStorage.setItem('ovo:lastCase', S.doc.video.id);
      localStorage.setItem(rowKey(selected), JSON.stringify([S.doc.video, S.doc.author]));
    } catch {}
    refresh();
    sync(true);
  }
  // Keep navigation separate from ovo:v1 drafts. Switching pages and seeking
  // never touch an annotation, its review flags, or its revision.
  const auditLocations = new WeakMap();
  ctx.rememberAudit = (doc, location) => auditLocations.set(doc, location);
  const positionKey = (id) => (S.reviewMode ? 'ovo:place:' : 'ovo:annotation-place:') + id;
  function rememberPlace() {
    const doc = S.doc;
    if (!doc || ctx.failed() || (doc.video.astra && doc.video.id !== selected?.videoInfo?.id)) return;
    const place = {
      author: doc.author,
      time: media.now(),
      track: selected ? track.value : null,
      rate: $('rate').value,
      zoom: $('zoom').value,
      side: side.location(),
      draft: side.recoveryDraft(),
      tree: ctx.tree.location(),
      caseName: selected?.name,
      mode: $('workModes').querySelector('[aria-pressed=true]')?.dataset.page,
      audit: auditLocations.get(doc),
      offset: $('deskBody')?.querySelector('.deskScroll')?.scrollTop,
    };
    try {
      localStorage.setItem(positionKey(doc.video.id), JSON.stringify(place));
    } catch {
      if (place.draft) notify('临时草稿未能暂存，请保存或导出后再离开');
    }
  }
  function lastPlace(id) {
    try {
      // Fall back to the previous workspace on first open. Never overwrite a
      // paused review form with an annotation checkpoint.
      const saved = JSON.parse(localStorage.getItem(positionKey(id)) ||
        localStorage.getItem((S.reviewMode ? 'ovo:annotation-place:' : 'ovo:place:') + id));
      if (saved && db.authors(id).includes(saved.author)) return saved;
    } catch { /* Older installations may only have the case-to-draft mapping. */ }
    return null;
  }
  function resumeAudit() {
    const location = auditLocations.get(S.doc);
    audit(ctx, location?.tab, location?.focus, null, location);
  }
  function resumePlace(saved) {
    if (!saved || saved.author !== S.doc.author) return;
    if (saved.track && selected && Array.from(track.options).some((o) => o.value === saved.track && !o.disabled)) {
      track.value = saved.track;
      listen();
    }
    if (Array.from($('rate').options).some((o) => o.value === saved.rate)) {
      $('rate').value = saved.rate;
      $('rate').onchange();
    }
    if (saved.zoom) {
      $('zoom').value = saved.zoom;
      $('zoom').dispatchEvent(new Event('input'));
    }
    if (typeof saved.audit?.tab === 'string' && typeof saved.audit?.focus === 'string')
      auditLocations.set(S.doc, saved.audit);
    if (S.reviewMode && selected && saved.mode === 'audit') resumeAudit();
    else if (S.reviewMode && selected && saved.mode === 'check') check();
    else if (saved.side) side.resume(saved.side);
    if (saved.draft && saved.side) side.recoverDraft(saved.draft, saved.side);
    if (Number.isFinite(saved.time)) media.seek(saved.time);
    if (saved.tree) ctx.tree.resume(saved.tree);
    const body = $('deskBody')?.querySelector('.deskScroll');
    if (body && Number.isFinite(saved.offset)) body.scrollTop = saved.offset;
  }
  window.addEventListener('pagehide', rememberPlace);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !loading) rememberPlace();
  });
  let checkpointTimer;
  function scheduleCheckpoint() {
    if (checkpointTimer || loading || !S.doc) return;
    checkpointTimer = setTimeout(() => {
      checkpointTimer = null;
      if (!loading && !v.seeking && v.readyState >= 2) rememberPlace();
    }, v.paused ? 150 : 1500);
  }
  for (const event of ['pause', 'seeked', 'timeupdate', 'ratechange'])
    v.addEventListener(event, scheduleCheckpoint);
  work.addEventListener('click', scheduleCheckpoint);
  work.addEventListener('input', scheduleCheckpoint);
  $('workModes').addEventListener('click', scheduleCheckpoint);

  function attach(r) {
    rememberPlace();
    $('resumeCase').hidden = true;
    work.hidden = false;
    if (!selected && r) preMuted = v.muted;
    for (const [key, verb] of [
      ['prev', '后退'],
      ['next', '前进'],
    ]) {
      $(key).title = verb + (r ? ' 1 帧（30 fps）' : ' 0.1 秒');
      $(key).setAttribute('aria-label', $(key).title);
    }
    if (selected && !r) for (const role of roles) delete selected[role + 'Blob'];
    selected = r;
    track.hidden = !r;
    $('workModes').hidden = !S.reviewMode || !r;
    if (!r) {
      unloadAudio();
      v.muted = preMuted;
      $('speechCaption').hidden = true;
    } else {
      for (const role of roles) track.querySelector('[value=' + role + ']').disabled = !r[role + 'Blob'];
      track.value = lastMode = r.userBlob ? 'user' : r.flat ? 'video' : 'mute';
      listen();
    }
    refresh();
  }
  function unloadAudio() {
    a.pause();
    a.removeAttribute('src');
    a.load();
    if (externalURL) URL.revokeObjectURL(externalURL);
    externalURL = '';
  }
  function listen() {
    unloadAudio();
    const mode = track.value;
    if (mode !== 'mute') lastMode = mode;
    v.muted = mode !== 'video';
    if (roles.includes(mode) && selected?.[mode + 'Blob']) {
      externalURL = URL.createObjectURL(selected[mode + 'Blob']);
      a.src = externalURL;
    }
    media.buttons();
    sync(true);
    caption(media.now());
  }
  function sync(force) {
    if (!selected || !externalURL || !a.readyState) return;
    const pos = v.currentTime - Number(S.doc?.astra?.[track.value + 'Offset'] || 0) / 1000;
    if (pos < 0 || pos >= a.duration || v.seeking || v.readyState < 2) {
      a.pause();
      return;
    }
    if (force || Math.abs(a.currentTime - pos) > 0.12) a.currentTime = pos;
    a.playbackRate = v.playbackRate;
    if (v.paused) a.pause();
    else if (a.paused)
      a.play().catch((e) => {
        if (e.name !== 'AbortError') notify('分轨播放受限，请暂停后重新播放');
      });
  }
  function caption(t) {
    if (!selected) return;
    const lines = (S.doc?.dialogues || [])
      .filter(
        (l) =>
          t >= l.start &&
          t < l.end &&
          (track.value === 'video' ||
            (track.value === 'assistant' && ['豆包', '指导者'].includes(l.role)) ||
            (track.value === 'user' && ['用户', '操作者'].includes(l.role)))
      )
      .map((l) => l.role + ' · ' + l.text)
      .join('\n');
    const el = $('speechCaption');
    if (el.textContent !== lines) el.textContent = lines;
    el.hidden = !lines;
  }
  for (const evt of ['seeked', 'playing', 'ratechange', 'timeupdate'])
    v.addEventListener(evt, () => sync(evt !== 'timeupdate'));
  for (const evt of ['pause', 'waiting', 'seeking', 'ended']) v.addEventListener(evt, () => a.pause());
  a.onloadeddata = () => sync(true);
  a.onerror = () => {
    if (externalURL) notify('当前浏览器无法解码分轨，请尝试新版 Chrome 或 Edge');
  };
  track.onchange = listen;
  function mute() {
    track.value = track.value === 'mute' ? (lastMode === 'mute' ? 'video' : lastMode) : 'mute';
    listen();
  }
  async function loadRow(r, expected) {
    if (!r.video?.size || r.errors.some((s) => s.includes('重复') || s.includes('路径')))
      throw Error(r.errors.join('，'));
    const blob = await r.video.read('video/mp4');
    const src = URL.createObjectURL(blob);
    try {
      const probe = await inspect(src);
      const sha = await digest(blob);
      const info = {
        id: 'astra-' + sha,
        title: r.id,
        source: 'Astra',
        duration: round(probe.duration),
        offset: 0,
        sha256: sha,
        astra: true,
        flat: r.flat,
        width: probe.videoWidth,
        height: probe.videoHeight,
        tracks: {},
      };
      probe.removeAttribute('src');
      probe.load();
      for (const role of roles) {
        if (!r[role]?.size) continue;
        try {
          const wav = await r[role].read('audio/wav');
          const { rate, channels, bits, duration } = await waveInfo(wav);
          info.tracks[role] = { rate, channels, bits, duration: round(duration) };
          r[role + 'Blob'] = wav;
        } catch (e) {
          const label = (role === 'user' ? '人声' : '豆包') + ' · ' + e.message;
          if (!r.errors.includes(label)) r.errors.push(label);
        }
      }
      const old = selected;
      if (expected && (expected.id !== info.id || !db.authors(info.id).includes(expected.author)))
        throw Error('素材已更换或原稿件不存在');
      const resume = expected?.author || (r.doc?.video.id === info.id ? r.doc.author : lastPlace(info.id)?.author);
      r.videoInfo = info;
      let imported;
      if (!db.authors(info.id).length && r.external) {
        try {
          imported = await importCase(r.files, info, r.id);
        } catch (e) {
          notify('外部标注未载入，' + e.message);
        }
      }
      if (blockedDuringLoad()) throw Error('请先保存当前编辑后重试');
      if (imported) db.persist(imported);
      await openVideo(info, resume || imported?.author, src, r);
      if (selected === r && !side.dirty()) {
        try { resumePlace(lastPlace(info.id)); }
        catch { notify('已打开原稿，未能恢复上次的界面位置'); }
      }
      if (old && old !== r) for (const role of roles) delete old[role + 'Blob'];
    } catch (err) {
      URL.revokeObjectURL(src);
      throw err;
    }
  }
  const blockedDuringLoad = () => ctx.working() || hasDraft() || ctx.failed();
  async function choose(r, scroll = true, expected) {
    if (!r || blocked()) return false;
    if (r === selected) return true;
    loading = true;
    media.pause();
    $('caseList').setAttribute('aria-busy', 'true');
    $('caseCount').textContent = '读取 ' + r.id + '…';
    try {
      await loadRow(r, expected);
      return true;
    } finally {
      loading = false;
      $('caseList').removeAttribute('aria-busy');
      refresh(scroll);
    }
  }
  function restoreRow(r) {
    try {
      const [info, author] = JSON.parse(localStorage.getItem(rowKey(r)) || '[]');
      if (info && db.authors(info.id).includes(author))
        r.doc = db.getDoc({ ...info, title: r.id }, author);
    } catch {
      r.errors.push('本地稿件异常');
    }
  }
  async function loadFiles(files, expected) {
    if (blocked()) return;
    const cases = await catalog(files);
    if (!cases.length) throw Error('未发现 MP4 或人声、豆包声文件，请选择包含案例子目录的文件夹');
    if (blocked()) return;
    const names = [...files.keys()];
    for (const r of cases) {
      restoreRow(r);
      r.external = names.some((path) => ('/' + path).endsWith('/' + r.id + '/meta.json'));
    }
    rows = cases;
    updateCatalogControls();
    filter = '';
    $('caseSearch').value = '';
    panel(true);
    refresh();
    const last = expected?.id || localStorage.getItem('ovo:lastCase') || db.previous()[0];
    const prior = rows.find((r) => r.video && r.doc?.video.id === last);
    const first = prior || (expected ? rows.find((r) => r.video && r.name === lastPlace(last)?.caseName) :
      rows.find((r) => r.video && !r.errors.length) || rows.find((r) => r.video));
    if (expected && !first) throw Error('未找到上次打开的案例');
    if (!expected) notify('已识别 ' + rows.length + ' 个案例，正在读取视频');
    return first && choose(first, true, expected);
  }
  // The review pages share the main player, the current draft and sidebar.
  ctx.page = (key, options) => {
    if (!selected || hasDraft() || !side.openPage(key, options)) return null;
    return $('deskBody');
  };
  ctx.jump = jump;
  function jump(m) {
    if (!m || hasDraft()) return;
    if (m.tab === 'media') return notify(m.label + '，补齐素材后请重新选择目录');
    if (!S.reviewMode) {
      if (m.tab === 'task') return $('task').click();
      if (m.tab === 'coarse' || m.tab === 'fine') {
        const parent = m.id && S.doc.events.find((e) => e.id === m.id);
        if (parent) {
          S.range = [parent.start, parent.end];
          media.seek(parent.start);
        }
        return side.add(m.tab, m.id);
      }
    }
    if (m.tab.startsWith('audit:')) return audit(ctx, m.tab.split(':')[1], m.id);
    if (m.tab === 'visual') {
      const w = S.doc.windows?.find((w) => w.id === m.id);
      if (w?.visualOnly || w?.cueTrack?.length) return side.selectVisual(w.id);
    }
    if (m.tab === 'guide') return side.editGuide(m.id);
    if (m.tab === 'event') return side.select(m.id);
    if (m.tab === 'window') {
      const gap = !m.id && gaps(S.doc)[0];
      return audit(ctx, 'guidance', m.id, gap ? { gap } : null);
    }
    if (m.tab === 'tree') return audit(ctx, 'plan', m.id);
    if (m.tab === 'new') return side.add(S.doc.events.some((e) => e.kind === 'coarse') ? 'fine' : 'coarse');
    if (m.tab === 'speech') return audit(ctx, 'dialogue', null, { role: m.label === '豆包转写' ? '豆包' : '用户' });
    if (m.tab === 'check' || m.tab === 'task') return check(m);
    if (m.tab === 'evaluate' && m.id && S.doc.events.some((e) => e.id === m.id))
      return side.select(m.id);
    $(m.tab)?.click();
  }
  function check(focus) {
    if (selected) reviewSheet(ctx, selected, status(selected), jump, focus);
  }
  if (S.reviewMode) click('astraList', () => {
    if (!hasDraft() && (side.inPage() || S.edit) && side.leave()) side.list();
  });
  if (S.reviewMode) click('astraCheck', () => {
    if (!$('caseGoal')) check();
  });
  if (S.reviewMode) click('astraAudit', () => {
    if (!$('auditTabs')) resumeAudit();
  });
  // Save the source only after we know it is a usable dataset. An explicit
  // import replaces the previous source, never the annotations for its videos.
  async function openDataset(source) {
    const opened = await loadFiles(await sourceFiles(source));
    if (!opened) return;
    try {
      await db.rememberDataset(source);
    } catch {
      notify('无法在本机记住素材。标注仍单独保存，下次请重新选择原 ZIP 或目录。');
    }
  }
  async function pickDataset(kind) {
    if (blocked()) return;
    const zip = kind === 'zip';
    const input = $(zip ? 'zipInput' : 'folderInput');
    const picker = zip ? window.showOpenFilePicker : window.showDirectoryPicker;
    if (!picker) return input.click();
    let handle;
    try {
      if (zip) {
        [handle] = await window.showOpenFilePicker({
          multiple: false, types: [{ description: 'ZIP', accept: { 'application/zip': ['.zip'] } }],
        });
      } else handle = await window.showDirectoryPicker({ mode: 'read' });
    } catch (err) {
      if (err.name === 'AbortError') return;
      return input.click();
    }
    if (!blocked()) await openDataset({ kind, name: handle.name, handle });
  }
  async function restoreDataset(id, author) {
    if (!id?.startsWith('astra-')) return false;
    const screen = $('resumeCase'), message = $('resumeInfo'), allow = $('resumeAccess');
    screen.hidden = false;
    work.hidden = true;
    message.textContent = '正在恢复「' + author + '」…';
    const fallback = (reason) => {
      message.textContent = reason + '。请用上方按钮重新选择原 ZIP 或目录，已有稿件将按视频内容匹配。';
    };
    try {
      const source = await db.previousDataset();
      if (!source) {
        fallback('此版本还没有保存上次的素材入口');
        return true;
      }
      const resume = async () => {
        const files = await sourceFiles(source);
        if (S.doc) return;
        await loadFiles(files, { id, author });
      };
      if (source.handle && await source.handle.queryPermission({ mode: 'read' }) !== 'granted') {
        message.textContent = '继续「' + author + '」需要浏览器允许读取「' + source.name + '」。';
        allow.hidden = false;
        allow.onclick = async () => {
          allow.disabled = true;
          try {
            if (await source.handle.requestPermission({ mode: 'read' }) !== 'granted')
              return fallback('尚未获得素材读取权限');
            await resume();
          } catch {
            fallback('上次的素材无法读取或与稿件不匹配');
          } finally {
            allow.disabled = false;
          }
        };
      } else await resume();
    } catch {
      fallback('上次的素材无法读取或与稿件不匹配');
    }
    return true;
  }
  click('chooseDirectory', wrap(() => pickDataset('directory')));
  click('chooseZip', wrap(() => pickDataset('zip')));
  for (const id of ['folderInput', 'zipInput', 'reviewInput']) {
    $(id).onchange = wrap(async () => {
      const list = Array.from($(id).files);
      $(id).value = '';
      if (!list.length || blocked()) return;
      if (id !== 'reviewInput')
        return openDataset(inputSource(id === 'folderInput' ? 'directory' : 'zip', list));
      const files = await zipEntries(list[0]);
      if (!selected) throw Error('请先打开案例');
      const target = S.doc;
      const d = await importCase(files, target.video, selected.id);
      if (target !== S.doc || blocked()) return;
      d.author = db.unique(d.video.id, d.author);
      switchDoc(d, true);
      notify('已另存 Astra 审核稿，原稿保留');
    });
  }
  click('showCases', () => {
    if (work.hidden) {
      $('resumeCase').scrollIntoView({ block: 'nearest' });
      return notify('请先恢复素材，或重新选择原目录或 ZIP');
    }
    panel($('casePanel').hidden);
    if (!$('casePanel').hidden) refresh(true);
  });
  click('restoreCatalog', wrap(async () => {
    if (blocked()) return;
    const source = await db.previousDataset();
    if (!source) return notify('请重新选择上次的目录或 ZIP');
    if (source.handle && await source.handle.queryPermission({ mode: 'read' }) !== 'granted' &&
        await source.handle.requestPermission({ mode: 'read' }) !== 'granted')
      return notify('请允许读取上次的素材，或重新选择原目录或 ZIP');
    if (!blocked()) await loadFiles(await sourceFiles(source));
  }));
  click('hideCases', () => panel(false));
  $('caseSearch').oninput = () => refresh();
  $('caseStats').onclick = (e) => {
    const k = e.target.closest('button')?.dataset.filter;
    if (k) {
      filter = k === filter ? '' : k;
      refresh();
    }
  };
  $('caseList').onclick = wrap(async (e) => {
    const b = e.target.closest('button');
    if (!rows.length && b?.dataset.library != null) {
      const video = ctx.library()[+b.dataset.library];
      if (!video || S.doc?.video.id === video.id || blocked()) return;
      const last = lastPlace(video.id);
      await openVideo(video, last?.author);
      if (last) resumePlace(last);
      return;
    }
    const el = b?.closest('[data-row]');
    if (!el) return;
    const r = rows[+el.dataset.row],
      m = status(r).missing[+b.dataset.missing];
    if (m?.tab === 'media') return jump(m);
    if (await choose(r, false)) jump(m);
  });
  click(
    'nextCase',
    wrap(async () => {
      const i = rows.indexOf(selected);
      const next = [...rows.slice(i + 1), ...rows.slice(0, i)].find(
        (r) => r.video && status(r).key !== 'done' && !r.errors.length
      );
      if (!next) return notify('没有其他可打开的待办案例');
      filter = '';
      $('caseSearch').value = '';
      await choose(next);
    })
  );
  click('caseReport', () => {
    const csv = [
      [
        '案例',
        '目录',
        '标注人',
        '进度',
        '缺项',
        '标注数',
        '已确认',
        '最近保存',
        ...(S.reviewMode ? dimensions.map((x) => x[0]) : []),
      ],
      ...rows.map((r) => {
        const s = status(r);
        return [
          r.id,
          r.name,
          r.doc?.author,
          s.label,
          s.missing.map((m) => m.label).join('、'),
          r.doc?.events.length || 0,
          r.doc?.events.filter((e) => e.reviewed).length || 0,
          r.doc?.updatedAt,
          ...(!S.reviewMode ? [] : r.doc
            ? coverage(r.doc).map((x) => x.status + ' · ' + x.reason)
            : dimensions.map(() => '未开始')),
        ];
      }),
    ]
      .map(toText)
      .join('\r\n');
    download('OVO-标注进度.csv', '\uFEFF' + csv, 'text/csv;charset=utf-8');
  });
  async function deliver() {
    if (!selected || hasDraft()) return;
    const r = selected;
    const doc = structuredClone(S.doc);
    const entries = await exportCase(doc, r.id, reviewStatus(r), v.src);
    saveZIP(
      r.id + '-Astra.zip',
      makeZip(entries.map(([key, value]) => ['行为树标注_v1/' + r.id + '/' + key, value]))
    );
  }
  async function batch() {
    if (blocked()) return;
    const cases = rows.filter((r) => !r.flat && r.doc && status(r).key !== 'empty');
    if (!cases.length) return notify('当前没有已开始的双轨案例');
    const btn = $('exportBatch');
    const entries = [],
      index = [
        [
          'case_id',
          'status',
          'duration_s',
          'events',
          'steps',
          'missing',
          ...dimensions.map((x) => x[0]),
        ],
      ];
    const qa = [
      '# 八项能力核对',
      '“已具备”仅说明存在对应标注，未实际运行评测。未发生的失效或恢复不补造。',
    ];
    const ready = [];
    let bytes = 0;
    loading = true;
    btn.disabled = true;
    try {
      for (const r of rows) {
        const report = status(r),
          caps = r.doc ? coverage(r.doc) : [];
        const row = [
          r.id,
          report.label,
          r.doc?.video.duration ?? '',
          r.doc?.events.length ?? 0,
          r.doc?.events.filter((e) => e.kind === 'fine').length ?? 0,
          report.missing.map((x) => x.label).join('、'),
        ];
        index.push([...row, ...dimensions.map((_, i) => caps[i]?.status || '未开始')]);
        qa.push(
          '## ' + r.id + ' · ' + report.label,
          row[5] || '无缺项',
          ...caps.map((x) => x.number + ' ' + x.name + ' · ' + x.status + ' · ' + x.reason)
        );
        if (!cases.includes(r) || r.errors.length) continue;
        btn.textContent = '提取 ' + r.id + '…';
        const blob = await r.video.read('video/mp4');
        if ((await digest(blob)) !== r.doc.video.sha256) throw Error(r.id + ' 视频已变更，请重新打开');
        const src = URL.createObjectURL(blob);
        try {
          const data = await exportCase(r.doc, r.id, report, src);
          for (const [key, value] of data) {
            bytes += value.length;
            if (bytes > 512 * 1024 * 1024) throw Error('证据图总量过大，请改为逐例导出');
            entries.push(['行为树标注_v1/' + r.id + '/' + key, value]);
          }
          ready.push(r);
        } finally {
          URL.revokeObjectURL(src);
        }
      }
      if (!ready.length) throw Error('没有三路素材齐全的已标案例，请先补齐文件');
      const add = (name, value) => entries.push(['行为树标注_v1/' + name, value]);
      add('仅审核_映射.json', json(mapping(ready)));
      add('index.csv', '\uFEFF' + index.map(toText).join('\r\n'));
      add('qa.md', qa.join('\n\n') + '\n');
      add(
        'replay_manifest.json',
        json({
          interval_s: 1,
          clock: 'video',
          modes: ['given', 'generate'],
          embedded_audio: false,
          assistant_audio: false,
          history: 'ended_turns_only',
          private_files: [
            '仅审核_映射.json',
            'meta.json',
            'plan.json',
            'events.jsonl',
            'states.jsonl',
            'guidance.jsonl',
            'deviations.jsonl',
            'dialogue.jsonl',
            'evidence/',
          ],
          eligible: ready
            .filter((r) => status(r).key === 'done' && r.doc.astra?.safe && r.doc.astra.knownAt === 0)
            .map((r) => r.id),
        })
      );
      saveZIP('Astra-内部审核-' + ready.length + '例.zip', makeZip(entries));
      notify('已汇总 ' + ready.length + ' 例，未开始或缺素材的案例仅列入进度表');
    } finally {
      loading = false;
      btn.disabled = false;
      btn.textContent = '汇总审核 ZIP';
    }
  }

  function exportMap() {
    download('仅审核_映射.json', json(mapping(rows.filter((r) => !r.flat))));
  }
  return {
    updateCatalogControls,
    overview: () => audit(ctx, 'overview'),
    restoreDataset,
    restoreVideo: () => resumePlace(lastPlace(S.doc.video.id)),
    onDoc,
    attach,
    mute,
    caption,
    check,
    deliver,
    batch,
    exportMap,
    auto: () => autoSheet(ctx, selected),
    active: () => !!selected,
    report: () => status(selected),
    reviewStatus: () => reviewStatus(selected),
    busy: () => loading,
  };
}
