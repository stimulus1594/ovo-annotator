import { audit } from './audit.mjs';
import { $, esc, click, notify, download } from './ui.mjs';
import { zipEntries, folderEntries, catalog, mapping, waveInfo, makeZip } from './case-files.mjs';
import { progress, statusNames, coverage, dimensions } from './progress.mjs';
import { inspect } from './media.mjs';
import { round } from './core.mjs';
import * as db from './storage.mjs';
import { reviewSheet, autoSheet, speechSheet } from './astra-panel.mjs';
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
  const { S, media, hasDraft, openVideo, switchDoc, side, openPanel } = ctx;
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
  const status = (r) => progress(r.doc, r.errors, r.flat);
  function panel(open) {
    $('casePanel').hidden = !open;
    work.classList.toggle('withCases', open);
    $('showCases').setAttribute('aria-expanded', String(open));
    $('showCases').hidden = !rows.length;
    requestAnimationFrame(() => media.timeline());
  }
  function refresh(scroll = false) {
    if (!rows.length) return;
    const keep = new Set(
      Array.from(
        $('caseList').querySelectorAll('details[open]'),
        (el) => el.closest('[data-row]').dataset.row
      )
    );
    const list = rows.map((r) => ({ r, ...status(r) }));
    $('caseCount').textContent = rows.length + ' 例';
    const q = $('caseSearch').value.trim().toLowerCase();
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
    <div class="caseTags">${missing.slice(0, 2).map(tag).join('') || '<span>✓ 核对通过</span>'}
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
    $('showCases').querySelector('span').textContent = `案例 ${done}/${rows.length}`;
    $('nextCase').disabled = done === rows.length;
    if (scroll) {
      const el = $('caseList').querySelector('[data-current=true]');
      if (el) $('caseList').scrollTop = el.offsetTop - 4;
    }
  }
  function onDoc() {
    if (!selected || S.doc?.video.id !== selected.videoInfo?.id) return;
    selected.doc = S.doc;
    try {
      localStorage.setItem('ovo:lastCase', S.doc.video.id);
      localStorage.setItem(rowKey(selected), JSON.stringify([S.doc.video, S.doc.author]));
    } catch {}
    refresh();
    sync(true);
  }
  function attach(r) {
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
    track.hidden = $('astraCheck').hidden = $('astraAudit').hidden = !r;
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
  async function loadRow(r) {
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
      const resume = r.doc?.video.id === info.id ? r.doc.author : null;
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
      if (old && old !== r) for (const role of roles) delete old[role + 'Blob'];
    } catch (err) {
      URL.revokeObjectURL(src);
      throw err;
    }
  }
  const blockedDuringLoad = () => ctx.working() || hasDraft() || ctx.failed();
  async function choose(r, scroll = true) {
    if (!r || blocked()) return false;
    if (r === selected) return true;
    loading = true;
    media.pause();
    $('caseList').setAttribute('aria-busy', 'true');
    $('caseCount').textContent = '读取 ' + r.id + '…';
    try {
      await loadRow(r);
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
  async function loadFiles(files) {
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
    filter = '';
    $('caseSearch').value = '';
    panel(true);
    refresh();
    const last = localStorage.getItem('ovo:lastCase') || db.previous()[0];
    const first =
      rows.find((r) => r.video && r.doc?.video.id === last) ||
      rows.find((r) => r.video && !r.errors.length) ||
      rows.find((r) => r.video);
    notify('已识别 ' + rows.length + ' 个案例，正在读取首个可用视频');
    if (first) await choose(first);
  }
  function jump(m) {
    if (!m || hasDraft()) return;
    if (m.tab === 'media') return notify(m.label + '，补齐素材后请重新选择目录');
    if (m.tab.startsWith('audit:')) return audit(ctx, m.tab.split(':')[1]);
    if (m.tab === 'visual') {
      const w = S.doc.windows?.find((w) => w.id === m.id);
      if (w?.cueTrack?.length) return side.selectVisual(w.id, w.cueTrack[0].time);
    }
    if (m.tab === 'guide') return side.editGuide(m.id);
    if (m.tab === 'event') return side.select(m.id);
    if (['window', 'tree'].includes(m.tab)) return openPanel(m.tab, m.id);
    if (m.tab === 'speech') return speechSheet(ctx);
    if (m.tab === 'check') return check();
    $(m.tab)?.click();
  }
  function check() {
    if (selected && !hasDraft()) reviewSheet(ctx, selected, status(selected), jump);
  }
  click('astraCheck', check);
  click('astraAudit', () => audit(ctx));
  click('chooseDirectory', () => {
    if (!blocked()) $('folderInput').click();
  });
  click('chooseZip', () => {
    if (!blocked()) $('zipInput').click();
  });
  for (const id of ['folderInput', 'zipInput', 'reviewInput']) {
    $(id).onchange = wrap(async () => {
      const list = Array.from($(id).files);
      $(id).value = '';
      if (!list.length || blocked()) return;
      const files = id === 'folderInput' ? folderEntries(list) : await zipEntries(list[0]);
      if (id !== 'reviewInput') return loadFiles(files);
      if (!selected) throw Error('请先打开案例');
      const target = S.doc;
      const d = await importCase(files, target.video, selected.id);
      if (target !== S.doc || blocked()) return;
      d.author = db.unique(d.video.id, d.author);
      switchDoc(d, true);
      notify('已另存 Astra 审核稿，原稿保留');
    });
  }
  click('showCases', () => panel($('casePanel').hidden));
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
    const b = e.target.closest('button'),
      el = b?.closest('[data-row]');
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
        ...dimensions.map((x) => x[0]),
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
          ...(r.doc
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
    const entries = await exportCase(doc, r.id, status(r), v.src);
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
    busy: () => loading,
  };
}
