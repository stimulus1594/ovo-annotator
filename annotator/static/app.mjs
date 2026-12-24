import {
  kinds,
  samples,
  sampleAuthor,
  blank,
  round,
  readDoc,
  score,
  issues,
  between,
  ratings,
  comparisonSpan,
} from './core.mjs';
import { $, esc, click, bind, icon, modal, opts, notify, download } from './ui.mjs';
import { player, inspect, sample } from './media.mjs';
import { sidebar } from './side.mjs';
import * as db from './storage.mjs';
import { reviewPanel } from './review.mjs';
import { dependencyGraph } from './behavior.mjs';
import { liveTree } from './live-tree.mjs';
import { guideRows } from './guidance.mjs';
import { dataset } from './dataset.mjs';
import { predicting, showPrediction, startPrediction } from './prediction.mjs';
import { invalidateReview } from './progress.mjs';

document.querySelectorAll('[data-i]').forEach((el) => (el.outerHTML = icon(el.dataset.i)));
// The default workspace is for labeling. Old review drafts are still available
// at the explicit review URL, on the same local storage origin.
const reviewMode = new URLSearchParams(location.search).get('review') === '1';
document.body.classList.toggle('annotationOnly', !reviewMode);
$('evaluate').hidden = !reviewMode;
const S = { reviewMode, doc: null, edit: null, range: [], showHistory: true, followTree: true },
  dlg = $('dialog'),
  history = [],
  future = [];
let config = {},
  videos = [],
  url = '',
  failed = false,
  tree,
  collection;
const media = player(S, {
  reviewing: () => side.inPage() || tree?.busy(),
  mute: () => collection?.mute(),
  select: (id) => side.select(id),
  guide: (id) => side.editGuide(id),
  selectVisual: (id, time) => side.selectVisual(id, time),
  drawn: (c) => side.drawn(c),
  time: (t) => {
    side.timeChange(t);
    tree?.tick(t);
    collection?.caption(t);
  },
});
const side = sidebar(S, media, commit, () => tree?.preview(),
  node => tree?.focusSaved(node), id => tree?.removeStep(id));
tree = liveTree(S, media, side, commit, layout => rememberChange({ layout }));
const showRecords = reviewMode && reviewPanel(S, media, side, commit, async (id, at) => {
  if (!videos.some((v) => v.id === id)) return notify('当前安装未提供这段案例视频');
  await openVideo(samples[id], sampleAuthor);
  media.seek(at);
}, tree);
collection = dataset({
  S,
  media,
  side,
  commit,
  openVideo,
  library: () => videos,
  switchDoc,
  tree,
  focusGraph: tree.focusGraph,
  hasDraft: () => hasDraft(),
  working: predicting,
  failed: () => failed,
  config: () => config,
  source: () => url,
});
const close = () => dlg.close();
const video = () => S.doc.video;
const currentAuthors = () => db.authors(video().id);
const read = (name) => db.getDoc(video(), name);
const hasDraft = () => {
  if (tree?.busy()) {
    notify('请先完成或取消左侧的依赖编辑');
    return true;
  }
  if (!side.dirty()) return false;
  notify('请先保存或退出右侧编辑');
  return true;
};
const run = (fn) => async () => {
  try {
    await fn();
  } catch (e) {
    notify(e.message);
  }
};
const footer = (id, title) => `<button id="${id}" class="primary">${title}</button>`;

function header() {
  const { author, goal } = S.doc;
  $('title').textContent = video().title;
  $('videos').title = goal || '选择视频';
  $('author').textContent = author;
  $('avatar').textContent = author[0].toUpperCase();
  $('saved').innerHTML = failed
    ? '未保存，请导出'
    : icon('cloud', 16) + (db.builtin(video().id, author) ? '本地样例' : '已保存到本机');
  historyButtons();
  document.title = video().title + ' · OVO 视频标注台';
  if (!failed) collection?.onDoc();
}
function save() {
  try {
    const old = S.doc.author;
    db.persist(S.doc);
    db.remember(S.doc);
    failed = false;
    if (S.doc.author !== old) notify('原稿已保留，另存为「' + S.doc.author + '」');
  } catch {
    failed = true;
    notify('浏览器无法保存，请立即导出标注');
  }
  header();
}
function historyButtons() {
  $('undo').disabled = !history.length;
  $('redo').disabled = !future.length;
}
function rememberChange(entry) {
  history.push(entry);
  if (history.length > 50) history.shift();
  future.length = 0;
  historyButtons();
}
function commit(change) {
  rememberChange({ doc: structuredClone(S.doc) });
  change(S.doc);
  invalidateReview(history.at(-1).doc, S.doc);
  save();
  side.afterCommit();
  return !failed;
}
function restore(from, to) {
  if (!from.length || (tree.busy() && hasDraft())) return;
  if (from.at(-1).layout) {
    to.push({ layout: tree.restoreLayout(from.pop().layout) });
    return historyButtons();
  }
  if (!side.leave()) return;
  to.push({ doc: structuredClone(S.doc) });
  S.doc = { ...from.pop().doc, author: S.doc.author, revision: S.doc.revision };
  save();
  side.list();
}
click('undo', () => restore(history, future));
click('redo', () => restore(future, history));
function switchDoc(doc, newDoc = false) {
  media.pause();
  side.leave(true);
  history.length = 0;
  future.length = 0;
  S.doc = doc;
  S.range = [];
  failed = false;
  if (newDoc) save();
  else {
    db.remember(doc);
    header();
  }
  side.reset();
}
async function openVideo(info, author, supplied, row = null) {
  if (!row && collection.busy()) return notify('案例正在读取，请稍候');
  const prev = url,
    next = supplied || (await db.videoURL(info.id));
  const name = author || db.authors(info.id)[0] || '我的标注';
  const doc = db.getDoc(info, name);
  media.pause();
  collection.attach(row);
  switchDoc(doc, !db.authors(info.id).includes(name));
  url = next;
  await media.open(url, info.id === 'gpu' ? 15.5 : 0);
  if (prev.startsWith('blob:')) URL.revokeObjectURL(prev);
}
function chooseVideos() {
  if (hasDraft()) return;
  modal(
    '视频库',
    videos
      .map(
        (
          v,
          i
        ) => `<button class="choice ${v.id === S.doc?.video.id ? 'active' : ''}" data-video="${i}">${icon('film', 21)}
    <span>${esc(v.title)}<small>${esc(v.source)} · ${v.duration} 秒</small></span><span class="flex"></span>${icon('chev')}</button>`
      )
      .join('') + footer('moreVideo', '导入本地视频')
  );
  bind(dlg, '[data-video]', (el) => {
    close();
    run(() => openVideo(videos[el.dataset.video]))();
  });
  click('moreVideo', () => {
    close();
    $('fileVideo').click();
  });
}
click('videos', chooseVideos);
click('task', () => {
  if (!S.doc || hasDraft()) return;
  if (S.reviewMode && collection.active()) return collection.check({ tab: 'task' });
  const a = S.doc.astra || {};
  const tracks = ['user', 'assistant'].filter((role) => video().tracks?.[role]);
  const fields = tracks.map((role) => `<label>${role === 'user' ? '人声' : '豆包'}偏移（毫秒）
    <input type="number" id="${role}Offset" step="any" value="${esc(a[role + 'Offset'] ?? 0)}"></label>`);
  modal(
    '任务目标',
    `<label>要完成什么<textarea id="goal" maxlength="300" placeholder="例如，装入胶囊并启动萃取">${esc(S.doc.goal)}</textarea></label>
    ${fields.length ? `<details><summary>调整音轨同步</summary><div class="row">${fields.join('')}</div>
      <small>正值延后，负值提前。预标也会使用校正后的音轨。</small></details>` : ''}` +
      footer('setGoal', '保存')
  );
  click('setGoal', () => {
    const goal = $('goal').value.trim();
    if (!goal) return notify('请输入目标');
    const offsets = {};
    for (const role of tracks) {
      const key = role + 'Offset', value = $(key).valueAsNumber;
      if (!between(value, -video().duration * 1000, video().duration * 1000))
        return notify('音轨偏移不能超过视频时长');
      if (value !== (a[key] || 0)) offsets[key] = value;
    }
    close();
    if (goal !== S.doc.goal || Object.keys(offsets).length)
      commit((d) => {
        if (goal !== d.goal && S.reviewMode) d.events.forEach((e) => (e.reviewed = false));
        d.goal = goal;
        if (Object.keys(offsets).length) d.astra = { ...a, ...offsets, voiceReview: false, safe: false };
      });
  });
});
click('authors', () => {
  if (!S.doc || hasDraft()) return;
  const names = currentAuthors();
  modal(
    '切换标注稿',
    `<p>同一视频按标注人独立保存。新建空白稿可从头盲标，修改内置稿会自动保留原稿。</p>
    ${names
      .map((a, i) => {
        const d = read(a);
        return `<button class="choice ${a === S.doc.author ? 'active' : ''}" data-author="${i}">${icon(d.run ? 'spark' : 'pen')}<span>${esc(a)}<small>${d.events.length} 条 · 已确认 ${d.events.filter((e) => e.reviewed).length} 条${d.run ? ' · ' + esc(d.run.model) : ''}</small></span></button>`;
      })
      .join('')}
    <label>新标注人或版本名<input id="newName" maxlength="40" placeholder="例如，小林 · 第一轮"></label>
    <div class="row"><button class="flex" id="copy">${icon('copy')}复制当前稿</button><button class="primary flex" id="create">新建空白稿</button></div>`
  );
  bind(dlg, '[data-author]', (el) => {
    close();
    switchDoc(read(names[el.dataset.author]));
  });
  function create(copy) {
    const name = $('newName').value.trim();
    if (!name || names.includes(name)) return notify('请填写未使用的名字');
    const doc = copy ? structuredClone(S.doc) : { ...blank(video(), name), goal: S.doc.goal };
    doc.author = name;
    if (copy)
      doc.events.forEach((e) => {
        e.reviewed = false;
        delete e.cueRating;
      });
    close();
    switchDoc(doc, true);
    if (!copy) media.seek(0);
  }
  click('copy', () => create(true));
  click('create', () => create(false));
});
click('upload', () => {
  if (hasDraft()) return;
  modal(
    '导入',
    `<button class="choice" id="uploadVideo">${icon('video', 22)}<span>本地视频<small>MP4、WebM 等浏览器可播放格式</small></span></button>
    <button class="choice" id="uploadDoc" ${S.doc ? '' : 'disabled'}>${icon('mark', 22)}<span>同一视频的标注稿<small>导入一条 OVO JSON 或 JSONL，单独存为新稿</small></span></button>
    ${collection.active() ? '<button class="choice" id="pickReview">导入当前案例的 Astra 标注包</button>' : ''}
    <p>标注稿保存在当前浏览器。目录和 ZIP 中的素材仅在本次打开时读取。预标时只发送确认选择的内容。</p>`
  );
  if ($('pickReview')) click('pickReview', () => {
    close();
    $('reviewInput').click();
  });
  click('uploadVideo', () => {
    close();
    $('fileVideo').click();
  });
  click('uploadDoc', () => {
    close();
    $('fileDoc').click();
  });
});
$('fileVideo').onchange = run(async () => {
  const file = $('fileVideo').files[0];
  $('fileVideo').value = '';
  if (!file) return;
  const src = URL.createObjectURL(file);
  try {
    notify('正在检查视频并保存本地副本…');
    const temp = await inspect(src);
    const info = await db.importVideo(file, round(temp.duration));
    if (!videos.some((v) => v.id === info.id)) videos.push(info);
    await openVideo(info);
    notify('视频已载入，点击标题旁的笔可设置任务要求');
    if (!S.doc.goal) $('task').click();
  } finally {
    URL.revokeObjectURL(src);
  }
});
$('fileDoc').onchange = run(async () => {
  const file = $('fileDoc').files[0];
  $('fileDoc').value = '';
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) throw Error('标注文件超过 8 MB');
  const d = readDoc(JSON.parse(await file.text()), video());
  d.author = db.unique(video().id, d.author);
  switchDoc(d, true);
  notify('已另存为「' + d.author + '」');
});
const visualPending = (doc) =>
  (doc.windows || []).filter((w) => (w.visualOnly || w.cueTrack?.length) && !w.visualReviewed).length;
click('export', () => {
  if (!S.doc || hasDraft()) return;
  const doc = S.doc,
    notes = issues(doc),
    pending = doc.events.filter((e) => !e.reviewed).length;
  const report = collection.active() ? collection.report() : null;
  const state =
    !notes.length &&
    pending === 0 &&
    !guideRows(doc).some((w) => w.promptDraft) &&
    !visualPending(doc) &&
    (!report || (report.key === 'done' && collection.reviewStatus().key === 'done'))
      ? 'reviewed'
      : 'draft';
  modal(
    '导出标注',
    !reviewMode ?
    `<div class="panel"><h3>${esc(video().title)} · ${esc(doc.author)}</h3>
    <p>${doc.events.length} 条操作标注 · ${guideRows(doc).length} 条提示 · ${(doc.windows || []).filter(w => w.visualOnly || w.cueTrack?.length).length} 条逐秒视觉标注</p>
    ${report?.missing.length ? `<small>待补 · ${esc(report.missing.map((m) => m.label).join('、'))}</small>` : ''}
    </div>
    <div class="row"><button id="json" class="flex">下载 JSON</button>
      <button class="primary flex" id="jsonl">${icon('download')}下载 JSONL</button></div>
    ${report ? '<button id="deliverAstra">下载 Astra 标注包</button>' : ''}
    <small>包含当前稿和草稿数据，不含原视频。${report ? 'Astra 包另含定位证据图和历史记录。' : ''}</small>` :
    `<div class="panel"><h3>${esc(video().title)} · ${esc(doc.author)}</h3>
    <p>${doc.events.length} 条操作标注，${guideRows(doc).length} 条多模态提示，${visualPending(doc)} 条视觉标注待复核，${notes.length} 项需修正，${pending} 条待复核。将以${state === 'draft' ? '草稿' : '已审核'}状态导出。</p></div>
    <p>JSONL 每行一个视频，包含来源、起止秒数、层级关系、纠正提示、坐标和审核状态。视频文件单独保留。</p>
    <div class="row"><button id="json" class="flex">下载 JSON</button><button class="primary flex" id="jsonl">${icon('download')}下载 JSONL</button></div>
    ${
      report
        ? `<div class="panel"><h3>案例进度 · ${report.label}</h3><p>${esc(report.missing.map((x) => x.label).join('、') || '核对通过')}</p>
      <button id="deliverAstra">导出 Astra 审核 ZIP</button>
      ${video().flat ? '' : '<button id="exportMapping">下载仅审核映射</button><button id="exportBatch">汇总审核 ZIP</button>'}
      <small>单例包包含参考答案和定位证据图。汇总包还会包含当前目录已开始案例的草稿、进度表与映射。映射含真实目录名，两者都仅供内部复核。原始音视频保留在本地。</small></div>`
        : ''
    }`
  );
  if (report) {
    click(
      'deliverAstra',
      run(async () => {
        const b = $('deliverAstra');
        b.disabled = true;
        b.textContent = '整理证据…';
        try {
          await collection.deliver();
          close();
        } finally {
          b.disabled = false;
          b.textContent = reviewMode ? '导出 Astra 审核 ZIP' : '下载 Astra 标注包';
        }
      })
    );
    if ($('exportMapping')) {
      click('exportMapping', collection.exportMap);
      click('exportBatch', run(collection.batch));
    }
  }
  for (const format of ['json', 'jsonl'])
    click(format, () => {
      download(
        video().title + '-' + doc.author + '.' + format,
        JSON.stringify(
          { ...doc, state, dependencyGraph: dependencyGraph(doc) },
          null,
          format === 'json' ? 2 : 0
        ) + '\n'
      );
      close();
    });
});
click('markIn', () => side.mark(0));
click('markOut', () => side.mark(1));

function auto() {
  if (predicting()) return showPrediction();
  if (!S.doc || hasDraft() || collection.busy()) return;
  media.pause();
  if (collection.active()) return collection.auto();
  if (config.offline) {
    modal(
      '离线标注',
      '<p>离线版可手工标注、复核和导出。显卡和 GoPro 样片附带 GPT-6.3 试标结果，在右上角的稿件列表中查看。</p><p>要生成新的预标，请打开对应系统的 OVO 应用并使用本机账号。</p>' +
        footer('showCopies', '查看稿件')
    );
    click('showCopies', () => {
      close();
      $('authors').click();
    });
    return;
  }
  const duration = video().duration,
    limited = duration > 60;
  const a = S.range[0] ?? (limited ? Math.min(media.now(), duration - 30) : 0);
  const b = S.range[1] ?? (limited ? Math.min(round(a + 30), duration) : duration);
  modal(
    'GPT-6.3 自动预标',
    `<label>任务目标与要求<textarea maxlength="300" id="aiGoal" placeholder="例如，取下并更换电池">${esc(S.doc.goal)}</textarea></label>
    <div class="row"><label>开始（秒）<input id="aiStart" type="number" step=".001" value="${a}"></label><label>结束（秒）<input id="aiEnd" type="number" step=".001" value="${b}"></label></div>
    <div class="panel"><h3>${esc(config.model)} · ${esc(config.provider || '未连接')}</h3>
      <p>最多 60 秒，每秒约 2 帧，最多 60 帧。仅发送任务要求、时间与抽取的 JPEG 画面，不发音轨和现有标签。调用会使用当前账号额度。</p>
      <small>${config.provider ? '新建待审稿，原有标注不变。请重点核查短动作、方向和物体身份。' : '请登录 Codex CLI 或配置 OPENAI_API_KEY 后重启服务。'}</small></div>
      <p id="aiStatus" role="status"></p>${footer('generate', '开始预标')}`
  );
  $('generate').disabled = !config.provider;
  click('generate', async () => {
    const start = round($('aiStart').valueAsNumber),
      end = round($('aiEnd').valueAsNumber),
      goal = $('aiGoal').value.trim();
    const status = $('aiStatus'),
      target = S.doc,
      rev = target.revision;
    if (
      !goal ||
      !between(start, 0, duration) ||
      !between(end, 0, duration) ||
      end - start < 0.01 ||
      end - start > 60.001
    ) {
      status.textContent = '请填写目标，选择视频内不超过 60 秒的时段。';
      return;
    }
    const job = startPrediction({
      start,
      end,
      title: target.video.title,
      kind: '画面预标',
      stream: config.predictionProgress,
    });
    try {
      const frames = await sample(
        url,
        start,
        end,
        (i, n) => job.report('本地抽帧', i + ' / ' + n + ' 帧'),
        60,
        job.signal
      );
      const { events, ...run } = await job.predict({ goal, start, end, frames });
      const name = db.unique(
        target.video.id,
        'GPT-6.3 · ' + new Date().toLocaleTimeString('zh-CN', { hour12: false })
      );
      const doc = readDoc({ ...blank(target.video, name), goal, events, run }, target.video);
      db.persist(doc);
      if (job.visible() && target === S.doc && rev === target.revision && !side.dirty() && !tree.busy()) {
        close();
        switchDoc(doc);
        media.seek(start);
      }
      if (job.visible()) close();
      notify('已另存 ' + events.length + ' 条候选至「' + name + '」');
    } catch (e) {
      job.fail(e);
    } finally {
      job.finish();
    }
  });
}
click('auto', auto);
function qualityCheck() {
  if (!S.doc || hasDraft()) return;
  media.pause();
  const names = currentAuthors(),
    doc = S.doc;
  const flags = issues(doc),
    pending = doc.events.filter((e) => !e.reviewed);
  const votes = ratings(doc);
  const buttons = flags.map(
    (f) =>
      `<button data-flag="${esc(f.id)}">${esc(doc.events.find((e) => e.id === f.id)?.label)} · ${f.msg}</button>`
  );
  const options = names.map((n) => [n, n]);
  const reference = names.includes(sampleAuthor) ? sampleAuthor : names.find((n) => n !== doc.author);
  const candidate = doc.author === reference ? names.find((n) => n !== reference) : doc.author;
  modal(
    '标注质检',
    `<div class="panel"><h3>当前稿 · ${esc(doc.author)}</h3>
    <p>${doc.events.length} 条操作标注，${guideRows(doc).length} 条多模态提示，${visualPending(doc)} 条视觉标注待复核，${flags.length} 项需修正，${pending.length} 条待复核。${!flags.length && !pending.length && !guideRows(doc).some((w) => w.promptDraft) && !visualPending(doc) && (!collection.active() || collection.report().key === 'done') ? '已通过本稿检查。' : '未完成审核，导出时保留草稿状态。'}</p>
    ${
      collection.active()
        ? '<p>案例缺项　' +
          esc(
            collection
              .report()
              .missing.map((m) => m.label)
              .join('、') || '无'
          ) +
          '</p>'
        : ''
    }
    ${Object.values(votes).some(Boolean) ? `<small>图示对照 · 有帮助 ${votes.helpful}，无增益 ${votes.neutral}，误导 ${votes.misleading}，不确定 ${votes.uncertain}，未评 ${votes.pending}</small>` : ''}
    <div class="minirow">${buttons.join('')}${pending.length ? `<button data-flag="${esc(pending[0].id)}">复核下一条 ${icon('chev', 13)}</button>` : ''}</div></div>
    <div class="row"><button id="previewDependencies">${icon('graph', 16)}依赖预览</button>
    ${collection.active() ? '<button id="checkItems">八项核对</button>' : '<button id="inspectStates">状态记录</button>'}</div>
    ${
      names.length >= 2
        ? `<details id="compareDrafts"><summary>对比两份标注稿</summary><div class="row"><label>参考稿<select id="ref">${opts(options, reference)}</select></label>
      <label>对照稿<select id="pred">${opts(options, candidate)}</select></label></div><div id="results" class="stack"></div></details>`
        : `<p>在右上角新建另一份稿件，或导入同一视频的独立标注，即可对比时间、错误和视觉提示。</p>`
    }`,
    true
  );
  click('previewDependencies', () => {
    close();
    showRecords('graph');
  });
  if ($('inspectStates')) click('inspectStates', () => {
    close();
    showRecords('change');
  });
  if ($('checkItems')) click('checkItems', () => {
    close();
    collection.overview();
  });
  bind(dlg, '[data-flag]', (b) => {
    close();
    if (b.dataset.flag) side.select(b.dataset.flag);
    else $('task').click();
  });
  if (names.length < 2) return;
  function compare() {
    const ref = read($('ref').value),
      pred = read($('pred').value);
    if (ref.author === pred.author) {
      $('results').textContent = '请选两份不同的标注稿。';
      return;
    }
    const info = pred.run;
    const span = comparisonSpan(pred);
    const summary = score(ref, pred, span);
    const percent = (n) => (n == null ? '—' : (n * 100).toFixed(1) + '%');
    const labels = { ...kinds, cue: '视觉提示' };
    const misses = [];
    for (const [kind, m] of Object.entries(summary)) {
      if (kind === 'cue' && !summary.error.hits) continue;
      for (const [d, ids, tag] of [
        [ref, m.missed, '漏标'],
        [pred, m.extra, '多标'],
      ]) {
        for (const id of ids) {
          const e = d.events.find((x) => x.id === id);
          misses.push({ d, e, tag: kind === 'cue' ? '图示' + tag : tag });
        }
      }
    }
    $('results').innerHTML =
      `${info ? `<p>${esc(info.model)} · ${esc(info.frameCount)} 帧 · ${esc(info.start)}–${esc(info.end)} 秒 · 耗时 ${esc(info.seconds)} 秒</p>` : ''}
      ${ref.goal !== pred.goal ? '<p class="warn">两稿任务目标不同，请先核对。</p>' : ''}
      ${span ? '<p class="warn">仅对比对照稿预标时段，两份稿件的事件均裁到该时段。</p>' : ''}
      <div style="overflow:auto"><table><thead><tr><th>维度</th><th>命中 / 参考</th><th>精确率</th><th>召回率</th><th>F1</th><th>平均 IoU</th></tr></thead>
      <tbody>${Object.entries(summary)
        .map(
          ([k, m]) =>
            `<tr><td>${labels[k]}</td><td>${m.hits} / ${m.ref}</td><td>${percent(m.precision)}</td><td>${percent(m.recall)}</td><td><b>${percent(m.f1)}</b></td><td>${percent(m.meanIoU)}</td></tr>`
        )
        .join('')}</tbody></table></div>
      <p>同层时间交并比 ≥ 0.5，一对一匹配。报错须同类别，视觉提示另查时刻、落点和方向。粗细标与问答仅测时间，内容需人工复核。分母为零显示 —。内置示例未经双人审核。</p>
      <details><summary>查看分歧（${misses.length}）</summary><div class="minirow" style="margin-top:8px">${misses.map(({ e, tag }, i) => `<button data-miss="${i}">${tag} · ${e.start}s ${esc(e.label)}</button>`).join('')}</div></details>
      <button id="downloadScore">${icon('download')}导出对比明细</button>`;
    bind(dlg, '[data-miss]', (b) => {
      const { d, e } = misses[b.dataset.miss];
      close();
      switchDoc(d);
      side.select(e.id);
    });
    click('downloadScore', () =>
      download(
        video().title + '-标注对比.json',
        JSON.stringify(
          { reference: ref, candidate: pred, span, summary, ratings: ratings(pred) },
          null,
          2
        )
      )
    );
  }
  $('ref').onchange = $('pred').onchange = compare;
  $('compareDrafts').ontoggle = () => {
    if ($('compareDrafts')?.open && !$('results').childElementCount) compare();
  };
}
if (reviewMode) click('evaluate', qualityCheck);
click('help', () => {
  media.pause();
  if (!reviewMode) return modal('标注指南',
    `<div class="guide stack">
      <div><h3>打开素材</h3><p>点「选择目录」或「打开 ZIP」载入案例，单个视频从「导入」打开。顶部「案例列表」可展开或收起列表。点标题旁的铅笔填写任务目标。</p></div>
      <div><h3>标时间和动作</h3><p>按 I、O 定起止，按 N 新增。粗标写阶段，细标写动作并选择所属阶段。单击右侧条目定位视频，双击编辑。按 E 标报错，按 M 标多模态提示。保存细标或提示后可逐秒标位置。</p></div>
      <div><h3>行为树与依赖图</h3><p>宽屏并排显示两张图，窄屏点图名切换。在行为树里直接把细步骤拖入目标阶段的色框即可改归属，依赖图中拖卡片调整位置，从蓝点拖到后续节点连线。双击空白新建步骤，双击步骤编辑。点线可拖白点改接。拖入已有前置的步骤时，松到「与」或「或」即可组合。按住 Shift 依次选中两张或更多步骤卡片，再点「与 AND」或「或 OR」。选中的卡片都会连到新菱形。需要后续步骤时，从菱形蓝点向外连线。选中箭头再删除只断开该依赖。</p></div>
      <div><h3>保存与导出</h3><p>点「保存标注」写入本机，没标完可存草稿。案例列表点缺项可直接补标。用「导出标注」带走数据，原视频单独保存。</p></div>
    </div>`
  );
  modal(
    '标注指南',
    `<div class="guide stack">
    <div><h3>Astra 数据集</h3><p>选择目录或打开 ZIP。按状态筛选，点击缺项标签定位。红色为未开始，黄色为部分完成，绿色为已补齐并复核。先独立看画面、听人声，在「逐项审核」核对八项标注，再对照豆包。点击顶部「标注」「案例核对」「逐项审核」切换右栏。逐项审核中选择「指导与多模态提示」，点证据时间回看原片，点「更改证据」搜索、调整勾选。导出前核对内部审核包的证据图与映射。</p></div>
    <div><h3>先写目标，再定粒度</h3><p>点击视频标题旁的笔，写明任务与终态。只做流程索引时标阶段就够了。要评步骤、纠错或问答接续时，补上相关细动作。时间取首个可见动作至结果可见或尝试结束，片尾截断要备注。</p></div>
    <div><h3>粗标 · 一个子目标</h3><p>例如打开电池仓、取出电池、装入电池。只有目标变化才分段。停顿、换手和重试留在本阶段。</p></div>
    <div><h3>细标 · 一个可独立核验的结果</h3><p>用“动词＋对象”命名，写明结果并关联阶段。例如抽出电池，以电池离开仓口为证。同一目标的反复尝试合并，可并行动作允许重叠。抽帧猜测必须回看原视频。</p></div>
    <div><h3>标注列表</h3><p>单击右侧条目，视频暂停并跳到该条的开始时间。双击条目或聚焦后按 Enter 打开编辑。多模态提示列表也可以这样操作。</p></div>
    <div><h3>行为树</h3><p>宽屏同时显示行为树与依赖图，窄屏可切换。在行为树中查看阶段和细步骤。点步骤可定位视频并打开标注。把细步骤直接拖入目标阶段的色框。整个框亮起后松手即可，操作可撤销。</p></div>
    <div><h3>依赖图</h3><p>依赖图列出全部步骤及依赖。跨阶段用虚线，折叠行为树不影响连线。拖动节点排版，从步骤下方的蓝点拖到后续步骤或菱形可连线。双击空白可新建步骤。按住 Shift 依次点选至少两张步骤卡片，再点工具栏「与 AND」或「或 OR」生成汇合节点。可从新菱形下方的蓝点继续连线。选中箭头再删除可断开该依赖，选中菱形再删除会移除整组条件。时间轴支持撤销。</p></div>
    <div><h3>复核步骤</h3><p>点图下的「核验」记录依赖判断。执行结果可在「逐项审核 → 执行状态」或「标注质检 → 状态记录」核对。动作结束后默认待核验，有证据再记完成。结果失效时记录原因，恢复后给同一步追加完成证据。</p></div>
    <div><h3>多模态提示</h3><p>在右侧打开多模态提示，或点时间轴的提示轨。I、O 选时段，按 M 新建。文字与语音按提示时段保存。保存后点“逐秒标注位置”补充图示。语音台词可单写，留空时使用指导语。试听仅用本机中文语音。无需先标错误。</p></div>
    <div><h3>操作报错</h3><p>关联目标细动作，写纠正语。设提示结束时间并回放。位置不明时写原因。</p></div>
    <div><h3>逐秒视觉标注</h3><p>保存细标后点“新建逐秒视觉标注”，选择起止时间。从起点每隔 1 秒检查一帧，分别标点、画框或选“不可见”。不会沿用上一秒的位置。全部标完后点“确认复核”。</p></div>
    <div><h3>问答与疑问</h3><p>问答记原话、预期答复与后续动作。遮挡、音画缺失或判断争议请记为“疑问”，补证后再确认。显卡样片只保留用户提问声，GoPro 样片无声。</p></div>
    <div><h3>标注对照与交付</h3><p>右上角切换或新建独立稿。多人用同一视频分别导出 JSONL，再导入到一台机器对照。检查引用和时间范围，逐条确认后再交付。质检比较时间、错误类型和视觉落点，话术和实际帮助效果需另做人工与真人试验。</p></div>
    <div><h3>快捷操作</h3><p><kbd>空格</kbd> 播放暂停　<kbd>←</kbd> <kbd>→</kbd> 微调 0.1 秒　<kbd>I</kbd> <kbd>O</kbd> 入点与出点　<kbd>N</kbd> 新增　<kbd>E</kbd> 报错　<kbd>Esc</kbd> 返回</p><p>也可在空白轨道拖选时段，按住 Shift 可在缩略图上拖选。</p></div></div>`,
    true
  );
});
document.addEventListener('keydown', (e) => {
  if (!S.doc || dlg.open || e.isComposing) return;
  const k = e.key.toLowerCase();
  if (tree.busy() && (k === 'escape' || ((e.metaKey || e.ctrlKey) && k === 's'))) {
    e.preventDefault();
    if (k === 'escape' && tree.cancelOperation()) return;
    const action = k === 'escape' ? 'cancel' : 'save';
    $('liveEvidence').querySelector('[data-rule="' + action + '"]')?.click();
    return;
  }
  if (side.inPage() && (e.metaKey || e.ctrlKey) && k === 's') {
    e.preventDefault();
    $('side').querySelector('#saveCheck,#auSave')?.click();
    return;
  }
  if (k === 'escape') {
    if (media.isDrawing()) media.draw(null);
    else if (S.edit || side.inPage()) {
      if (side.leave()) side.list();
    } else {
      S.range = [];
      media.range();
    }
    return;
  }
  if (e.target.closest('textarea,input,select,[contenteditable]') ||
      (k === ' ' && e.target.closest('button,summary'))) return;
  if (e.metaKey || e.ctrlKey) {
    if (k === 'z') {
      e.preventDefault();
      $(e.shiftKey ? 'redo' : 'undo').click();
    }
    return;
  }
  if (video().astra && ['arrowleft', 'arrowright'].includes(k)) {
    e.preventDefault();
    media.seek($('player').currentTime + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 5 : 1 / 30));
    return;
  }
  if (k === 'm') {
    e.preventDefault();
    side.editGuide();
    return;
  }
  const keys = {
    ' ': 'play',
    arrowleft: 'prev',
    arrowright: 'next',
    i: 'markIn',
    o: 'markOut',
    n: 'new',
    e: 'report',
  };
  if (Object.hasOwn(keys, k)) {
    e.preventDefault();
    $(keys[k])?.click();
  }
});
window.addEventListener('beforeunload', (e) => {
  if (side.dirty() || tree.busy() || failed || predicting() || collection.busy()) {
    e.preventDefault();
    e.returnValue = '';
  }
});
async function init() {
  config = globalThis.ovoPortable?.config ?? (await (await fetch('/api/config')).json());
  if (config.desktop) {
    // A tab keeps the packaged server alive even while browser timers are suspended.
    const live = new EventSource('/api/hold');
    window.addEventListener('pagehide', () => live.close(), { once: true });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) location.reload();
    });
  }
  if (config.offline) $('auto').querySelector('span').textContent = '离线试标';
  videos = config.samples.map((id) => samples[id]);
  try {
    videos.push(...(await db.openLibrary()));
  } catch (e) {
    notify(e.message);
  }
  await db.loadTrials(config.samples);
  const [id, name] = db.previous();
  if (await collection.restoreDataset(id, name)) return;
  collection.updateCatalogControls();
  const info = videos.find((v) => v.id === id) || videos[0];
  if (info) {
    await openVideo(info, id === info.id && db.authors(id).includes(name) ? name : undefined);
    if (id === info.id) collection.restoreVideo();
  } else chooseVideos();
}
init().catch((e) => {
  notify(e.message);
  console.error(e);
});
