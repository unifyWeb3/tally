// A real run, replayed read-only for sites that have no Rovo. The data file holds the sealed records exactly as
// Tally wrote them; every score and permission shown is worked out from them again by the same code as a live space.
import run from '../data/recorded-run.json';
import { buildRecord } from './record.js';

/** Cut one sealed record into the moments worth seeing: tested, acted alone, then each undo. Pure. */
export function stagesOf(records) {
  const at = (test) => records.reduce((last, r, i) => (test(r) ? i + 1 : last), 0);
  const replayIds = new Set(records.filter((r) => r.kind === 'call' && r.mode === 'replay').map((r) => r.callId));
  const tested = at((r) => replayIds.has(r.callId));
  const firstUndo = records.findIndex((r) => r.kind === 'undo');
  const acted = firstUndo < 0 ? records.length : firstUndo;
  const cuts = [{ key: 'tested', n: tested }, { key: 'acted', n: acted }];
  records.forEach((r, i) => {
    if (r.kind === 'outcome' && r.result === 'reverted') cuts.push({ key: 'undone', n: i + 1, issueKey: r.issueKey });
  });
  return cuts.map((c) => {
    const { own } = buildRecord(records.slice(0, c.n), { history: false });
    const alone = records.slice(tested, c.n).filter((r) => r.kind === 'action' && r.by === 'auto').map((r) => ({ issueKey: r.issueKey, target: r.value }));
    return { ...c, autonomy: own.autonomy, scores: own.scores, alone };
  });
}

export function recordedRun() {
  const rec = buildRecord(run.records);
  return {
    space: run.space, recordedOn: run.recordedOn, chain: rec.chain, config: rec.config, history: rec.own.history,
    lastHash: run.records.at(-1).hash.slice(0, 12),
    stages: stagesOf(run.records),
    calls: run.records.filter((r) => r.kind === 'call').map((r) => {
      const reveal = run.records.find((x) => x.kind === 'reveal' && x.callId === r.callId);
      return { seq: r.seq, issueKey: r.issueKey, mode: r.mode, priority: r.priority, duplicateOf: r.duplicateOf, reason: r.reason, truth: reveal?.truth || null, hash: r.hash.slice(0, 10) };
    }),
  };
}
