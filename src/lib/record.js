// Build the track record from the chain. Pure: input is the list of sealed records.
import { verify } from './chain.js';
import { scoreAll } from './score.js';
import { decide, AUTONOMY } from './autonomy.js';
import { AGENT_VERSION, VERSION_NOTES, versionOf } from './version.js';

const pct = (x) => (x === null || x === undefined ? 'n/a' : `${Math.round(x * 100)}%`);

export function buildRecord(records, { force = {}, config = AUTONOMY, current = AGENT_VERSION } = {}) {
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

  const sampleItems = [];
  const recentItems = [];
  const live = { calls: 0, accepted: 0, rejected: 0, kept: 0, reverted: 0, undone: 0, pending: 0 };
  for (const c of calls.values()) {
    const callPred = { priority: c.call.priority, duplicateOf: c.call.duplicateOf || null };
    if (c.call.mode === 'sample' && c.reveal) {
      const it = { call: callPred, baselines: c.call.baselines, truth: c.reveal.truth, confidence: c.call.confidence, seq: c.call.seq, version: versionOf(c.call) };
      sampleItems.push(it);
      recentItems.push(it);
    } else if (c.call.mode === 'live') {
      live.calls += 1;
      const ends = c.events.filter((e) => e.kind === 'outcome');
      if (!ends.length) live.pending += 1;
      for (const e of ends) {
        live[e.result] = (live[e.result] || 0) + 1;
        // A live outcome is a hit if the team kept or accepted the call, a miss otherwise.
        const ok = e.result === 'accepted' || e.result === 'kept';
        const truth = ok ? callPred : { priority: e.field === 'priority' ? e.finalPriority || '?' : callPred.priority, duplicateOf: e.field === 'duplicates' ? null : callPred.duplicateOf };
        recentItems.push({ call: callPred, truth, confidence: c.call.confidence, seq: e.seq, field: e.field });
      }
    }
  }
  // Headline scores and autonomy use the current agent version only: an earlier version's calls
  // stay sealed and visible per version (below), but they describe a different agent.
  const currentItems = sampleItems.filter((it) => it.version === current);
  const scores = scoreAll(currentItems);
  const versionList = [...new Set([...sampleItems.map((it) => it.version), current])].sort((a, b) => b - a);
  const versions = versionList.map((v) => {
    const items = sampleItems.filter((it) => it.version === v);
    return { version: v, current: v === current, note: VERSION_NOTES[v] || '', scored: items.length, scores: scoreAll(items) };
  });
  const fieldRecent = (f) => recentItems.filter((it) => (!it.field || it.field === f) && (it.version === undefined || it.version === current)).sort((a, b) => a.seq - b.seq);
  // A broken chain freezes autonomy: nothing acts on its own until the record verifies again.
  const autonomy = {
    priority: decide('priority', scores, sampleItems, { forced: !!force.priority || !chain.ok, config, recentItems: fieldRecent('priority') }),
    duplicates: decide('duplicates', scores, sampleItems, { forced: !!force.duplicates || !chain.ok, config, recentItems: fieldRecent('duplicates') }),
  };
  if (!chain.ok) for (const f of ['priority', 'duplicates']) autonomy[f].reasons.unshift(`record broken at seq ${chain.brokenAt}`);

  const recent = [...calls.values()].slice(-15).reverse().map((c) => ({
    callId: c.call.callId, seq: c.call.seq, issueKey: c.call.issueKey, mode: c.call.mode,
    priority: c.call.priority, duplicateOf: c.call.duplicateOf, confidence: c.call.confidence, version: versionOf(c.call),
    did: c.actions.map((a) => `${a.field}: ${a.did}`).join(', ') || 'sealed',
    truth: c.reveal?.truth || null, sourceKey: c.reveal?.sourceKey || null, hash: c.call.hash,
    events: c.events.map((e) => e.kind === 'outcome' ? e.result : e.kind),
  }));

  return {
    chain, scores, autonomy, live, recent, config, versions, currentVersion: current,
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
    for (const [name, key] of [['always-Medium', 'mode'], ['text match', 'text']]) {
      const b = get(scores[key]);
      if (b !== null && b >= a) out.push(`${label}: ${name} ${pct(b)} vs Tally ${pct(a)}${b === a ? ' (tie)' : ''}`);
    }
  }
  return out;
}

/** Plain-text record for the agent to quote. */
export function recordText(rec, projectKey) {
  const { scores: s, autonomy: au, chain, counts, live, versions = [], currentVersion } = rec;
  const a = s.agent;
  if (!counts.calls) return `Tally has no sealed calls in ${projectKey} yet. Nothing has earned autonomy: both fields ask first.`;
  const status = (d) => (d.mode === 'auto' ? 'EARNED: acts on its own' : `KEPT BACK: asks first${d.reasons.length ? ` (${d.reasons.join('; ')})` : ''}`);
  const lines = [
    `Tally record for ${projectKey}, agent v${currentVersion}: ${counts.sampleScored} sample calls scored against the Apache Kafka maintainers' real decisions (${counts.sampleScoredAll} across all versions; ${counts.calls} calls sealed in total). Scores and autonomy below are for v${currentVersion} only.`,
    `Record chain: ${chain.ok ? `intact, ${chain.length} records` : `BROKEN at seq ${chain.brokenAt} (${chain.reason})`}.`,
    '',
    `Priority, urgent catch (real priority Highest or High): Tally caught ${a.priority.urgentHit} of ${a.priority.urgentTruth} (recall ${pct(a.priority.urgentRecall)}), precision ${pct(a.priority.urgentPrecision)} (${a.priority.urgentHit} of ${a.priority.urgentCalled} urgent calls right).`,
    `  always-Medium: recall ${pct(s.mode.priority.urgentRecall)}. text match: recall ${pct(s.text.priority.urgentRecall)}, precision ${pct(s.text.priority.urgentPrecision)}.`,
    `  Secondary: exact ${pct(a.priority.exact)} (always-Medium ${pct(s.mode.priority.exact)}, text match ${pct(s.text.priority.exact)}); within one level ${pct(a.priority.within)} (always-Medium ${pct(s.mode.priority.within)}, text match ${pct(s.text.priority.within)}).`,
    `  Priority: ${status(au.priority)}.`,
    '',
    `Duplicates: found ${a.duplicates.found} of ${a.duplicates.truth} (recall ${pct(a.duplicates.recall)}), precision ${pct(a.duplicates.precision)} (${a.duplicates.right} of ${a.duplicates.called}).`,
    `  text match: found ${s.text.duplicates.found} of ${s.text.duplicates.truth}, precision ${pct(s.text.duplicates.precision)}. never-duplicate finds none.`,
    `  Duplicates: ${status(au.duplicates)}.`,
  ];
  for (const v of versions.filter((x) => !x.current && x.scored)) {
    const p = v.scores.agent;
    lines.push('', `Earlier version v${v.version} (${v.scored} calls, still sealed): priority exact ${pct(p.priority.exact)} (always-Medium ${pct(v.scores.mode.priority.exact)}, text match ${pct(v.scores.text.priority.exact)}); duplicates found ${p.duplicates.found} of ${p.duplicates.truth}. ${v.note}`);
  }
  const l = losses(s);
  lines.push('', l.length ? `Where Tally does not beat a baseline: ${l.join('; ')}.` : 'Tally beats both baselines on every metric so far.');
  if (live.calls) lines.push(`Live issues: ${live.calls} calls; accepted ${live.accepted}, rejected ${live.rejected}, kept ${live.kept}, reverted ${live.reverted}, waiting ${live.pending}.`);
  return lines.join('\n');
}
