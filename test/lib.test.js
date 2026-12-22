import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seal, verify, canonicalJSON, GENESIS } from '../src/lib/chain.js';
import { validateCall, checkPriority, prioritySetByPerson, checkDuplicate, checkIssue, duplicateAction, undoPlan } from '../src/lib/guards.js';
import { scoreAll, isMiss } from '../src/lib/score.js';
import { decide, AUTONOMY } from '../src/lib/autonomy.js';
import { keyTerms, evidenceJql, textMatchBaseline, modePriority } from '../src/lib/evidence.js';

// ---------- chain ----------
function chainOf(n) {
  const out = [];
  let head = null;
  for (let i = 0; i < n; i++) {
    const r = seal(head, { kind: 'call', callId: `c${i}`, issueKey: `TS-${i + 1}`, priority: 'Medium', duplicateOf: null }, new Date(Date.UTC(2026, 11, 21, 0, i)));
    out.push(r);
    head = r;
  }
  return out;
}

test('chain: canonical JSON sorts keys at every depth', () => {
  assert.equal(canonicalJSON({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } }), '{"a":{"c":null,"d":[2,{"y":2,"z":1}]},"b":1}');
});

test('chain: first record links to genesis and a clean chain verifies', () => {
  const rs = chainOf(5);
  assert.equal(rs[0].prevHash, GENESIS);
  assert.equal(rs[4].seq, 5);
  assert.deepEqual(verify(rs), { ok: true, length: 5, head: rs[4].hash });
});

test('chain: tampering one record breaks verify at exactly that seq', () => {
  const rs = chainOf(6);
  rs[3] = { ...rs[3], priority: 'Highest' }; // seq 4 edited after sealing
  const v = verify(rs);
  assert.equal(v.ok, false);
  assert.equal(v.brokenAt, 4);
});

test('chain: re-hashing a tampered record still breaks the next link', () => {
  const rs = chainOf(6);
  const forged = { ...rs[2], priority: 'Low' };
  forged.hash = seal(rs[1], { kind: 'call', callId: 'c2', issueKey: 'TS-3', priority: 'Low', duplicateOf: null, sealedAt: rs[2].sealedAt }).hash;
  rs[2] = forged;
  assert.equal(verify(rs).brokenAt, 4);
});

test('chain: a deleted record is reported', () => {
  const rs = chainOf(5);
  rs.splice(2, 1);
  const v = verify(rs);
  assert.equal(v.ok, false);
  assert.equal(v.brokenAt, 3);
});

test('chain: seal refuses a body that carries its own hash', () => {
  assert.throws(() => seal(null, { hash: 'x' }));
});

// ---------- guards ----------
test('guards: validateCall normalises a good call', () => {
  const r = validateCall({ issueKey: 'ts-12', priority: 'high', duplicateOf: 'null', confidence: 0.8, evidenceIds: ['E1', 'X'], reason: 'Crash on start, same as E1' });
  assert.ok(r.ok);
  assert.deepEqual(r.call, { issueKey: 'TS-12', priority: 'High', duplicateOf: null, confidence: 0.8, evidenceIds: ['E1'], reason: 'Crash on start, same as E1' });
});

test('guards: validateCall rejects bad priority, confidence, self-duplicate and missing reason', () => {
  const r = validateCall({ issueKey: 'TS-1', priority: 'Urgent', duplicateOf: 'TS-1', confidence: 2 });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 4);
});

test('guards: reason is cut to 280 characters', () => {
  const r = validateCall({ issueKey: 'TS-1', priority: 'Low', confidence: 0.5, reason: 'x'.repeat(400) });
  assert.equal(r.call.reason.length, 280);
});

test('guards: never lower a priority a human set, but may raise it', () => {
  assert.equal(checkPriority({ current: 'High', proposed: 'Low', setByHuman: true }).ok, false);
  assert.equal(checkPriority({ current: 'Low', proposed: 'High', setByHuman: true }).ok, true);
  assert.equal(checkPriority({ current: 'High', proposed: 'Low', setByHuman: false }).ok, true);
  assert.equal(checkPriority({ current: null, proposed: 'Low', setByHuman: false }).change, true);
  assert.equal(checkPriority({ current: 'Low', proposed: 'Low', setByHuman: true }).change, false);
});

test('guards: a level Tally cannot rank is left alone (TL2-273: Critical, proposed Low)', () => {
  for (const setByHuman of [true, false]) {
    assert.equal(checkPriority({ current: 'Critical', proposed: 'Low', setByHuman }).ok, false);
    assert.equal(checkPriority({ current: 'Critical', proposed: 'Highest', setByHuman }).ok, false);
  }
});

test('guards: a priority chosen at creation counts as set by a person on live issues', () => {
  assert.equal(prioritySetByPerson({ changes: [], mode: 'live' }), true);
  assert.equal(prioritySetByPerson({ changes: [], mode: 'sample' }), false);
  assert.equal(prioritySetByPerson({ changes: [{ byType: 'atlassian' }], mode: 'sample' }), true);
  assert.equal(prioritySetByPerson({ changes: [{ byType: 'atlassian' }, { byType: 'app' }], mode: 'live' }), false);
  const setByHuman = prioritySetByPerson({ changes: [], mode: 'live' });
  assert.equal(checkPriority({ current: 'High', proposed: 'Low', setByHuman }).ok, false);
});

test('guards: duplicate target must exist, share the project, be older and not point back', () => {
  const issue = { key: 'TS-9', projectKey: 'TS', created: '2026-09-01T00:00:00Z' };
  assert.equal(checkDuplicate({ issue, target: null }).ok, false);
  assert.equal(checkDuplicate({ issue, target: { key: 'XX-1', projectKey: 'XX', created: '2026-01-01' } }).ok, false);
  assert.equal(checkDuplicate({ issue, target: { key: 'TS-10', projectKey: 'TS', created: '2026-10-01' } }).ok, false);
  assert.equal(checkDuplicate({ issue, target: { key: 'TS-2', projectKey: 'TS', created: '2026-01-01', duplicateOf: 'TS-9' } }).ok, false);
  assert.equal(checkDuplicate({ issue, target: { key: 'TS-2', projectKey: 'TS', created: '2026-01-01' } }).ok, true);
});

test('guards: same-day duplicate target counts as older by Jira creation order (TL2-239 -> TL2-212)', () => {
  // Real case: "Bump lz4 to 1.11.2", KAFKA-20937 duplicate of KAFKA-20936, both reported 2026-08-14.
  const issue = { key: 'TL2-239', projectKey: 'TL2', created: '2026-08-14', jiraCreated: '2026-12-21T09:02:40.000+0000' };
  const target = { key: 'TL2-212', projectKey: 'TL2', created: '2026-08-14', jiraCreated: '2026-12-21T09:02:30.000+0000' };
  assert.equal(checkDuplicate({ issue, target }).ok, true);
  // Same day, but the target was created after the issue: still refused.
  assert.equal(checkDuplicate({ issue: target, target: issue }).ok, false);
  // A live issue created today against a dated history issue.
  const live = { key: 'TL2-273', projectKey: 'TL2', created: '2026-12-21T10:00:00.000+0000', jiraCreated: '2026-12-21T10:00:00.000+0000' };
  assert.equal(checkDuplicate({ issue: live, target }).ok, true);
});

test('guards: only open issues in the given project', () => {
  assert.equal(checkIssue({ projectKey: 'TS', statusCategory: 'new' }, 'TS').ok, true);
  assert.equal(checkIssue({ projectKey: 'XX', statusCategory: 'new' }, 'TS').ok, false);
  assert.equal(checkIssue({ projectKey: 'TS', statusCategory: 'done' }, 'TS').ok, false);
});

test('guards: low-confidence duplicates only link "relates to"', () => {
  assert.equal(duplicateAction(0.49), 'relate');
  assert.equal(duplicateAction(0.5), 'resolve');
});

test('guards: undo restores stored previous values', () => {
  const steps = undoPlan({ priority: { from: 'Medium', to: 'High' }, duplicate: { action: 'resolve', target: 'TS-2', linkId: '77', fromStatus: 'Open', fromResolution: null } });
  assert.deepEqual(steps, [
    { field: 'priority', to: 'Medium' },
    { field: 'link', remove: '77', target: 'TS-2' },
    { field: 'status', to: 'Open', resolution: null },
  ]);
});

// ---------- scoring ----------
const item = (call, truth, text = { priority: 'Medium', duplicateOf: null }, confidence = 0.8) => ({
  call, truth, confidence, baselines: { mode: { priority: 'Medium', duplicateOf: null }, text },
});

test('score: exact, within-one, urgent catch and duplicates for agent and both baselines', () => {
  const items = [
    item({ priority: 'High', duplicateOf: null }, { priority: 'High', duplicateOf: null }),
    item({ priority: 'Highest', duplicateOf: null }, { priority: 'Medium', duplicateOf: null }),
    item({ priority: 'Low', duplicateOf: 'H1' }, { priority: 'Medium', duplicateOf: 'H1' }, { priority: 'Low', duplicateOf: 'H1' }),
    item({ priority: 'Medium', duplicateOf: 'H2' }, { priority: 'Highest', duplicateOf: null }),
  ];
  const s = scoreAll(items);
  assert.equal(s.agent.n, 4);
  assert.equal(s.agent.priority.exactN, 1);
  assert.equal(s.agent.priority.withinN, 2);
  assert.equal(s.agent.priority.urgentRecall, 0.5); // caught High, missed Highest
  assert.equal(s.agent.priority.urgentPrecision, 0.5); // called 2 urgent, 1 right
  assert.equal(s.agent.duplicates.precision, 0.5);
  assert.equal(s.agent.duplicates.recall, 1);
  assert.equal(s.mode.priority.urgentRecall, 0); // always-Medium catches none
  assert.equal(s.mode.priority.urgentPrecision, null);
  assert.equal(s.mode.priority.within, 0.75);
  assert.equal(s.mode.duplicates.recall, 0);
  assert.equal(s.text.duplicates.recall, 1);
});

test('score: calibration buckets count fully right calls', () => {
  const s = scoreAll([
    item({ priority: 'Low', duplicateOf: null }, { priority: 'Low', duplicateOf: null }, undefined, 0.95),
    item({ priority: 'Low', duplicateOf: null }, { priority: 'High', duplicateOf: null }, undefined, 0.95),
    item({ priority: 'Low', duplicateOf: null }, { priority: 'Low', duplicateOf: null }, undefined, 0.3),
  ]);
  const top = s.calibration.at(-1);
  assert.equal(top.n, 2);
  assert.equal(top.right, 1);
  assert.equal(s.calibration[0].n, 1);
});

test('score: a priority miss is wrong urgency or more than one level off', () => {
  assert.equal(isMiss('priority', item({ priority: 'Medium' }, { priority: 'Low' })), false);
  assert.equal(isMiss('priority', item({ priority: 'Medium' }, { priority: 'High' })), true);
  assert.equal(isMiss('priority', item({ priority: 'Lowest' }, { priority: 'Medium' })), true);
  assert.equal(isMiss('duplicates', item({ priority: 'Low', duplicateOf: 'H1' }, { priority: 'Low', duplicateOf: null })), true);
});

// ---------- autonomy ----------
function run({ n, urgentEvery, catchUrgent, falseUrgentEvery = 0, dupEvery = 0, dupRight = true }) {
  const items = [];
  for (let i = 0; i < n; i++) {
    const urgent = urgentEvery && i % urgentEvery === 0;
    const falseUrgent = !urgent && falseUrgentEvery && i % falseUrgentEvery === 1;
    const isDup = dupEvery && i % dupEvery === 2;
    const truth = { priority: urgent ? 'High' : 'Medium', duplicateOf: isDup ? `H${i}` : null };
    const call = {
      priority: urgent ? (catchUrgent ? 'High' : 'Medium') : falseUrgent ? 'High' : 'Medium',
      duplicateOf: isDup && dupRight ? `H${i}` : null,
    };
    items.push(item(call, truth));
  }
  return { items, scores: scoreAll(items) };
}

test('autonomy: priority stays kept back under 30 scored calls even when perfect', () => {
  const { items, scores } = run({ n: 20, urgentEvery: 3, catchUrgent: true });
  const d = decide('priority', scores, items);
  assert.equal(d.mode, 'suggest');
  assert.match(d.reasons[0], /at least 30 scored calls/);
});

test('autonomy: priority earns auto-apply with urgent recall ≥ 80% and precision ≥ 60% over 30+', () => {
  const { items, scores } = run({ n: 40, urgentEvery: 5, catchUrgent: true, falseUrgentEvery: 20 });
  const d = decide('priority', scores, items);
  assert.equal(scores.agent.priority.urgentRecall, 1);
  assert.ok(scores.agent.priority.urgentPrecision >= 0.6);
  assert.equal(d.mode, 'auto', d.reasons.join('; '));
});

test('autonomy: priority is kept back when it misses urgent issues', () => {
  const { items, scores } = run({ n: 40, urgentEvery: 5, catchUrgent: false });
  assert.equal(decide('priority', scores, items).mode, 'suggest');
});

test('autonomy: too few urgent issues keeps priority back', () => {
  const { items, scores } = run({ n: 40, urgentEvery: 15, catchUrgent: true });
  const d = decide('priority', scores, items);
  assert.equal(scores.agent.priority.urgentTruth, 3);
  assert.equal(d.mode, 'suggest');
  assert.ok(d.reasons.some((r) => r.includes('urgent issues scored')));
});

test('autonomy: 3 misses in the last 10 drops a field back to asking first', () => {
  const { items } = run({ n: 40, urgentEvery: 5, catchUrgent: true });
  for (let i = 0; i < 3; i++) items.push(item({ priority: 'Lowest', duplicateOf: null }, { priority: 'Medium', duplicateOf: null }));
  const d = decide('priority', scoreAll(items), items);
  assert.equal(d.mode, 'suggest');
  assert.ok(d.reasons.some((r) => r.includes('misses in the last 10')));
});

test('autonomy: admin can always force a field to ask first', () => {
  const { items, scores } = run({ n: 40, urgentEvery: 5, catchUrgent: true });
  const d = decide('priority', scores, items, { forced: true });
  assert.equal(d.earned, true);
  assert.equal(d.mode, 'suggest');
});

test('autonomy: duplicates need precision ≥ 85% and must beat both baselines', () => {
  const good = run({ n: 40, dupEvery: 4, dupRight: true });
  assert.equal(decide('duplicates', good.scores, good.items).mode, 'auto');
  const none = run({ n: 40, dupEvery: 4, dupRight: false });
  assert.equal(decide('duplicates', none.scores, none.items).mode, 'suggest');
});

test('autonomy: thresholds live in one frozen config', () => {
  assert.equal(AUTONOMY.minScored, 30);
  assert.equal(AUTONOMY.priority.urgentRecall, 0.8);
  assert.equal(AUTONOMY.priority.urgentPrecision, 0.6);
  assert.ok(Object.isFrozen(AUTONOMY));
});

// ---------- evidence / baselines ----------
test('evidence: key terms drop stop words and numbers', () => {
  const t = keyTerms('Consumer fails to commit offsets after rebalance in 4.1');
  assert.ok(t.includes('rebalance') && t.includes('consumer') && t.includes('offsets'));
  assert.ok(!t.includes('after') && !t.includes('fails'));
});

test('evidence: JQL is scoped to the project, earlier issues, and strips quotes', () => {
  const jql = evidenceJql('TS', { key: 'TS-9', summary: 'Broker "crash" on startup', created: '2026-09-01T10:00:00Z' });
  assert.match(jql, /^project = "TS" AND key != "TS-9" AND created < "2026-09-01" AND text ~ "/);
  assert.ok(!jql.includes('\\"'));
  assert.equal((jql.match(/"/g) || []).length, 8);
});

test('baseline: text match calls a duplicate only with enough shared terms and copies priority', () => {
  const issue = { summary: 'Producer idempotence breaks transactional retries' };
  const ev = [{ key: 'TS-3', summary: 'Transactional retries broken when producer idempotence enabled', priority: 'High' }];
  assert.deepEqual(textMatchBaseline(issue, ev), { priority: 'High', duplicateOf: 'TS-3' });
  assert.deepEqual(textMatchBaseline({ summary: 'Docs typo in quickstart' }, ev), { priority: 'High', duplicateOf: null });
  assert.deepEqual(textMatchBaseline(issue, []), { priority: 'Medium', duplicateOf: null });
  assert.equal(modePriority(['Low', 'Medium', 'Medium', null]), 'Medium');
});

// ---- v2: evidence ranking, base rates, agent versions ----
import { rankBySimilarity, baseRates, searchTerms } from '../src/lib/evidence.js';
import { AGENT_VERSION } from '../src/lib/version.js';
import { buildRecord, recordText } from '../src/lib/record.js';

test('rankBySimilarity puts the same failure first and drops unrelated issues', () => {
  const issue = { summary: 'Consumer rebalance hangs after broker restart', description: 'The consumer group never finishes rebalancing.' };
  const cands = [
    { key: 'A', summary: 'Docs typo in quickstart', description: 'Fix spelling', created: '2026-01-01' },
    { key: 'B', summary: 'Rebalance hangs forever when broker restarts', description: 'consumer group stuck', created: '2026-01-02' },
    { key: 'C', summary: 'Producer metrics missing', description: 'consumer unrelated', created: '2026-01-03' },
  ];
  const r = rankBySimilarity(issue, cands);
  assert.equal(r[0].key, 'B');
  assert.ok(!r.some((x) => x.key === 'A'));
});

test('searchTerms splits dotted and camel names into words', () => {
  const t = searchTerms('InternalTopologyBuilder.validate fails on GlobalKTable');
  assert.ok(t.includes('topology') && t.includes('validate'));
});

test('baseRates counts shares, most common first', () => {
  const r = baseRates(['Medium', 'Medium', 'Low', null, 'High']);
  assert.deepEqual(r[0], { priority: 'Medium', n: 2, share: 0.5 });
  assert.equal(r.length, 3);
});

test('record splits by agent version; unversioned calls are v1 and do not count toward autonomy', () => {
  const recs = [];
  const mk = (i, version) => {
    const call = { kind: 'call', callId: `c${i}`, mode: 'sample', issueKey: `T-${i}`, priority: 'High', duplicateOf: null, confidence: 0.9, baselines: { mode: { priority: 'Medium', duplicateOf: null }, text: { priority: 'Medium', duplicateOf: null } } };
    if (version) call.agentVersion = version;
    recs.push(call, { kind: 'reveal', callId: `c${i}`, truth: { priority: 'Medium', duplicateOf: null } });
  };
  for (let i = 0; i < 3; i++) mk(i);
  mk(9, 2);
  const chained = [];
  for (const r of recs) chained.push(seal(chained.at(-1) || null, r));
  const rec = buildRecord(chained, { current: 2 });
  assert.equal(rec.counts.sampleScored, 1);
  assert.equal(rec.counts.sampleScoredAll, 4);
  const v1 = rec.versions.find((v) => v.version === 1);
  assert.equal(v1.scored, 3);
  assert.equal(rec.scores.agent.n, 1);
  assert.ok(rec.recent.some((r) => r.version === 1) && rec.recent.some((r) => r.version === 2));
  assert.match(recordText(rec, 'TAL'), /Earlier version v1 \(3 calls/);
  assert.equal(AGENT_VERSION, 3);
});

import { isEarlier } from '../src/lib/batch.js';
test('isEarlier: different dates, same-day tie by Jira creation order, full timestamps', () => {
  const t = { key: 'T', created: '2026-08-14', jiraCreated: '2026-12-21T00:40:00.000+0000' };
  assert.equal(isEarlier({ key: 'H', created: '2026-08-13', jiraCreated: '2026-12-21T00:39:00.000+0000' }, t), true);
  assert.equal(isEarlier({ key: 'H', created: '2026-08-14', jiraCreated: '2026-12-21T00:39:00.000+0000' }, t), true);
  assert.equal(isEarlier({ key: 'H', created: '2026-08-14', jiraCreated: '2026-12-21T00:41:00.000+0000' }, t), false);
  assert.equal(isEarlier({ key: 'H', created: '2026-08-15', jiraCreated: '2026-12-21T00:39:00.000+0000' }, t), false);
  assert.equal(isEarlier({ key: 'T', created: '2026-08-01' }, t), false);
  assert.equal(isEarlier({ key: 'L', created: '2026-12-20T10:00:00.000+0000' }, { key: 'M', created: '2026-12-20T11:00:00.000+0000' }), true);
});
