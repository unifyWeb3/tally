// Rovo action submit-calls (UPDATE). For each call, in this order:
//   1. validate the call   2. SEAL it in the append-only record   3. act according to the field's
//   earned autonomy (apply, or post a suggestion)   4. only then, for sample issues, reveal the
//   maintainers' real decision and seal the reveal.
// The answer key is reached only through reveal.js, which refuses an unsealed call.
import { randomUUID } from 'node:crypto';
import * as jira from '../lib/jira.js';
import { authorizedProject } from '../lib/context.js';
import { validateCall, checkIssue, checkPriority, prioritySetByPerson, checkDuplicate, duplicateAction } from '../lib/guards.js';
import { append, readChain, getSample, getSettings, getEvidenceSnapshot, getIssueState, setIssueState, getTested, setTested } from '../lib/store.js';
import { buildRecord } from '../lib/record.js';
import { applyField } from '../lib/apply.js';
import { revealFor } from '../reveal.js';
import { teamDecision } from '../lib/replay.js';
import { AGENT_VERSION } from '../lib/version.js';

function parseCalls(callsJson) {
  if (Array.isArray(callsJson)) return callsJson;
  const text = String(callsJson || '').trim().replace(/^```(?:json)?|```$/g, '');
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : parsed.calls || [parsed];
}

export async function submitCalls(payload, context, { by = 'person' } = {}) {
  let auth;
  try {
    auth = await authorizedProject(payload, context, 'edit');
  } catch (e) {
    return { error: e.message };
  }
  const { projectKey } = auth;
  let raw;
  try {
    raw = parseCalls(payload?.callsJson);
  } catch {
    return { error: 'callsJson must be a JSON array of calls.' };
  }
  if (!raw.length) return { error: 'No calls given.' };
  if (raw.length > 10) return { error: 'At most 10 calls per batch.' };

  const [stored, settings, sample] = await Promise.all([readChain(projectKey), getSettings(projectKey), getSample(projectKey)]);
  const records = [...stored];
  const add = async (body) => { const r = await append(projectKey, body); records.push(r); return r; };
  // Permission is worked out from the sealed record again before every call, so a miss earlier in this
  // batch can take it away. Practice (Kafka) results only ever count for practice issues.
  const mayActAlone = (mode, field) => {
    if (mode === 'replay') return false;
    const rec = buildRecord(records, { force: settings.force, history: false });
    return (mode === 'sample' ? rec.autonomy : rec.own.autonomy)[field].mode === 'auto';
  };

  const results = [];
  for (const r of raw) {
    const v = validateCall(r);
    const key = v.call?.issueKey || String(r?.issueKey || '?');
    if (!v.ok) { results.push({ issueKey: key, status: 'rejected', errors: v.errors }); continue; }
    try {
      const snap = await getEvidenceSnapshot(projectKey, v.call.issueKey);
      if (!snap) { results.push({ issueKey: key, status: 'rejected', errors: ['not in a batch from get-batch; call get-batch first'] }); continue; }
      results.push(snap.mode === 'replay'
        ? await sealPast({ projectKey, call: v.call, snap, add })
        : await sealAndAct({ projectKey, call: v.call, snap, sample, add, records, mayActAlone, by }));
    } catch (e) {
      results.push({ issueKey: key, status: 'error', errors: [e.message] });
    }
  }

  const sealedN = results.filter((x) => x.status === 'sealed');
  const applied = sealedN.filter((x) => Object.values(x.did).some((d) => d.endsWith('on its own'))).length;
  const suggested = sealedN.filter((x) => Object.values(x.did).includes('suggested')).length;
  const scored = sealedN.filter((x) => x.revealed);
  const summary = {
    sealed: sealedN.length, applied, suggested, rejected: results.length - sealedN.length,
    blindTest: scored.some((x) => x.mode === 'replay') || undefined,
    againstRealDecisions: scored.length ? {
      priorityExact: `${scored.filter((x) => x.revealed.priorityMatch).length} of ${scored.length}`,
      duplicatesRight: `${scored.filter((x) => x.revealed.duplicateMatch).length} of ${scored.length}`,
    } : null,
  };
  return { projectKey, summary, results };
}

const evidenceKeysOf = (snap) => Object.fromEntries(snap.evidence.map((e) => [e.id, e.key]));
const matches = (call, truth) => ({ priorityMatch: truth.priority === call.priority, duplicateMatch: (truth.duplicateOf || null) === (call.duplicateOf || null) });

/** One call on an issue the team already closed: seal it, then read what the team decided. Never writes to Jira. */
async function sealPast({ projectKey, call, snap, add }) {
  const alias = call.issueKey;
  if (await getTested(projectKey, snap.realKey)) return { issueKey: alias, status: 'rejected', errors: ['this past issue was already tested'] };
  const duplicateOf = call.duplicateOf ? snap.aliases[call.duplicateOf] || call.duplicateOf : null;
  const sealed = await add({
    kind: 'call', callId: randomUUID(), agentVersion: AGENT_VERSION, mode: 'replay', issueKey: snap.realKey,
    priority: call.priority, duplicateOf, confidence: call.confidence,
    evidenceIds: call.evidenceIds, evidenceKeys: evidenceKeysOf(snap), reason: call.reason, baselines: snap.baselines, by: 'person',
  });
  await setTested(projectKey, snap.realKey, { callId: sealed.callId, seq: sealed.seq });
  // Only now, with the call sealed, is the team's decision read.
  const { truth, duplicateUnknown } = teamDecision(await jira.getIssue(snap.realKey), duplicateOf);
  await add({ kind: 'reveal', callId: sealed.callId, issueKey: snap.realKey, truth, source: 'team', ...(duplicateUnknown ? { duplicateUnknown } : {}) });
  return {
    issueKey: snap.realKey, testedAs: alias, mode: 'replay', status: 'sealed', seq: sealed.seq, hash: sealed.hash.slice(0, 12),
    priority: call.priority, duplicateOf, did: { all: 'tested only, nothing changed in Jira' },
    revealed: { teamPriority: truth.priority, teamDuplicateOf: truth.duplicateOf, ...matches({ ...call, duplicateOf }, truth) },
  };
}

/** One call on an open issue: seal it, act or suggest per field, then (practice issues only) reveal the answer. */
async function sealAndAct({ projectKey, call, snap, sample, add, records, mayActAlone, by }) {
  const { issueKey } = call;
  if (await getIssueState(issueKey)) return { issueKey, status: 'rejected', errors: ['this issue already has a sealed call'] };
  const issue = await jira.getIssue(issueKey);
  const ok = checkIssue(issue, projectKey);
  if (!ok.ok) return { issueKey, status: 'rejected', errors: [ok.reason] };
  const evidenceKeys = evidenceKeysOf(snap);
  const alone = { priority: mayActAlone(snap.mode, 'priority'), duplicates: mayActAlone(snap.mode, 'duplicates') };

  // 2. SEAL. Nothing below can change this record.
  const sealed = await add({
    kind: 'call', callId: randomUUID(), agentVersion: AGENT_VERSION, mode: snap.mode, issueKey, sampleId: issue.sampleId || null,
    priority: call.priority, duplicateOf: call.duplicateOf, confidence: call.confidence,
    evidenceIds: call.evidenceIds, evidenceKeys, reason: call.reason, baselines: snap.baselines, by,
  });

  // 3. Act per field. A failure here is recorded; the sealed call is still scored below.
  const did = {};
  try {
    await jira.setProperty(issueKey, 'tally.call', { callId: sealed.callId, seq: sealed.seq, hash: sealed.hash, sealedAt: sealed.sealedAt });
    const state = {
      callId: sealed.callId, seq: sealed.seq, hash: sealed.hash, project: projectKey, mode: snap.mode,
      confidence: call.confidence, reason: call.reason, evidence: snap.evidence, evidenceIds: call.evidenceIds, fields: {},
    };
    const changes = await jira.priorityHistory(issueKey);
    const pg = checkPriority({ current: issue.priority, proposed: call.priority, setByHuman: prioritySetByPerson({ changes, mode: snap.mode }) });
    if (!pg.ok) state.fields.priority = { value: call.priority, status: 'blocked', reason: pg.reason };
    else if (!pg.change) state.fields.priority = { value: call.priority, status: 'unchanged' };
    else state.fields.priority = { value: call.priority, status: 'suggested', from: issue.priority };
    if (call.duplicateOf) {
      let target = null;
      try { target = await jira.getIssue(call.duplicateOf); } catch { target = null; }
      const dg = checkDuplicate({ issue, evidenceKeys: Object.values(evidenceKeys), target: target && { ...target, duplicateOf: target.links.find((l) => l.type === 'Duplicate' && l.key === issue.key) ? issue.key : null } });
      state.fields.duplicates = dg.ok
        ? { value: call.duplicateOf, status: 'suggested', action: duplicateAction(call.confidence) }
        : { value: call.duplicateOf, status: 'blocked', reason: dg.reason };
    }
    await setIssueState(issueKey, state);
    for (const field of ['priority', 'duplicates']) {
      const f = state.fields[field];
      if (!f) continue;
      const note = { kind: 'action', callId: sealed.callId, issueKey, field };
      if (f.status === 'suggested' && alone[field]) {
        try {
          records.push(await applyField(projectKey, issueKey, field, 'auto'));
          did[field] = field === 'duplicates' ? 'linked on its own' : 'applied on its own';
        } catch (e) {
          await add({ ...note, did: 'failed', reason: e.message.slice(0, 200) });
          did[field] = `not applied: ${e.message.slice(0, 200)}`;
        }
      } else {
        if (f.status === 'blocked') await add({ ...note, did: 'blocked', reason: f.reason });
        else if (f.status === 'suggested') await add({ ...note, did: 'suggested', value: f.value });
        did[field] = f.status === 'blocked' ? `blocked: ${f.reason}` : f.status;
      }
    }
  } catch (e) {
    did.error = e.message.slice(0, 200);
  }

  // 4. Reveal (practice issues only), after the seal and the action.
  let revealed = null;
  if (snap.mode === 'sample' && sealed.sampleId) {
    const truth = revealFor(sealed, sample);
    if (truth) {
      await add({ kind: 'reveal', callId: sealed.callId, issueKey, truth: { priority: truth.priority, duplicateOf: truth.duplicateOf }, sourceKey: truth.sourceKey, duplicateOfSourceKey: truth.duplicateOfSourceKey });
      revealed = { maintainersPriority: truth.priority, maintainersDuplicateOf: truth.duplicateOf, ...matches(call, truth), source: truth.sourceKey };
    }
  }
  return { issueKey, mode: snap.mode, status: 'sealed', seq: sealed.seq, hash: sealed.hash.slice(0, 12), priority: call.priority, duplicateOf: call.duplicateOf, did, revealed };
}
