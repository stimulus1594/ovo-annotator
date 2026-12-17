// Read just the central directory and the files of the selected case. All offsets
// are Numbers, never signed 32-bit offsets. The Windows archive can exceed 2 GiB.
const utf8 = new TextDecoder('utf-8', { fatal: true });
const legacy = new TextDecoder('gb18030');
const encoder = new TextEncoder();
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
function update(crc, buf) {
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 255] ^ (crc >>> 8);
  return crc;
}
const crc32 = (buf) => ~update(-1, buf) >>> 0;
const bytes = async (file, a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u16 = (b, i) => b.getUint16(i, true);
const u32 = (b, i) => b.getUint32(i, true);
function u64(b, i) {
  const v = Number(b.getBigUint64(i, true));
  if (!Number.isSafeInteger(v)) throw Error('文件偏移超出精度');
  return v;
}
function clean(path) {
  const parts = path.replaceAll('\\', '/').normalize('NFC').split('/');
  if (parts.some((x) => x === '..' || x === '.' || !x || x.includes('\0') || x.includes(':')))
    throw Error('压缩包内的相对路径无效');
  return parts.join('/');
}
const ignore = (path) =>
  path.endsWith('/') || path.split('/').some((p) => p.startsWith('.') || p === '__MACOSX');
function insert(files, entry) {
  const name = clean(entry.name);
  if (files.has(name)) throw Error('文件重复，请检查 ' + name);
  files.set(name, { ...entry, name });
}
export async function zipEntries(file) {
  const tail = await bytes(file, Math.max(0, file.size - 65557), file.size),
    end = view(tail);
  let e = tail.length - 22;
  while (e >= 0 && (u32(end, e) !== 0x06054b50 || e + 22 + u16(end, e + 20) !== tail.length)) e--;
  if (e < 0 || u16(end, e + 4) || u16(end, e + 6))
    throw Error('请使用完整的单卷 ZIP 或先解压后选择文件夹');
  let offset = u32(end, e + 16),
    len = u32(end, e + 12),
    n = u16(end, e + 10);
  if (offset === 0xffffffff || len === 0xffffffff || n === 65535) {
    const pos = file.size - tail.length + e - 20,
      locator = view(await bytes(file, pos, pos + 20));
    if (u32(locator, 0) !== 0x07064b50) throw Error('ZIP64 目录缺失');
    const at = u64(locator, 8),
      z = view(await bytes(file, at, at + 56));
    if (u32(z, 0) !== 0x06064b50) throw Error('ZIP64 目录无效');
    n = u64(z, 32);
    len = u64(z, 40);
    offset = u64(z, 48);
  }
  if (n > 30000 || len > 32 * 1024 * 1024 || offset + len > file.size) throw Error('压缩包目录异常');
  const buf = await bytes(file, offset, offset + len),
    cd = view(buf),
    files = new Map();
  let p = 0;
  for (let k = 0; k < n; k++) {
    if (p + 46 > buf.length || u32(cd, p) !== 0x02014b50) throw Error('压缩包目录损坏');
    const flags = u16(cd, p + 8),
      method = u16(cd, p + 10),
      crc = u32(cd, p + 16);
    let size = u32(cd, p + 24),
      compressed = u32(cd, p + 20),
      local = u32(cd, p + 42);
    const start = p + 46,
      extra = start + u16(cd, p + 28),
      last = extra + u16(cd, p + 30);
    const raw = buf.subarray(start, extra);
    let name;
    try {
      name = utf8.decode(raw);
    } catch {
      if (flags & 2048) throw Error('文件名编码损坏');
      name = legacy.decode(raw);
    }
    for (let j = extra; j + 4 <= last; ) {
      const id = u16(cd, j),
        l = u16(cd, j + 2);
      if (j + 4 + l > last) throw Error('ZIP 扩展字段无效');
      if (id === 0x7075 && l >= 5 && buf[j + 4] === 1 && u32(cd, j + 5) === crc32(raw))
        name = utf8.decode(buf.subarray(j + 9, j + 4 + l));
      if (id === 1) {
        let at = j + 4;
        if (size === 0xffffffff) {
          size = u64(cd, at);
          at += 8;
        }
        if (compressed === 0xffffffff) {
          compressed = u64(cd, at);
          at += 8;
        }
        if (local === 0xffffffff) local = u64(cd, at);
      }
      j += 4 + l;
    }
    p = last + u16(cd, p + 32);
    if (ignore(name)) continue;
    insert(files, {
      name,
      size,
      async read(type = 'application/octet-stream') {
        if (flags & 1 || ![0, 8].includes(method))
          throw Error('不支持加密或特殊压缩方式，请改用文件夹导入');
        if (size > 1024 ** 3 || size > 1000 * Math.max(compressed, 1))
          throw Error('成员文件过大，请先解压再打开');
        const h = view(await bytes(file, local, local + 30));
        if (u32(h, 0) !== 0x04034b50) throw Error('文件头损坏');
        const from = local + 30 + u16(h, 26) + u16(h, 28);
        if (from + compressed > offset) throw Error('ZIP 文件范围错误');
        let stream = file.slice(from, from + compressed).stream();
        if (method === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
        let actual = 0,
          sum = -1;
        const check = new TransformStream({
          transform(chunk, controller) {
            actual += chunk.length;
            if (actual > size) throw Error('ZIP 展开长度异常');
            sum = update(sum, chunk);
            controller.enqueue(chunk);
          },
        });
        const blob = await new Response(stream.pipeThrough(check), {
          headers: { 'Content-Type': type },
        }).blob();
        if (actual !== size || ~sum >>> 0 !== crc) throw Error('ZIP 校验未通过，请检查 ' + name);
        return blob;
      },
    });
  }
  return files;
}
export function folderEntries(list) {
  const result = new Map();
  for (const entry of list) {
    const f = entry.file || entry;
    const name = entry.path || f.webkitRelativePath || f.name;
    if (ignore(name)) continue;
    insert(result, { name, size: f.size, read: async (type) => f.slice(0, f.size, type || f.type) });
  }
  return result;
}
export async function textOf(entry) {
  if (!entry || entry.size > 12 * 1024 * 1024) throw Error('标注文件缺失或过大');
  return utf8.decode(await (await entry.read()).arrayBuffer()).replace(/^\uFEFF/, '');
}
export async function catalog(files) {
  const names = [...files.keys()],
    hasRoot = names.some((n) => n.split('/').includes('已完成'));
  const groups = new Map(),
    ids = new Map(),
    expected = new Map();
  const flat =
    !hasRoot &&
    !names.some((n) => /(人声|豆包声)\.wav$/i.test(n)) &&
    names.filter((n) => /\.mp4$/i.test(n)).every((n) => n.split('/').length <= 2);
  const mapEntry = names.find((k) => k.split('/').at(-1) === '仅审核_映射.json');
  if (mapEntry) {
    const mapping = JSON.parse(await textOf(files.get(mapEntry)));
    for (const [id, triple] of Object.entries(mapping)) {
      if (!/^C[0-9]+$/.test(id) || !Array.isArray(triple) || triple.length !== 3)
        throw Error('仅审核_映射.json 格式错误');
      const parts = clean(triple[0]).split('/'),
        i = parts.indexOf('已完成');
      const folder = parts[i + 1];
      if (i < 0 || !folder || ids.has(folder)) throw Error('映射表中的案例名称重复或目录不正确');
      ids.set(folder, id);
      expected.set(folder, triple.map(clean));
    }
  }
  for (const entry of files.values()) {
    const parts = entry.name.split('/'),
      i = parts.indexOf('已完成'),
      file = parts.at(-1).toLowerCase();
    if (hasRoot && i < 0) continue;
    const role = file.endsWith('.mp4')
      ? 'video'
      : file === '人声.wav'
        ? 'user'
        : file === '豆包声.wav'
          ? 'assistant'
          : null;
    if (!role && !(i >= 0 && parts.length > i + 2)) continue;
    const name = flat
      ? parts.at(-1).slice(0, -4)
      : i >= 0
        ? parts.length > i + 2
          ? parts[i + 1]
          : '单个案例'
        : parts.length >= 3
          ? parts[1]
          : parts.length === 1
            ? '单个案例'
            : parts[0];
    if (!groups.has(name)) groups.set(name, { name, errors: [] });
    if (!role) continue;
    const g = groups.get(name);
    if (g[role]) g.errors.push('同类文件重复：' + file);
    else {
      g[role] = entry;
      if (!entry.size) g.errors.push('空文件：' + file);
    }
  }
  const taken = new Set(ids.values());
  let j = 0;
  return [...groups.values()]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((g) => {
      let id = ids.get(g.name);
      if (!id) {
        do {
          id = 'C' + String(++j).padStart(3, '0');
        } while (taken.has(id));
      }
      if (!g.video) g.errors.push('缺少 MP4');
      if (!flat && !g.user) g.errors.push('缺少人声.wav');
      if (!flat && !g.assistant) g.errors.push('缺少豆包声.wav');
      const paths = expected.get(g.name);
      if (
        paths &&
        [g.video, g.user, g.assistant].some(
          (f, i) => f && !(f.name === paths[i] || f.name.endsWith('/' + paths[i]))
        )
      )
        g.errors.push('素材路径与审核映射不符');
      return { ...g, id, files, flat };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}
export function mapping(cases) {
  return Object.fromEntries(
    cases
      .filter((c) => !c.errors.length)
      .map((c) => [
        c.id,
        [c.video, c.user, c.assistant].map((f) => {
          const parts = f.name.split('/'),
            i = parts.indexOf('已完成');
          return i >= 0
            ? parts.slice(i).join('/')
            : '已完成/' + parts.slice(parts.length > 2 ? 1 : 0).join('/');
        }),
      ])
  );
}

// Store only annotations and evidence pictures, never source audio/video.
export function makeZip(entries) {
  const chunks = [],
    dir = [],
    names = new Set();
  let offset = 0,
    cdSize = 0;
  for (const [path, data] of entries) {
    const safe = clean(path);
    if (names.has(safe)) throw Error('导出项重名 ' + path);
    names.add(safe);
    const name = encoder.encode(safe),
      content = typeof data === 'string' ? encoder.encode(data) : data;
    if (
      !(content instanceof Uint8Array) ||
      offset + content.length >= 0xffffffff ||
      names.size >= 65535 ||
      name.length > 65535
    )
      throw Error('单次导出内容过大');
    const h = new Uint8Array(30),
      c = new Uint8Array(46),
      a = view(h),
      b = view(c);
    a.setUint32(0, 0x04034b50, true);
    a.setUint16(4, 20, true);
    a.setUint16(6, 2048, true);
    a.setUint16(12, 33, true);
    a.setUint32(14, crc32(content), true);
    a.setUint32(18, content.length, true);
    a.setUint32(22, content.length, true);
    a.setUint16(26, name.length, true);
    b.setUint32(0, 0x02014b50, true);
    b.setUint16(4, 20, true);
    c.set(h.subarray(4, 30), 6);
    b.setUint32(42, offset, true);
    chunks.push(h, name, content);
    dir.push(c, name);
    offset += h.length + name.length + content.length;
    cdSize += c.length + name.length;
  }
  const tail = new Uint8Array(22),
    out = view(tail);
  out.setUint32(0, 0x06054b50, true);
  out.setUint16(8, names.size, true);
  out.setUint16(10, names.size, true);
  out.setUint32(12, cdSize, true);
  out.setUint32(16, offset, true);
  return new Blob([...chunks, ...dir, tail], { type: 'application/zip' });
}

export async function waveInfo(blob) {
  const raw = await bytes(blob, 0, Math.min(blob.size, 1024 * 1024)),
    v = view(raw);
  const str = (i) => String.fromCharCode(...raw.subarray(i, i + 4));
  if (str(0) !== 'RIFF' || str(8) !== 'WAVE') throw Error('无效的 WAV 音轨');
  let result;
  for (let i = 12; i + 8 <= raw.length; ) {
    const len = u32(v, i + 4);
    if (str(i) === 'fmt ') {
      const fmt = u16(v, i + 8);
      if (fmt !== 1 && !(fmt === 65534 && u16(v, i + 32) === 1)) throw Error('音轨需要 PCM WAV');
      result = {
        channels: u16(v, i + 10),
        rate: u32(v, i + 12),
        block: u16(v, i + 20),
        bits: u16(v, i + 22),
      };
    }
    if (str(i) === 'data' && result) {
      const { channels, block, bits, rate } = result;
      if (
        ![16, 24].includes(bits) ||
        ![1, 2].includes(channels) ||
        block !== (channels * bits) / 8 ||
        !rate ||
        i + 8 + len > blob.size
      )
        throw Error('仅支持单/双声道 16 或 24 位 PCM');
      return { ...result, offset: i + 8, bytes: len, duration: len / (rate * block) };
    }
    i += 8 + len + (len & 1);
  }
  throw Error('WAV 缺少数据块');
}

export function toBase64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768)
    text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}
// Positive offset delays the track relative to the video. Resample only the chosen interval.
export async function audioClip(blob, start, end, offset = 0, signal) {
  signal?.throwIfAborted();
  const p = await waveInfo(blob),
    hz = 16000,
    frames = Math.round((end - start) * hz);
  if (frames <= 0 || frames > hz * 600) throw Error('单次音频范围应在 10 分钟内');
  const from = Math.max(0, Math.floor((start - offset) * p.rate)),
    to = Math.min(Math.floor(p.bytes / p.block), Math.ceil((end - offset) * p.rate));
  if (to <= from) throw Error('选段内没有对应分轨，请核对偏移');
  const data = await bytes(blob, p.offset + from * p.block, p.offset + to * p.block),
    v = view(data);
  const out = new Uint8Array(44 + frames * 2),
    w = view(out);
  out.set(encoder.encode('RIFF'));
  out.set(encoder.encode('WAVEfmt '), 8);
  out.set(encoder.encode('data'), 36);
  for (const [o, val] of [
    [4, out.length - 8],
    [16, 16],
    [24, hz],
    [28, hz * 2],
    [40, frames * 2],
  ])
    w.setUint32(o, val, true);
  for (const [o, val] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    w.setUint16(o, val, true);
  for (let i = 0; i < frames; i++) {
    if (signal && i % 262144 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal.throwIfAborted();
    }
    const at = (start - offset + i / hz) * p.rate - from;
    let sum = 0,
      count = 0;
    for (let j = Math.floor(at); j < Math.max(Math.floor(at) + 1, Math.floor(at + p.rate / hz)); j++) {
      if (j < 0 || j >= to - from) continue;
      for (let ch = 0; ch < p.channels; ch++) {
        const idx = j * p.block + ch * (p.bits / 8);
        sum += v.getInt16(idx + (p.bits === 24 ? 1 : 0), true);
        count++;
      }
    }
    w.setInt16(44 + i * 2, count ? Math.round(sum / count) : 0, true);
  }
  return 'data:audio/wav;base64,' + toBase64(out);
}

// Read-only handles keep a multi-gigabyte dataset in place. When the browser
// has only file inputs, keep just the selected ZIP or recognized case files.
const datasetFile = (name) =>
  /(?:\.mp4$|^(?:人声|豆包声)\.wav$|^(?:仅审核_映射|meta|plan|audit)\.json$|^(?:dialogue|events|states|deviations|guidance|visuals)\.jsonl$)/i.test(name);

export function inputSource(kind, files) {
  if (kind === 'zip') return { kind, name: files[0].name, file: files[0] };
  const entries = files
    .filter((file) => datasetFile(file.name) && !ignore(file.webkitRelativePath || file.name))
    .map((file) => ({ path: file.webkitRelativePath || file.name, file }));
  return { kind, name: entries[0]?.path.split('/')[0], entries };
}

export async function sourceFiles(source) {
  const { kind, handle } = source;
  if (kind === 'zip') return zipEntries(handle ? await handle.getFile() : source.file);
  const entries = [];
  if (handle) {
    async function walk(dir, path) {
      for await (const child of dir.values()) {
        const name = path + '/' + child.name;
        if (ignore(name)) continue;
        if (child.kind === 'directory') await walk(child, name);
        else if (datasetFile(child.name)) entries.push({ path: name, file: await child.getFile() });
      }
    }
    await walk(handle, handle.name);
  }
  return folderEntries(handle ? entries : source.entries);
}
