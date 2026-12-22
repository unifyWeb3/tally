// Scoring: pure. Each scored item is { call, baselines: { mode, text }, truth, confidence }.
// `partial` items (live outcomes) say whether a call was right, but not what was missed: they count toward
// precision and never toward recall.
// call/baseline/truth: { priority, duplicateOf } where duplicateOf is a comparable id or null.
import { LEVELS, URGENT } from './guards.js';

const rank = (p) => LEVELS.indexOf(p);
const pct = (a, b) => (b ? a / b : null);

export function scorePredictions(items, pick) {
  let exact = 0, within = 0, n = 0;
  let urgentTruth = 0, urgentCalled = 0, urgentHit = 0, urgentRight = 0;
  let dupCalled = 0, dupRight = 0, dupTruth = 0, dupFound = 0;
  for (const it of items) {
    const p = pick(it);
    if (!p) continue;
    const t = it.truth;
    n += 1;
    if (p.priority === t.priority) exact += 1;
    if (Math.abs(rank(p.priority) - rank(t.priority)) <= 1) within += 1;
    const tu = URGENT.has(t.priority), pu = URGENT.has(p.priority);
    if (tu && !it.partial) urgentTruth += 1;
    if (pu) urgentCalled += 1;
    if (tu && pu) { urgentRight += 1; if (!it.partial) urgentHit += 1; }
    if (p.duplicateOf) { dupCalled += 1; if (p.duplicateOf === t.duplicateOf) dupRight += 1; }
    if (t.duplicateOf && !it.partial) { dupTruth += 1; if (p.duplicateOf === t.duplicateOf) dupFound += 1; }
  }
  return {
    n,
    priority: {
      exact: pct(exact, n), exactN: exact, within: pct(within, n), withinN: within,
      urgentRecall: pct(urgentHit, urgentTruth), urgentPrecision: pct(urgentRight, urgentCalled),
      urgentHit, urgentRight, urgentTruth, urgentCalled,
    },
    duplicates: {
      precision: pct(dupRight, dupCalled), recall: pct(dupFound, dupTruth),
      right: dupRight, called: dupCalled, found: dupFound, truth: dupTruth,
    },
  };
}

/** Confidence buckets: how often calls in each band were fully right (priority exact and duplicate right). */
export function calibration(items, edges = [0, 0.5, 0.7, 0.9, 1.0001]) {
  const out = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const inBand = items.filter((it) => it.confidence >= edges[i] && it.confidence < edges[i + 1]);
    const right = inBand.filter((it) => it.call.priority === it.truth.priority && (it.call.duplicateOf || null) === (it.truth.duplicateOf || null)).length;
    out.push({ from: edges[i], to: Math.min(edges[i + 1], 1), n: inBand.length, right, rate: pct(right, inBand.length) });
  }
  return out;
}

/** Was this call a miss for the field? Used for the "3 misses in last 10" rule. */
export function isMiss(field, it) {
  if (typeof it.miss === 'boolean') return it.miss; // a person kept, rejected or undid it
  if (field === 'priority') {
    const wrongUrgency = URGENT.has(it.call.priority) !== URGENT.has(it.truth.priority);
    const farOff = Math.abs(rank(it.call.priority) - rank(it.truth.priority)) > 1;
    return wrongUrgency || farOff;
  }
  const c = it.call.duplicateOf || null, t = it.truth.duplicateOf || null;
  return c !== t;
}

export function scoreAll(items) {
  return {
    agent: scorePredictions(items, (it) => it.call),
    mode: scorePredictions(items, (it) => it.baselines?.mode),
    text: scorePredictions(items, (it) => it.baselines?.text),
    calibration: calibration(items),
  };
}

/** Score each field on its own items (`it.field` limits an item to one field), in the same shape as scoreAll. */
export function scoreTrack(items) {
  const p = scoreAll(items.filter((it) => !it.field || it.field === 'priority'));
  const d = scoreAll(items.filter((it) => !it.field || it.field === 'duplicates'));
  const join = (k) => ({ n: Math.max(p[k].n, d[k].n), nBy: { priority: p[k].n, duplicates: d[k].n }, priority: p[k].priority, duplicates: d[k].duplicates });
  return { agent: join('agent'), mode: join('mode'), text: join('text'), calibration: calibration(items.filter((it) => !it.partial)) };
}
