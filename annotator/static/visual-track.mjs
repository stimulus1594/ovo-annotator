const frameTolerance = 0.017;

export function visualSeconds(start, end) {
  return Array.from({ length: Math.ceil((Math.round(end * 1000) - Math.round(start * 1000)) / 1000) },
    (_, i) => Math.round((start + i) * 1000) / 1000);
}

export const isVisualWindow = (w) =>
  w.action === 'guide' && (w.visualOnly || w.cue || w.cueTrack?.length);

export const visualFrames = (w) =>
  w.cueTrack ?? (w.cue ? [{ time: w.frame ?? w.start, cue: w.cue }] : []);

export function visualAt(w, t) {
  if (!w || t < w.start || t >= w.end) return null;
  // Manual OVO hints may carry an explicit interval. For sampled tracks,
  // never extrapolate a marker past the last observation or across occlusion.
  if (w.displayEnd != null && t >= w.displayEnd) return null;
  if (!w.cueTrack?.length && w.displayEnd != null)
    return t >= (w.frame ?? w.start) ? (w.cue ?? null) : null;
  const frames = visualFrames(w);
  const i = frames.findIndex((row) => row.time >= t);
  const next = frames[i],
    prev = frames[i < 0 ? frames.length - 1 : i - 1];
  if (next?.time === t) return next.cue;
  if (prev?.cue && next?.cue && prev.cue.type === next.cue.type &&
      (!w.visualOnly || Math.round((next.time - prev.time) * 1000) <= 1000)) {
    const ratio = (t - prev.time) / (next.time - prev.time);
    const cue = { ...prev.cue };
    for (const key of ['x', 'y', 'x2', 'y2', 'radius'])
      if (Number.isFinite(cue[key]) && Number.isFinite(next.cue[key]))
        cue[key] += (next.cue[key] - cue[key]) * ratio;
    return cue;
  }
  const near = [prev, next]
    .filter(Boolean)
    .sort((a, b) => Math.abs(a.time - t) - Math.abs(b.time - t))[0];
  return near && Math.abs(near.time - t) <= frameTolerance ? near.cue : null;
}
