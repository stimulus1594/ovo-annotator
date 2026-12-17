const paths = {
  folder: 'M3 5h7l2 2h9v12H3ZM3 10h18',
  panel: 'M3 4h18v16H3zM10 4v16m-4-11h1m-1 3h1',
  hierarchy: 'M4 3h5v5H4zM6.5 8v11H14m-7.5-8H14M14 8.5h6v5h-6zM14 16.5h6v5h-6z',
  link: 'M10 14l4-4m-5-1 4-4a4.25 4.25 0 0 1 6 6l-3 3m-1 1-4 4a4.25 4.25 0 0 1-6-6l3-3',
  graph: 'M3 3h6v5H3zM3 16h6v5H3zM15 9.5h6v5h-6zM9 5.5h3v13H9M12 12h3',
  locate:
    'M4 12a8 8 0 1 1 16 0 8 8 0 0 1-16 0M12 1v5m0 12v5M1 12h5m12 0h5M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  book: 'M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14',
  chart: 'M4 3v17h17M9 15v-5m5 5V4m5 11V8',
  down: 'm6 9 6 6 6-6',
  back: 'M20 12H4m7-7-7 7 7 7',
  video: 'M4 3h11l5 5v11q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM14 3v6h6M9 11v6l5-3Z',
  pen: 'm15 5 4 4M4 20l4-1L21 6l-4-4L4 15l-1 6Z',
  upload: 'M12 16V3M7 8l5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  download: 'M12 3v13m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  spark:
    'M10 3c1.6 7 2.5 8.3 9 9.5-6.5 1.3-7.4 2.4-9 9.5-1.5-7.1-2.4-8.2-8.7-9.5C7.6 11.3 8.5 10 10 3ZM19 1v6m-3-3h6',
  cloud: 'M7 18H6a5 5 0 010-10 7 7 0 0113 2 4 4 0 010 8h-1M9 16l2 2 5-6',
  play: 'M6 4q0-1.4 1-.7l13 8q1 .7 0 1.4l-13 8q-1 .7-1-.7Z',
  pause: 'M6 4h3v16H6zM15 4h3v16h-3z',
  prev: 'M5 5v14M19 5 9 12l10 7z',
  next: 'M19 5v14M5 5l10 7-10 7z',
  in: 'M10 3H5v18h5M21 12H10m4-4-4 4 4 4',
  out: 'M14 3h5v18h-5M3 12h11m-4-4 4 4-4 4',
  full: 'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',
  volume: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m-6 0 6-6',
  undo: 'M8 5 3 10l5 5M3 10h11q7 0 7 9',
  redo: 'M16 5l5 5-5 5m5-5H10q-7 0-7 9',
  minus: 'M5 12h14',
  plus: 'M4 12h16M12 4v16',
  fit: 'M3 4v16m18-16v16M6 12h12M9 9l-3 3 3 3m6-6 3 3-3 3',
  search: 'M18 10A7.5 7.5 0 1 1 3 10a7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  close: 'M6 6l12 12m0-12L6 18',
  check: 'm4 12 5 5L20 6',
  filter: 'M3 7h11m4 0h3M3 17h4m4 0h10M14 5v4h4V5zM7 15v4h4v-4z',
  flag: 'M5 22V4q3-3 8 0t8 0v10q-3 3-8 0t-8 0',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  dot: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  arrow: 'M4 20 20 4M8 4h12v12',
  film: 'M3 4h18v16H3zM7 4v16m10-16v16M3 9h4m-4 6h4M17 9h4m-4 6h4',
  group: 'm12 3 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  action: 'M3 12h4l3-8 4 16 3-8h4',
  qa: 'M20 4H4q-2 0-2 2v10q0 2 2 2h2v4l5-4h9q2 0 2-2V6q0-2-2-2ZM7 9h10M7 13h6',
  mark: 'm3 10 8-8h10v10l-8 9zM15 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  copy: 'M8 8h13v13H8zM3 16V3h13',
  chev: 'm9 6 6 6-6 6',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
};
export const icon = (id, size = 18) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${['play', 'pause'].includes(id) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${id === 'more' ? 3 : 1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`;
export const $ = (id) => document.getElementById(id);
export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export const opts = (list, val) =>
  list
    .map(([v, n]) => `<option value="${esc(v)}" ${val === v ? 'selected' : ''}>${esc(n)}</option>`)
    .join('');
export function bind(root, selector, fn) {
  root.querySelectorAll(selector).forEach((el) => (el.onclick = () => fn(el)));
}
export const click = (id, fn) => ($(id).onclick = fn);
export function modal(title, body, wide = false) {
  const d = $('dialog');
  if (d.contains($('toast'))) document.body.append($('toast'));
  d.className = wide ? 'wide' : '';
  d.oncancel = null;
  d.innerHTML = `<div class="modalTitle"><h2>${esc(title)}</h2><button id="dismiss" aria-label="关闭" class="mini">${icon('close')}</button></div><div class="modalBody">${body}</div>`;
  click('dismiss', () => d.close());
  if (!d.open) d.showModal();
}
let timer;
export function notify(message) {
  const t = $('toast');
  ($('dialog').open ? $('dialog') : document.body).append(t);
  t.textContent = message;
  t.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (t.hidden = true), 3600);
}
$('dialog').addEventListener('close', () => document.body.append($('toast')));
export function download(name, content, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name.replaceAll('/', '-');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
