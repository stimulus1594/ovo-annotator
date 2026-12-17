import { blank, example, trial, readDoc, sampleAuthor, trialAuthor, samples } from './core.mjs';
const key = (id, author) => 'ovo:v1:' + id + ':' + author;
const local = (id, author) => localStorage.getItem(key(id, author));
const isSample = (id) => Object.hasOwn(samples, id);
const trials = new Map();

export const builtin = (id, name) =>
  isSample(id) && (name === sampleAuthor || (name === trialAuthor && trials.has(id)));
export async function loadTrials(ids) {
  for (const id of ids) {
    if (!['gpu', 'gopro'].includes(id)) continue;
    if (globalThis.ovoPortable) {
      trials.set(id, globalThis.ovoPortable.trials[id]);
      continue;
    }
    const response = await fetch('/trial-' + id + '.json');
    if (response.ok) trials.set(id, await response.json());
  }
}
export function authors(id) {
  const names = isSample(id) ? [sampleAuthor] : [];
  if (trials.has(id)) names.push(trialAuthor);
  const prefix = key(id, '');
  return names.concat(
    Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .map((k) => k.slice(prefix.length))
  );
}
export function unique(id, author) {
  const names = authors(id);
  let i = 2,
    next = author;
  while (names.includes(next)) next = author + ' ' + i++;
  return next;
}
export function getDoc(video, author) {
  if (builtin(video.id, author))
    return author === sampleAuthor
      ? example(video.id)
      : trial(video.id, structuredClone(trials.get(video.id)));
  const raw = local(video.id, author);
  return raw ? readDoc(JSON.parse(raw), video) : blank(video, author);
}
export function persist(doc) {
  delete doc.state; // Export derives review status anew after edits.
  const id = doc.video.id;
  if (builtin(id, doc.author)) doc.author = unique(id, doc.author + ' · 修订');
  const raw = local(id, doc.author);
  if (raw && JSON.parse(raw).revision !== doc.revision) doc.author = unique(id, doc.author + ' · 副本');
  doc.revision = crypto.randomUUID();
  doc.updatedAt = new Date().toISOString();
  localStorage.setItem(key(id, doc.author), JSON.stringify(doc));
}
export function remember(doc) {
  localStorage.setItem('ovo:last', JSON.stringify([doc.video.id, doc.author]));
}
export const previous = () => JSON.parse(localStorage.getItem('ovo:last') || '[]');

// Store large local media separately. Annotation exports never include video bytes.
let db;
function dbCall(storeName, operation, keyOrObject) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, operation === 'put' ? 'readwrite' : 'readonly');
    const request = tx.objectStore(storeName)[operation](keyOrObject);
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(Error('本地空间不足或浏览器阻止了存储'));
  });
}
export async function openLibrary() {
  db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('ovo-media', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('media', { keyPath: 'id' });
      request.result.createObjectStore('info', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(Error('请允许浏览器保存本地视频'));
  });
  return dbCall('info', 'getAll');
}
// A single source slot is replaced atomically. Keep it out of the video library
// and the annotation keys so a failed write never replaces a saved draft.
const datasetKey = 'ovo:last-dataset';
export const rememberDataset = (source) => dbCall('media', 'put', { id: datasetKey, source });
export async function previousDataset() {
  return (await dbCall('media', 'get', datasetKey))?.source;
}
export async function importVideo(file, duration) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  const sha256 = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const info = {
    id: sha256,
    title: file.name.replace(/\.[a-z0-9]+$/i, ''),
    source: file.name,
    offset: 0,
    duration,
    sha256,
  };
  await dbCall('media', 'put', { id: sha256, file });
  await dbCall('info', 'put', info);
  return info;
}
export async function videoURL(id) {
  if (isSample(id) && globalThis.ovoPortable) {
    const raw = atob(globalThis.ovoPortable.media[id]);
    const data = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([data], { type: 'video/mp4' }));
  }
  if (isSample(id)) return '/media/' + id;
  const row = await dbCall('media', 'get', id);
  if (!row) throw Error('视频文件不可用，请重新导入');
  return URL.createObjectURL(row.file);
}
