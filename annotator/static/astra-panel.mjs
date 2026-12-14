import { startPrediction } from './prediction.mjs';
import { $, esc, click, bind, modal, opts, notify, download } from './ui.mjs';
import { between, round, readDoc } from './core.mjs';
import { gaps } from './progress.mjs';
import { visualSamples } from './visual-track.mjs';
import { sample } from './media.mjs';
import { audioClip } from './case-files.mjs';
import { predictionDoc } from './astra-format.mjs';
import * as db from './storage.mjs';
const close = () => $('dialog').close();
const check = (id, label, on) =>
  `<label><input type="checkbox" id="${id}" ${on ? 'checked' : ''}>${label}</label>`;
const num = (id, label, value, placeholder = '') =>
  `<label class="flex">${label}<input type="number" step=".001" id="${id}" value="${esc(value)}" placeholder="${placeholder}"></label>`;
const text = (id, label, value, placeholder = '') =>
  `<label>${label}<input id="${id}" maxlength="1000" value="${esc(value)}" placeholder="${placeholder}"></label>`;
const lines = (id, label, value) =>
  `<label>${label}<textarea id="${id}" rows="2" maxlength="3000">${esc(value)}</textarea></label>`;
const val = (id) => $(id).value.trim();
const optionList = (xs) => xs.map((x) => [x, x || '待判断']);
const jump = (t, txt) => `<button data-pos="${t}">${esc(txt)}</button>`;
const tracks = [
  ['user', '人声'],
  ['assistant', '豆包'],
];
const trackLines = (d) =>
  tracks
    .map(([role, name]) => {
      const tr = d.video.tracks[role];
      return `<p><b>${name}</b>　${tr ? `${tr.duration} 秒 · ${tr.rate / 1000} kHz · ${tr.channels} 声道 · ${tr.bits} 位` : '未匹配'}</p>`;
    })
    .join('');
export function reviewSheet(ctx, r, status, go) {
  const { S, media, commit } = ctx;
  media.pause();
  const d = S.doc,
    a = d.astra || {},
    v = d.video;
  const notices = Object.entries(a.details || {}).filter(([, x]) => x?.length);
  modal(
    r.id + ' · 案例核对',
    `<div class="caseSheet"><section>
 <div class="cardInfo is-${status.key}"><h3>${esc(r.name)} · ${status.label}</h3>
 <p>${esc(d.author)}　${v.duration} 秒　${v.width} × ${v.height}</p>
 ${status.missing.map((m, i) => `<button data-need="${i}" class="jumpMissing">${esc(m.label)}</button>`).join('') || '已完成标注与复核'}</div>
 <div class="row"><button id="showSpeech">逐句转写（${d.dialogues?.length || 0}）</button><button id="showDecision">指导窗口</button></div>
 <p>${gaps(d)
   .slice(0, 4)
   .map(([a, b]) => `缺 ${a}–${b} 秒`)
   .join('　')}</p>
 ${text('caseGoal', '任务目标', d.goal, '只填写起始时可以知道的目标')}
 <div class="row">${num('knownAt', '目标首次可知（秒）', a.knownAt, '请核对')}<label class="flex">任务结局<select id="outcome">${opts(optionList(['', '成功', '部分完成', '未解决', '无法判断']), a.outcome || '')}</select></label></div>
 ${lines('initial', '初始计划 · 每行一个阶段', a.initial)}
 ${text('success', '总目标验收条件', a.success)}${text('constraints', '任务约束', a.constraints)}${lines('alternatives', '未验证的备选方案 · 每行一项', a.details?.alternatives?.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n'))}${lines('limitations', '待核项与局限', a.limitations)}
 ${notices.length ? `<details><summary>证据、修订与候选分支</summary><pre class="astraPrompt">${esc(JSON.stringify(a.details, null, 2))}</pre></details>` : ''}
 </section><section>
 <div class="panel"><h3>分轨校正</h3>${trackLines(d)}
 <div class="row">${num('userOffset', '人声偏移（毫秒）', a.userOffset || 0)}${num('assistantOffset', '豆包偏移（毫秒）', a.assistantOffset || 0)}</div>
 <small>正值让音轨延后，负值提前。请对照多处声画事件，不能只看时长。</small>
 ${text('syncNote', '同步依据', a.syncNote, '记录口型、操作声、串音或无法核验的原因')}
 <div class="checks">${check('noUser', '已复听，人声轨无可转写内容', a.noUser)}${check('noAssistant', '已复听，豆包轨无可转写内容', a.noAssistant)}</div>
 </div>
 ${lines('comparison', '实际回答与理想指导的对照', a.comparison)}
 <div class="checks">
 ${check('review', '已核对阶段、依赖、执行结果及偏差', a.review)}
 ${check('voiceReview', '已复听两条音轨并核对原话', a.voiceReview)}
 ${check('guideReview', '已遮蔽豆包回答，核对全片指导时机', a.guideReview)}
 ${check('safe', '可用于主测，已排查字幕、串音与答案泄漏（可选）', a.safe)}
 </div><button id="saveCheck" class="primary">保存核对</button></section></div>`,
    true
  );
  const prior = $('dialog').querySelector('.caseSheet');
  const change = () =>
    JSON.stringify(
      Array.from(prior.querySelectorAll('input,textarea,select'), (x) => [x.id, x.value, x.checked])
    );
  const original = change();
  function leave(fn) {
    if (original !== change()) return notify('请先保存核对信息');
    close();
    fn();
  }
  bind(prior, '[data-need]', (el) => {
    const m = status.missing[+el.dataset.need];
    if (m.tab === 'check') {
      const id = {
        目标可知时间: 'knownAt',
        初始计划: 'initial',
        音画同步依据: 'syncNote',
        任务结局: 'outcome',
        实际回答对照: 'comparison',
        行为树与偏差复核: 'review',
        双轨复听: 'voiceReview',
        指导时机复核: 'guideReview',
      }[m.label];
      $(id)?.focus();
      return;
    }
    if (m.tab === 'task') return $('caseGoal').focus();
    leave(() => go(m));
  });
  click('showSpeech', () => leave(() => speechSheet(ctx)));
  click('showDecision', () => leave(() => go({ tab: 'window' })));
  click('saveCheck', () => {
    const next = { ...a, success: val('success') };
    const alts = val('alternatives').split('\n').filter(Boolean);
    next.details = {
      ...a.details,
      alternatives: alts.map((x) => {
        try {
          return x.startsWith('{') ? JSON.parse(x) : x;
        } catch {
          return x;
        }
      }),
    };
    for (const k of ['initial', 'outcome', 'constraints', 'syncNote', 'limitations', 'comparison'])
      next[k] = val(k);
    for (const k of ['noUser', 'noAssistant', 'review', 'voiceReview', 'guideReview', 'safe'])
      next[k] = $(k).checked;
    next.knownAt = val('knownAt') === '' ? null : $('knownAt').valueAsNumber;
    if (next.knownAt != null && !between(next.knownAt, 0, v.duration))
      return notify('请核对目标可知时间');
    for (const [role, name] of tracks) {
      const k = role + 'Offset';
      next[k] = $(k).valueAsNumber;
      if (!between(next[k], -v.duration * 1000, v.duration * 1000)) return notify(name + '偏移超出范围');
      if ((a[k] || 0) !== next[k]) next.voiceReview = next.safe = false;
    }
    if (
      (d.dialogues || []).some((x) =>
        ['用户', '操作者'].includes(x.role) ? next.noUser : next.noAssistant
      )
    )
      return notify('已有转写，不能再勾选该轨无内容');
    const goal = val('caseGoal');
    if (goal.length > 300) return notify('目标请控制在 300 字内');
    commit((doc) => {
      doc.astra = next;
      if (doc.goal !== goal) {
        doc.goal = goal;
        doc.events.forEach((e) => (e.reviewed = false));
        next.safe = false;
      }
    });
    close();
    notify('已保存核对信息，进度已更新');
  });
}
export function speechSheet(ctx, index = -1) {
  const { S, media, commit } = ctx;
  media.pause();
  const d = S.doc,
    list = d.dialogues || [],
    line = list[index] || {};
  const start = line.start ?? S.range[0] ?? media.now(),
    end = line.end ?? S.range[1] ?? Math.min(d.video.duration, round(start + 2));
  modal(
    '逐句转写 · ' + d.video.title,
    `<div class="caseSheet"><section><h3>时间轴 · 共 ${list.length} 句</h3>
 <p>点击时间试听相应音轨。两位说话人可以重叠，听不清处写 [听不清]。</p>
 <div class="sourceLog">${list.map((x, i) => `<div class="record">${jump(i, x.start + 's')}<div class="flex"><b>${esc(x.role)}</b>　${esc(x.text)}<small>${esc(x.intent)}　${esc(x.summary)}</small></div><button data-line="${i}">编辑</button></div>`).join('') || '还没有转写。可先在时间轴选区。'}</div></section>
 <section class="panel"><h3>${index < 0 ? '新增原话' : '编辑原话'}</h3>
 <label>说话人<select id="who">${opts(optionList(['用户', '豆包']), line.role || ($('trackMode').value === 'assistant' ? '豆包' : '用户'))}</select></label>
 <div class="row">${num('speechA', '开始（秒）', start)}${num('speechB', '结束（秒）', end)}</div>
 ${lines('words', '原话', line.text)}${text('meaning', '意图', line.intent)}${text('summary', '概括', line.summary)}
 <label>置信度<select id="confidence">${opts(optionList(['待核', '高', '中', '低']), line.confidence)}</select></label>
 <div class="row"><button class="primary" id="saveSpeech">保存原话</button>${index >= 0 ? '<button class="danger" id="dropSpeech">删除</button>' : ''}<button id="backCheck">返回核对</button></div></section></div>`,
    true
  );
  bind($('dialog'), '[data-line]', (el) => speechSheet(ctx, +el.dataset.line));
  bind($('dialog'), '[data-pos]', (el) => {
    const x = list[+el.dataset.pos];
    close();
    const mode = ['用户', '操作者'].includes(x.role) ? 'user' : 'assistant';
    if (!$('trackMode').querySelector('[value=' + mode + ']').disabled) {
      $('trackMode').value = mode;
      $('trackMode').onchange();
    }
    media.seek(x.start);
    media.play();
  });
  click('backCheck', () => {
    close();
    $('astraCheck').click();
  });
  if (index >= 0)
    click('dropSpeech', () => {
      commit((doc) => doc.dialogues.splice(index, 1));
      speechSheet(ctx);
    });
  click('saveSpeech', () => {
    const role = val('who');
    let seq = 1,
      id = line.role === role ? line.id : null;
    if (!id)
      do {
        id = (role === '用户' ? 'U' : 'A') + String(seq++).padStart(3, '0');
      } while (list.some((x) => x.id === id));
    const item = {
      ...line,
      id,
      start: $('speechA').valueAsNumber,
      end: $('speechB').valueAsNumber,
      text: val('words'),
      role: val('who'),
      intent: val('meaning'),
      summary: val('summary'),
      confidence: val('confidence'),
    };
    if (
      !item.text ||
      !between(item.start, 0, d.video.duration) ||
      !between(item.end, 0, d.video.duration) ||
      item.end <= item.start
    )
      return notify('请填写原话并核对起止时间');
    commit((doc) => {
      (doc.dialogues ??= [])[index < 0 ? list.length : index] = item;
      doc.dialogues.sort((a, b) => a.start - b.start);
      (doc.astra ??= {})[item.role === '用户' ? 'noUser' : 'noAssistant'] = false;
      doc.astra.safe = false;
    });
    speechSheet(ctx);
  });
}
export function autoSheet(ctx, r) {
  const { S, media } = ctx,
    config = ctx.config(),
    target = S.doc,
    video = target.video;
  const optsAudio = !!r.userBlob,
    assistant = !!r.assistantBlob;
  modal(
    'Astra · GPT-6.3 预标',
    `<label>预标内容<select id="profile"><option value="astra">参考标注 · 画面与可选人声</option><option value="astra-assistant" ${assistant ? '' : 'disabled'}>实际回答 · 仅豆包声转写</option></select></label>
 <div class="row">${num('aiStart', '选段开始（秒）', S.range[0] ?? 0)}${num('aiEnd', '结束（秒）', S.range[1] ?? Math.min(video.duration, 600))}</div>
 ${video.duration > 30 ? '<div class="minirow"><button id="try30" data-ai-range>从起点试标 30 秒</button><button id="allTime" data-ai-range>恢复整段</button><small>长视频可能需要几分钟</small></div>' : ''}
 <section id="refInputs">${text('aiGoal', '任务目标（可留空）', target.goal, '留空时只依据素材推断，不发送目录名')}
 ${optsAudio ? check('aiVoice', '附加校正后的人声选段（不含视频内嵌音轨）', false) : ''}</section>
 <div class="panel"><h3>${esc(config.provider || '离线或未连接')} · ${esc(config.model || 'gpt-6.3-astra')}</h3><p id="aiPrivacy"></p>
 <small>一次最多 600 秒。仅点击开始后向模型发送所选数据并使用账号额度。请先核对敏感画面与语音。抽样候选均需复核，无法代替逐帧检查。</small>
 <details><summary>查看实际使用的提示词</summary><pre class="astraPrompt" id="promptText"></pre><button id="savePrompt">下载提示词</button></details></div>
 <p id="aiStatus" role="status">${config.offline ? '离线版可查看提示词，生成新稿请打开桌面应用。' : config.provider ? '' : '请配置 OPENAI_API_KEY 或登录本机 Codex CLI 后重启。'}</p>
 <button class="primary" id="generate" ${!config.provider ? 'disabled' : ''}>开始预标</button>`
  );
  const mode = $('profile'),
    voice = $('aiVoice');
  function paint() {
    const audioOnly = mode.value === 'astra-assistant';
    $('refInputs').hidden = audioOnly;
    $('aiPrivacy').textContent = audioOnly
      ? '只发送豆包声和时间。复制当前稿，替换选段内的豆包原话，保留参考步骤与指导窗口。'
      : '发送目标、时间和逐秒画面，超过 96 秒时均匀选取 96 张 JPEG' +
        (voice?.checked ? ' 和人声 WAV' : '') +
        '。不发送豆包声、文件名或已有标注。另存独立候选稿。';
    $('promptText').textContent = config.prompts?.[mode.value] || '请更新本机启动程序';
  }
  if ($('try30')) {
    click('try30', () => {
      const start = $('aiStart').valueAsNumber;
      if (!between(start, 0, video.duration - 0.01)) return notify('请先选择有效起点');
      $('aiEnd').value = round(Math.min(start + 30, video.duration));
    });
    click('allTime', () => {
      $('aiStart').value = 0;
      $('aiEnd').value = Math.min(video.duration, 600);
    });
  }
  mode.onchange = paint;
  if (voice) voice.onchange = paint;
  paint();
  click('savePrompt', () =>
    download('Astra-' + mode.value + '.md', $('promptText').textContent, 'text/markdown')
  );
  click('generate', async () => {
    const start = round($('aiStart').valueAsNumber),
      end = round($('aiEnd').valueAsNumber),
      profile = mode.value;
    const second = profile === 'astra-assistant',
      role = second ? 'assistant' : 'user',
      goal = second ? '' : val('aiGoal');
    const useVoice = second || voice?.checked;
    if (
      !between(start, 0, video.duration) ||
      !between(end, 0, video.duration) ||
      end - start < 0.01 ||
      end - start > 600.001 ||
      goal.length > 300
    )
      return notify('目标最多 300 字，选段须在视频内且不超过 600 秒');
    if (second && !(target.events.length || target.windows?.length || target.astra?.initial))
      return notify('请先独立标注参考步骤或指导时机，再对照豆包回答');
    const snapshot = structuredClone(target),
      rev = target.revision;
    const job = startPrediction({
      start,
      end,
      title: video.title,
      kind: second ? '豆包转写' : useVoice ? '画面与人声' : '画面预标',
      stream: config.predictionProgress,
    });
    const source = ctx.source();
    try {
      const payload = { goal, start, end, profile, frames: [] };
      if (useVoice) {
        job.report('正在截取' + (second ? '豆包' : '人') + '声');
        payload.audio = await audioClip(
          r[role + 'Blob'],
          start,
          end,
          (snapshot.astra?.[role + 'Offset'] || 0) / 1000,
          job.signal
        );
      }
      if (!second)
        payload.frames = await sample(
          source,
          start,
          end,
          (i, n) => job.report('本地抽帧', i + ' / ' + n + ' 帧'),
          96,
          job.signal,
          visualSamples(start,end,96)
        );
      const reply = await job.predict(payload);
      if (reply.profile !== profile) throw Error('服务版本不匹配，请更新启动程序');
      const doc = predictionDoc(snapshot, reply, payload);
      doc.author = db.unique(
        video.id,
        (second ? '豆包对照' : 'Astra 预标') +
          ' · ' +
          new Date().toLocaleTimeString('zh-CN', { hour12: false })
      );
      db.persist(readDoc(doc, video));
      if (job.visible() && !ctx.side.dirty() && target === S.doc && rev === target.revision) {
        close();
        ctx.switchDoc(db.getDoc(video, doc.author));
        media.seek(start);
      }
      if (job.visible()) close();
      notify('已另存待审稿「' + doc.author + '」');
    } catch (e) {
      job.fail(e);
    } finally {
      job.finish();
    }
  });
}
