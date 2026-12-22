// Earned autonomy per field: pure. One config object, shown on the project page.
import { isMiss } from './score.js';

export const AUTONOMY = Object.freeze({
  minScored: 30,
  priority: { urgentRecall: 0.8, urgentPrecision: 0.6, minUrgent: 5 },
  duplicates: { precision: 0.85, minDuplicates: 5, minCalled: 5 },
  recent: { window: 10, maxMisses: 3 },
});

const fmt = (x) => (x === null || x === undefined ? 'n/a' : `${Math.round(x * 100)}%`);

/**
 * Decide one field. `scores` is scoreAll() output, `items` the scored items in seal order,
 * `forced` true when an admin forced suggest-only; `recentItems` (sample and live outcomes in order) feed the misses rule. Returns { field, mode: 'auto'|'suggest', earned, reasons, checks }.
 */
export function decide(field, scores, items, { forced = false, config = AUTONOMY, recentItems = items } = {}) {
  const a = scores.agent, m = scores.mode, t = scores.text;
  const checks = [];
  const n = a.nBy ? a.nBy[field] : a.n;
  checks.push({ label: `at least ${config.minScored} scored calls`, ok: n >= config.minScored, value: `${n}` });

  if (field === 'priority') {
    const c = config.priority, p = a.priority;
    checks.push({ label: `at least ${c.minUrgent} urgent issues scored`, ok: p.urgentTruth >= c.minUrgent, value: `${p.urgentTruth}` });
    checks.push({ label: `urgent recall ≥ ${fmt(c.urgentRecall)}`, ok: p.urgentRecall !== null && p.urgentRecall >= c.urgentRecall, value: `${p.urgentHit} of ${p.urgentTruth} (${fmt(p.urgentRecall)})` });
    checks.push({ label: `urgent precision ≥ ${fmt(c.urgentPrecision)}`, ok: p.urgentPrecision !== null && p.urgentPrecision >= c.urgentPrecision, value: `${p.urgentRight} of ${p.urgentCalled} (${fmt(p.urgentPrecision)})` });
    const beats = (b) => p.urgentRecall !== null && p.urgentRecall > (b.priority.urgentRecall ?? 0);
    checks.push({ label: 'catches more urgent issues than always-Medium', ok: beats(m), value: `${fmt(p.urgentRecall)} vs ${fmt(m.priority.urgentRecall ?? 0)}` });
    checks.push({ label: 'catches more urgent issues than text match', ok: beats(t), value: `${fmt(p.urgentRecall)} vs ${fmt(t.priority.urgentRecall ?? 0)}` });
  } else if (field === 'duplicates') {
    const c = config.duplicates, d = a.duplicates;
    checks.push({ label: `at least ${c.minDuplicates} real duplicates scored`, ok: d.truth >= c.minDuplicates, value: `${d.truth}` });
    checks.push({ label: `at least ${c.minCalled} duplicate calls made`, ok: d.called >= c.minCalled, value: `${d.called}` });
    checks.push({ label: `duplicate precision ≥ ${fmt(c.precision)}`, ok: d.precision !== null && d.precision >= c.precision, value: `${d.right} of ${d.called} (${fmt(d.precision)})` });
    const beats = (b) => d.recall !== null && d.recall > (b.duplicates.recall ?? 0) && (d.precision ?? 0) >= (b.duplicates.precision ?? 0);
    checks.push({ label: 'finds more duplicates than never-duplicate, as precisely', ok: beats(m), value: `${fmt(d.recall)} vs ${fmt(m.duplicates.recall ?? 0)}` });
    checks.push({ label: 'finds more duplicates than text match, as precisely', ok: beats(t), value: `${fmt(d.recall)} vs ${fmt(t.duplicates.recall ?? 0)}` });
  } else {
    throw new Error(`unknown field ${field}`);
  }

  const recent = recentItems.slice(-config.recent.window);
  const misses = recent.filter((it) => isMiss(field, it)).length;
  checks.push({ label: `fewer than ${config.recent.maxMisses} misses in the last ${config.recent.window}`, ok: misses < config.recent.maxMisses, value: `${misses} of ${recent.length}` });

  const earned = checks.every((c) => c.ok);
  const reasons = checks.filter((c) => !c.ok).map((c) => `${c.label} (has ${c.value})`);
  if (forced) reasons.unshift('an admin set this field to ask first');
  return { field, mode: earned && !forced ? 'auto' : 'suggest', earned, forced, reasons, checks };
}
