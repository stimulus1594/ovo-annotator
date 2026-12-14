// With no arguments, score the two saved, audio-free GPT-6.3 trials.
import { readFileSync } from 'node:fs';
import { example, trial, score, issues, ratings, comparisonSpan } from './static/core.mjs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
function compare(ref, pred) {
  const span = comparisonSpan(pred);
  return {
    video: ref.video.title,
    reference: ref.author,
    candidate: pred.author,
    span,
    sameGoal: ref.goal === pred.goal,
    issues: issues(pred),
    pending: pred.events.filter((e) => !e.reviewed).length,
    ratings: ratings(pred),
    scores: score(ref, pred, span),
  };
}
const args = process.argv.slice(2);
if (args.length === 2) {
  console.log(JSON.stringify(compare(read(args[0]), read(args[1])), null, 2));
} else if (args.length === 0) {
  const trials = ['gpu', 'gopro'].map((id) =>
    compare(example(id), trial(id, read(new URL('./static/trial-' + id + '.json', import.meta.url))))
  );
  const total = {};
  for (const kind of ['coarse', 'fine', 'error', 'cue']) {
    const sum = (k) => trials.reduce((n, t) => n + t.scores[kind][k], 0);
    const ref = sum('ref'),
      pred = sum('pred'),
      hits = sum('hits');
    total[kind] = {
      ref,
      pred,
      hits,
      precision: pred ? hits / pred : null,
      recall: ref ? hits / ref : null,
      f1: ref + pred ? (2 * hits) / (ref + pred) : null,
    };
  }
  console.log(JSON.stringify({ total, trials }, null, 2));
} else {
  console.error('node annotator/score.mjs [reference.jsonl candidate.jsonl]');
  process.exitCode = 2;
}
