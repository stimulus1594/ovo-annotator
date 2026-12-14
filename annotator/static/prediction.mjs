import { $, modal, notify } from './ui.mjs';

const phases = {
  validate: '本机已收到请求，正在校验素材',
  connect: '正在连接本机 Codex',
  submit: '正在提交选段',
  api: '已提交到模型服务，等待完整响应',
  running: '模型正在分析选段',
  retrying: '模型服务正在重新连接',
  writing: '模型正在生成候选',
  check: '正在校验候选',
};
const secondsText = (n) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
let active = null;
export const predicting = () => active !== null;
export function showPrediction() {
  if (!active) return;
  modal('预标进度', '<div id="monitorSlot"></div>');
  $('monitorSlot').append(active.panel);
}

async function receive(response, onProgress, signal) {
  if (!response.headers.get('Content-Type')?.includes('application/x-ndjson')) {
    let data;
    try {
      data = await response.json();
    } catch {
      throw Error('本机服务未返回完整结果，请检查连接');
    }
    if (!response.ok || data.error) throw Error(data.error || '预标失败');
    return data;
  }
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      buffer += decoder.decode(value, { stream: !done });
      if (buffer.length > 16 * 1024 * 1024) throw Error('候选内容过大，请缩短选段');
      const lines = buffer.split('\n');
      buffer = lines.pop();
      if (done && buffer.trim()) lines.push(buffer);
      for (const line of lines) {
        if (!line.trim()) continue;
        let record;
        try {
          record = JSON.parse(line);
        } catch {
          throw Error('进度数据不完整，原稿已保留。');
        }
        if (record.error) throw Error(record.error);
        if (record.progress) onProgress(record.progress);
        if (record.result) return record.result;
      }
      if (done) throw Error('连接中断，未收到完整候选。原稿已保留。');
    }
  } finally {
    reader.releaseLock();
  }
}

// One local job. Closing the dialog only collapses the monitor. Sending a second
// request is impossible until the current one has reached a terminal state.
export function startPrediction({ start, end, title, kind, stream }) {
  if (active) throw Error('已有预标任务');
  const parent = $('dialog'),
    original = $('aiStatus'),
    button = $('generate'),
    top = $('auto'),
    caption = top.querySelector('span');
  const previous = caption.textContent;
  const controls = [
    ...parent.querySelectorAll('input,textarea,select,#generate,[data-ai-range]'),
  ].filter((el) => !el.disabled);
  const controller = new AbortController(),
    signal = controller.signal;
  const started = Date.now();
  let phase = '准备素材',
    detail = '',
    heartbeat = 0,
    submitted = 0,
    idle = 0,
    stopReason = '',
    complete = false;
  const panel = document.createElement('section');
  panel.className = 'predictionPanel';
  panel.innerHTML = `<div class="predictionLine"><span class="predictionPulse" aria-hidden="true"></span><strong id="predictionPhase" role="status"></strong><span class="flex"></span><time id="predictionClock">00:00</time></div>
 <div id="predictionInfo"></div><small id="predictionDetail"></small><small id="predictionHint"></small>
 <div class="row"><button id="backgroundPrediction">后台运行</button><button id="cancelPrediction" class="danger">取消预标</button></div>`;
  original.textContent = '';
  original.hidden = true;
  original.after(panel);
  panel.scrollIntoView({ block: 'nearest' });
  controls.forEach((x) => (x.disabled = true));
  button.hidden = true;
  active = { panel };
  const find = (id) => panel.querySelector('#' + id);
  find('predictionInfo').textContent = `${title} · ${kind} · ${start}–${end} 秒`;
  const stop = (reason) => {
    if (signal.aborted || complete) return;
    stopReason = reason;
    find('cancelPrediction').disabled = true;
    find('predictionPhase').textContent = '正在停止本次预标';
    controller.abort();
  };
  function render() {
    if (signal.aborted || complete) return;
    const now = Date.now(),
      duration = Math.floor((now - started) / 1000),
      time = secondsText(duration);
    if (submitted && now - submitted > (stream ? 1220 : 470) * 1000)
      return stop('本地等待超时，请缩短选段后重试。');
    if (heartbeat && now - heartbeat > 45000 && !document.hidden)
      return stop('本机服务长时间未回报进度，请确认应用仍在运行。');
    if (find('predictionPhase').textContent !== phase) find('predictionPhase').textContent = phase;
    find('predictionClock').textContent = time;
    caption.textContent = '预标 ' + time;
    top.title = phase + ' · 点击查看或取消';
    find('predictionDetail').textContent = detail;
    find('predictionHint').textContent =
      idle >= 60
        ? `模型已 ${idle} 秒没有新进展。本机仍在线，可继续等待或取消后缩短选段。`
        : duration >= 30
          ? '长选段可能需要几分钟。可在本页后台运行，点顶部计时按钮查看进度。'
          : '完成后另存待审稿。关闭弹窗可继续工作，请勿刷新页面。';
  }
  const report = (label, info = '') => {
    phase = label;
    detail = info;
    render();
  };
  find('backgroundPrediction').onclick = () => {
    parent.close();
    notify('预标继续运行，点击顶部计时按钮可查看或取消');
  };
  find('cancelPrediction').onclick = () =>
    stop(
      submitted ? '已取消预标，未改动原稿。已提交的请求可能已使用额度。' : '已取消预标，没有发送素材。'
    );
  const resume = () => {
    if (heartbeat && !document.hidden) heartbeat = Date.now();
  };
  document.addEventListener('visibilitychange', resume);
  render();
  const timer = setInterval(render, 1000);
  const visible = () => parent.open && parent.contains(panel);
  return {
    signal,
    report,
    visible,
    async predict(payload) {
      signal.throwIfAborted();
      const parts = [
        payload.frames.length ? payload.frames.length + ' 帧' : '',
        payload.audio ? '含选段音频' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      report('正在发送到本机服务', parts);
      submitted = Date.now();
      if (stream) heartbeat = submitted;
      const response = await fetch('/api/predict', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: stream ? 'application/x-ndjson' : 'application/json',
        },
        signal,
        body: JSON.stringify(payload),
      });
      if (!response.headers.get('Content-Type')?.includes('application/x-ndjson')) {
        heartbeat = 0;
        report('正在等待完整候选', parts);
      }
      const result = await receive(
        response,
        (info) => {
          heartbeat = Date.now();
          idle = info.idle || 0;
          const text = info.chars ? ' · 已生成 ' + info.chars.toLocaleString('zh-CN') + ' 个字符' : '';
          report(phases[info.phase] || '等待模型响应', parts + text + ' · 本机已连接');
        },
        signal
      );
      signal.throwIfAborted();
      report('正在核对并保存候选', parts);
      return result;
    },
    fail(err) {
      const message =
        stopReason ||
        (err instanceof TypeError && submitted && err.message.includes('fetch')
          ? '本机连接中断，请确认软件仍在运行。'
          : err.message || '预标未完成');
      if (visible() && parent.contains(original)) {
        original.hidden = false;
        original.textContent = message;
      } else if (visible()) {
        const info = document.createElement('p');
        info.textContent = message;
        panel.after(info);
      }
      notify(message);
    },
    finish() {
      complete = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
      if (!signal.aborted) controller.abort();
      caption.textContent = previous;
      top.removeAttribute('title');
      controls.forEach((x) => (x.disabled = false));
      button.hidden = false;
      panel.remove();
      active = null;
    },
  };
}
