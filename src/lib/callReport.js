// One sealed call, told plainly: what Tally said, on what evidence, what it did and what people did next. Pure.
import { verify } from './chain.js';

export function callReport(records, state, issueKey) {
  const mine = records.filter((r) => r.callId === state.callId);
  const call = mine.find((r) => r.kind === 'call');
  if (!call) return { error: `The sealed call for ${issueKey} is missing from the record.` };
  const chain = verify(records);
  const cited = (call.evidenceIds || []).map((id) => ({ id, issue: call.evidenceKeys?.[id] || null }));
  return {
    issue: issueKey, called: true,
    said: { priority: call.priority, duplicateOf: call.duplicateOf || null, confidence: call.confidence },
    reason: call.reason, citedEvidence: cited,
    now: Object.fromEntries(Object.entries(state.fields || {}).map(([field, f]) => [field, {
      status: f.status, doneBy: f.appliedBy === 'auto' ? 'Tally, on its own' : f.appliedBy ? 'a person' : null, ...(f.reason ? { why: f.reason } : {}),
    }])),
    history: mine.filter((r) => r.kind !== 'call' && r.kind !== 'reveal').map((r) => ({ entry: r.seq, at: r.sealedAt, what: r.kind === 'outcome' ? r.result : r.did || r.kind, field: r.field || null })),
    sealed: { entry: call.seq, at: call.sealedAt, hash: call.hash.slice(0, 12) },
    record: chain.ok ? `intact, ${chain.length} entries` : `broken at entry ${chain.brokenAt}`,
    note: 'The reason is the AI model\'s own words, written before the outcome was known.',
  };
}
