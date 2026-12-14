// Allow rounding to a decoded frame, never hold or interpolate a position.
const frameTolerance = 0.017;

export function visualSeconds(start, end) {
  const origin = Math.round(start * 1000);
  const count = Math.ceil((Math.round(end * 1000) - origin) / 1000);
  if (!Number.isFinite(count) || count <= 0 || count > 5000) return [];
  return Array.from({ length: count }, (_, i) => (origin + i * 1000) / 1000);
}

// Downsample long requests only at real sample times. The editor still lists every second.
export function visualSamples(start, end, limit) {
  const times = visualSeconds(start, end);
  if (times.length <= limit) return times;
  if (limit <= 1) return times.slice(0, limit);
  return Array.from(
    { length: limit },
    (_, i) => times[Math.round((i * (times.length - 1)) / (limit - 1))]
  );
}

export const isVisualWindow = (w) =>
  w.action === 'guide' && (w.visualOnly || w.cue || w.cueTrack?.length);

export const visualFrames = (w) =>
  w?.cueTrack ?? (w?.cue ? [{ time: w.frame ?? w.start, cue: w.cue }] : []);

export function pendingSecond(w, after = -Infinity) {
  const done = new Set(visualFrames(w).map((row) => row.time));
  const missing = visualSeconds(w.start, w.end).filter((at) => !done.has(at));
  return missing.find((at) => at > after) ?? missing[0];
}

export function visualAt(w, t) {
  if (!w || t < w.start || t >= w.end || (w.displayEnd != null && t >= w.displayEnd)) return null;
  const frames = visualFrames(w);
  // Imported tracks can contain old observations off the one-second grid.
  let low = 0,
    high = frames.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (frames[mid].time < t) low = mid + 1;
    else high = mid;
  }
  const prev = frames[low - 1],
    next = frames[low];
  const near = !next || (prev && t - prev.time < next.time - t) ? prev : next;
  return near && Math.abs(near.time - t) <= frameTolerance ? near.cue : null;
}
