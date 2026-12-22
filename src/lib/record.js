// Build the track record from the chain. Pure: input is the list of sealed records.
import { verify } from './chain.js';
import { scoreAll, scoreTrack } from './score.js';
import { decide, AUTONOMY } from './autonomy.js';
import { AGENT_VERSION, VERSION_NOTES, versionOf } from './version.js';

const pct = (x) => (x === null || x === undefined ? 'n/a' : `${Math.round(x * 100)}%`);

/**
 * Two records that never mix:
 *   sample: the seeded Apache Kafka practice issues. It only gates actions on those practice issues.
 *   own:    this space's issues. Blind tests on issues the team already closed ("replay") plus what the
 *           team did with live calls. It is the only record that can let Tally act on the team's issues.
 */
export const trackOf = (mode) => (mode === 'sample' ? 'sample' : 'own');

const FIELDS = ['priority', 'duplicates'];

function itemsOf(calls, current) {
  const tracks = { sample: [], own: [] };
  const live = { calls: 0, accepted: 0, rejected: 0, kept: 0, reverted: 0, pending: 0 };
  let replayed = 0;
  for (const c of calls.values()) {
    const pred = { priority: c.call.priority, duplicateOf: c.call.duplicateOf || null };
    const base = { call: pred, baselines: c.call.baselines, confidence: c.call.confidence, version: versionOf(c.call), seq: c.call.seq, issueKey: c.call.issueKey };
    if (c.call.mode !== 'live') {
      if (!c.reveal) continue;
      if (c.call.mode === 'replay') replayed += 1;
      // Resolved as Duplicate but never linked: only the priority can be scored.
      tracks[trackOf(c.call.mode)].push({ ...base, truth: c.reveal.truth, ...(c.reveal.duplicateUnknown ? { field: 'priority' } : {}) });
      continue;
    }
    live.calls += 1;
    // One verdict per field: the latest one. Accept then Undo is a miss; repeats add nothing.
    const verdicts = new Map();
    for (const e of c.events) if (e.kind === 'outcome' && FIELDS.includes(e.field)) verdicts.set(e.field, e);
    if (!verdicts.size) live.pending += 1;
    for (const [field, e] of verdicts) {
      live[e.result] = (live[e.result] || 0) + 1;
      // Nobody touching a change for 7 days is silence, not agreement: it is counted here but never scored.
      if (e.result === 'kept') continue;
      const right = e.result === 'accepted';
      const truth = right ? pred : {
        priority: field === 'priority' ? e.finalPriority || null : pred.priority,
        duplicateOf: field === 'duplicates' ? null : pred.duplicateOf,
      };
      tracks.own.push({ ...base, truth, field, seq: e.seq, miss: !right, partial: true });
    }
  }
  for (const t of Object.values(tracks)) t.sort((a, b) => a.seq - b.seq);
  return { tracks, live, replayed, currentOf: (t) => tracks[t].filter((it) => it.version === current) };
}

function decideTrack(items, { force = {}, config = AUTONOMY, chainOk = true, brokenAt } = {}) {
  const scores = scoreTrack(items);
  const autonomy = {};
  for (const f of FIELDS) {
    const recentItems = items.filter((it) => !it.field || it.field === f);
    // A broken chain freezes autonomy: nothing acts on its own until the record verifies again.
    autonomy[f] = decide(f, scores, items, { forced: !!force[f] || !chainOk, config, recentItems });
    if (!force[f] && !chainOk) autonomy[f].reasons.shift();
    if (!chainOk) autonomy[f].reasons.unshift(`record broken at seq ${brokenAt}`);
  }
  return { scores, autonomy };
}

/**
 * When each field won or lost permission, worked out from the sealed calls alone (admin overrides
 * excluded), so anyone with the record gets the same history. `at` counts scored calls.
 */
export function permissionHistory(items, { config = AUTONOMY } = {}) {
  const out = [];
  const mode = { priority: 'suggest', duplicates: 'suggest' };
  for (let n = 1; n <= items.length; n++) {
    if (n < config.minScored) continue;
    const { autonomy } = decideTrack(items.slice(0, n), { config });
    for (const f of FIELDS) {
      if (autonomy[f].mode === mode[f]) continue;
      mode[f] = autonomy[f].mode;
      out.push({ field: f, to: mode[f], at: n, seq: items[n - 1].seq, issueKey: items[n - 1].issueKey, why: mode[f] === 'auto' ? 'cleared every check' : autonomy[f].reasons.join('; ') });
    }
  }
  return out;
}

export function buildRecord(records, { force = {}, config = AUTONOMY, current = AGENT_VERSION, history = true } = {}) {
  const chain = verify(records);
  const calls = new Map();
  for (const r of records) {
    if (r.kind === 'call') calls.set(r.callId, { call: r, actions: [], reveal: null, events: [] });
  }
  for (const r of records) {
    const c = calls.get(r.callId);
    if (!c || r.kind === 'call') continue;
    if (r.kind === 'action') c.actions.push(r);
    else if (r.kind === 'reveal') c.reveal = r;
    else c.events.push(r); // accept, reject, undo, outcome
  }

  // Scores and autonomy use the current agent version only: an earlier version's calls stay sealed
  // and visible per version (below), but they describe a different agent.
  const { tracks, live, replayed, currentOf } = itemsOf(calls, current);
  const opts = { force, config, chainOk: chain.ok, brokenAt: chain.brokenAt };
  const sampleItems = tracks.sample;
  const currentItems = currentOf('sample');
  const ownItems = currentOf('own');
  const { scores, autonomy } = decideTrack(currentItems, opts);
  const own = { ...decideTrack(ownItems, opts), replayed, scored: ownItems.length, history: history ? permissionHistory(ownItems, { config }) : [] };

  const versionList = [...new Set([...sampleItems.map((it) => it.version), current])].sort((a, b) => b - a);
  const versions = versionList.map((v) => {
    const items = sampleItems.filter((it) => it.version === v);
    return { version: v, current: v === current, note: VERSION_NOTES[v] || '', scored: items.length, scores: scoreAll(items) };
  });

  const recent = [...calls.values()].slice(-15).reverse().map((c) => ({
    callId: c.call.callId, seq: c.call.seq, issueKey: c.call.issueKey, mode: c.call.mode,
    priority: c.call.priority, duplicateOf: c.call.duplicateOf, confidence: c.call.confidence, version: versionOf(c.call),
    did: c.actions.map((a) => `${a.field}: ${a.did}`).join(', ') || (c.call.mode === 'replay' ? 'tested only' : 'sealed'),
    truth: c.reveal?.truth || null, sourceKey: c.reveal?.sourceKey || null, hash: c.call.hash,
    events: c.events.map((e) => e.kind === 'outcome' ? e.result : e.kind),
  }));

  return {
    chain, scores, autonomy, own, live, recent, config, versions, currentVersion: current,
    history: history ? permissionHistory(currentItems, { config }) : [],
    counts: { calls: calls.size, sampleScored: currentItems.length, sampleScoredAll: sampleItems.length, records: records.length },
  };
}

/** Losses: every metric where a baseline does at least as well as the agent. Shown, never hidden. */
export function losses(scores) {
  const out = [];
  const rows = [
    ['urgent recall', (s) => s.priority.urgentRecall],
    ['urgent precision', (s) => s.priority.urgentPrecision],
    ['exact priority', (s) => s.priority.exact],
    ['priority within one level', (s) => s.priority.within],
    ['duplicate precision', (s) => s.duplicates.precision],
    ['duplicate recall', (s) => s.duplicates.recall],
  ];
  for (const [label, get] of rows) {
    const a = get(scores.agent);
    if (a === null) continue;
    for (const [name, key] of [['always the most common priority', 'mode'], ['text match', 'text']]) {
      const b = get(scores[key]);
      if (b !== null && b >= a) out.push(`${label}: ${name} ${pct(b)} vs Tally ${pct(a)}${b === a ? ' (tie)' : ''}`);
    }
  }
  return out;
}

const lossText = (scores) => {
  const l = losses(scores);
  return l.length ? `Where Tally does not beat a baseline: ${l.join('; ')}.` : 'Tally beats both baselines on every scored measure so far.';
};

/** Plain-text record for the agent to quote. */
export function recordText(rec, projectKey) {
  const { scores: s, autonomy: au, chain, counts, live, versions = [], currentVersion } = rec;
  const a = s.agent;
  if (!counts.calls) return `Tally has no sealed calls in ${projectKey} yet. Nothing has earned autonomy: both fields ask first.`;
  const status = (d) => (d.mode === 'auto' ? 'EARNED: may act alone' : `KEPT BACK: asks first${d.reasons.length ? ` (${d.reasons.join('; ')})` : ''}`);
  const o = rec.own;
  const oa = o.scores.agent;
  const lines = [
    `YOUR ISSUES (${projectKey}). The only record that lets Tally act on your issues: ${o.replayed} closed issues tested blind, ${live.accepted} live calls accepted, ${live.rejected + live.reverted} rejected or undone, ${live.kept} left alone for 7 days and not scored.`,
    ...(o.scored ? [
      `  Duplicates: ${oa.duplicates.called - oa.duplicates.right} of ${oa.duplicates.called} flags wrong; found ${oa.duplicates.found} of ${oa.duplicates.truth} that your team linked. ${status(o.autonomy.duplicates)}.`,
      `  Priority: exact ${pct(oa.priority.exact)} (always the most common ${pct(o.scores.mode.priority.exact)}, text match ${pct(o.scores.text.priority.exact)}). ${status(o.autonomy.priority)}.`,
      `  ${lossText(o.scores)}`,
      ...o.history.map((h) => `  ${h.to === 'auto' ? 'Earned' : 'LOST'} ${h.field} after ${h.at} results (record #${h.seq}): ${h.why}.`),
    ] : ['  Not tested yet, so both fields ask first. Ask: "Test yourself on this space\'s past issues".']),
    `Record chain: ${chain.ok ? `intact, ${chain.length} records` : `BROKEN at seq ${chain.brokenAt} (${chain.reason})`}.`,
    '',
  ];
  const liveLine = live.calls ? [`Live issues: ${live.calls} calls; accepted ${live.accepted}, rejected ${live.rejected}, kept ${live.kept}, reverted ${live.reverted}, waiting ${live.pending}.`] : [];
  // No practice calls: say so, and print no practice scores that could be mistaken for a result.
  if (!counts.sampleScoredAll) return [...lines, 'PRACTICE (seeded Apache Kafka sample): not run in this space.', ...liveLine].join('\n');
  lines.push(
    `PRACTICE (seeded Apache Kafka sample). Only ever acts on the practice issues.`,
    `Tally record for ${projectKey}, agent v${currentVersion}: ${counts.sampleScored} sample calls scored against the Apache Kafka maintainers' real decisions (${counts.sampleScoredAll} across all versions; ${counts.calls} calls sealed in total). Scores and autonomy below are for v${currentVersion} only.`,
    '',
    `Priority, urgent catch (real priority Highest or High): Tally caught ${a.priority.urgentHit} of ${a.priority.urgentTruth} (recall ${pct(a.priority.urgentRecall)}), precision ${pct(a.priority.urgentPrecision)} (${a.priority.urgentHit} of ${a.priority.urgentCalled} urgent calls right).`,
    `  always-Medium: recall ${pct(s.mode.priority.urgentRecall)}. text match: recall ${pct(s.text.priority.urgentRecall)}, precision ${pct(s.text.priority.urgentPrecision)}.`,
    `  Secondary: exact ${pct(a.priority.exact)} (always-Medium ${pct(s.mode.priority.exact)}, text match ${pct(s.text.priority.exact)}); within one level ${pct(a.priority.within)} (always-Medium ${pct(s.mode.priority.within)}, text match ${pct(s.text.priority.within)}).`,
    `  Priority: ${status(au.priority)}.`,
    '',
    `Duplicates: found ${a.duplicates.found} of ${a.duplicates.truth} (recall ${pct(a.duplicates.recall)}), precision ${pct(a.duplicates.precision)} (${a.duplicates.right} of ${a.duplicates.called}).`,
    `  text match: found ${s.text.duplicates.found} of ${s.text.duplicates.truth}, precision ${pct(s.text.duplicates.precision)}. never-duplicate finds none.`,
    `  Duplicates: ${status(au.duplicates)}.`,
  );
  for (const v of versions.filter((x) => !x.current && x.scored)) {
    const p = v.scores.agent;
    lines.push('', `Earlier version v${v.version} (${v.scored} calls, still sealed): priority exact ${pct(p.priority.exact)} (always-Medium ${pct(v.scores.mode.priority.exact)}, text match ${pct(v.scores.text.priority.exact)}); duplicates found ${p.duplicates.found} of ${p.duplicates.truth}. ${v.note}`);
  }
  lines.push('', lossText(s));
  lines.push(...rec.history.map((h) => `Practice: ${h.to === 'auto' ? 'earned' : 'LOST'} ${h.field} after ${h.at} calls (record #${h.seq}): ${h.why}.`));
  return [...lines, ...liveLine].join('\n');
}

const FIELD_NAMES = { duplicate: 'duplicates', duplicates: 'duplicates', priority: 'priority' };

/**
 * May Tally act alone on one field of this project right now? Read-only answer for other AI clients.
 * It covers Tally's own calls on the project's own issues, and says nothing about any other agent.
 */
export function permissionReport(rec, projectKey, fieldInput) {
  const field = FIELD_NAMES[String(fieldInput || '').trim().toLowerCase()];
  if (!field) return { error: 'field must be "duplicates" or "priority".' };
  const { own, chain, config } = rec;
  const d = own.autonomy[field];
  const a = own.scores.agent, m = own.scores.mode, t = own.scores.text;
  const scored = a.nBy[field];
  const last = own.history.filter((h) => h.field === field).at(-1) || null;
  const numbers = field === 'duplicates'
    ? { scoredCalls: scored, flags: a.duplicates.called, wrongFlags: a.duplicates.called - a.duplicates.right, realDuplicatesFound: a.duplicates.found, realDuplicates: a.duplicates.truth, foundByTextMatch: t.duplicates.found }
    : { scoredCalls: scored, exactlyRight: a.priority.exactN, exactlyRightIfAlwaysMostCommon: m.priority.exactN, urgentIssues: a.priority.urgentTruth, urgentCaught: a.priority.urgentHit, urgentCalls: a.priority.urgentCalled, urgentCallsRight: a.priority.urgentRight };
  return {
    agent: 'Tally triage', project: projectKey, field,
    permission: d.mode === 'auto' ? 'may act alone' : 'must ask',
    allows: d.mode === 'auto'
      ? (field === 'duplicates' ? 'Tally may link a duplicate by itself. Closing an issue still takes a person.' : 'Tally may set priority by itself, but never lowers one a person set.')
      : 'Tally may only suggest. A person decides.',
    reason: d.mode === 'auto' ? `Cleared every check on ${scored} scored calls.` : scored ? `${d.reasons.join('; ')}.` : 'Not tested on this project\'s issues yet.',
    numbers,
    lastChange: last ? { to: last.to === 'auto' ? 'earned' : 'lost', afterResults: last.at, record: last.seq } : null,
    record: chain.ok ? `intact, ${chain.length} entries` : `broken at entry ${chain.brokenAt}`,
    bar: { scoredCalls: config.minScored, ...config[field] },
    scope: 'Covers Tally\'s own calls on this project only. It says nothing about any other agent.',
  };
}
