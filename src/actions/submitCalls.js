// Rovo action submit-calls (UPDATE). For each call, in this order:
//   1. validate the call   2. SEAL it in the append-only record   3. act according to the field's
//   earned autonomy (apply, or post a suggestion)   4. only then, for sample issues, reveal the
//   maintainers' real decision and seal the reveal.
// The answer key is reached only through reveal.js, which refuses an unsealed call.
import { randomUUID } from 'node:crypto';
import * as jira from '../lib/jira.js';
import { authorizedProject } from '../lib/context.js';
import { validateCall, checkIssue, checkPriority, prioritySetByPerson, checkDuplicate, duplicateAction } from '../lib/guards.js';
import { append, readChain, getSample, getSettings, getEvidenceSnapshot, getIssueState, setIssueState } from '../lib/store.js';
import { buildRecord } from '../lib/record.js';
import { applyField } from '../lib/apply.js';
import { revealFor } from '../reveal.js';
import { AGENT_VERSION } from '../lib/version.js';

function parseCalls(callsJson) {
  if (Array.isArray(callsJson)) return callsJson;
  const text = String(callsJson || '').trim().replace(/^```(?:json)?|```$/g, '');
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : parsed.calls || [parsed];
}

export async function submitCalls(payload, context) {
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

  // Autonomy is decided once, from the record as it stood before this batch.
  const [records, settings, sample] = await Promise.all([readChain(projectKey), getSettings(projectKey), getSample(projectKey)]);
  const before = buildRecord(records, { force: settings.force });
  const autonomy = { priority: before.autonomy.priority.mode, duplicates: before.autonomy.duplicates.mode };

  const results = [];
  for (const r of raw) {
    const v = validateCall(r);
    const key = v.call?.issueKey || String(r?.issueKey || '?');
    if (!v.ok) { results.push({ issueKey: key, status: 'rejected', errors: v.errors }); continue; }
    const call = v.call;
    try {
      const snap = await getEvidenceSnapshot(projectKey, call.issueKey);
      if (!snap) { results.push({ issueKey: key, status: 'rejected', errors: ['not in a batch from get-batch; call get-batch first'] }); continue; }
      if (await getIssueState(call.issueKey)) { results.push({ issueKey: key, status: 'rejected', errors: ['this issue already has a sealed call'] }); continue; }
      const issue = await jira.getIssue(call.issueKey);
      const ok = checkIssue(issue, projectKey);
      if (!ok.ok) { results.push({ issueKey: key, status: 'rejected', errors: [ok.reason] }); continue; }
      const evidenceKeys = Object.fromEntries(snap.evidence.map((e) => [e.id, e.key]));

      // 2. SEAL. Nothing below can change this record.
      const sealed = await append(projectKey, {
        kind: 'call', callId: randomUUID(), agentVersion: AGENT_VERSION, mode: snap.mode, issueKey: call.issueKey, sampleId: issue.sampleId || null,
        priority: call.priority, duplicateOf: call.duplicateOf, confidence: call.confidence,
        evidenceIds: call.evidenceIds, evidenceKeys, reason: call.reason, baselines: snap.baselines, by: 'person',
      });
      await jira.setProperty(call.issueKey, 'tally.call', { callId: sealed.callId, seq: sealed.seq, hash: sealed.hash, sealedAt: sealed.sealedAt });

      // 3. Act per field.
      const state = {
        callId: sealed.callId, seq: sealed.seq, hash: sealed.hash, project: projectKey, mode: snap.mode,
        confidence: call.confidence, reason: call.reason, evidence: snap.evidence, evidenceIds: call.evidenceIds, fields: {},
      };
      const did = {};
      // Priority
      const changes = await jira.priorityHistory(call.issueKey);
      const pg = checkPriority({ current: issue.priority, proposed: call.priority, setByHuman: prioritySetByPerson({ changes, mode: snap.mode }) });
      if (!pg.ok) state.fields.priority = { value: call.priority, status: 'blocked', reason: pg.reason };
      else if (!pg.change) state.fields.priority = { value: call.priority, status: 'unchanged' };
      else state.fields.priority = { value: call.priority, status: 'suggested', from: issue.priority };
      // Duplicate
      if (call.duplicateOf) {
        let target = null;
        try { target = await jira.getIssue(call.duplicateOf); } catch { target = null; }
        const dg = checkDuplicate({ issue, target: target && { ...target, duplicateOf: target.links.find((l) => l.type === 'Duplicate' && l.key === issue.key) ? issue.key : null } });
        state.fields.duplicates = dg.ok
          ? { value: call.duplicateOf, status: 'suggested', action: duplicateAction(call.confidence) }
          : { value: call.duplicateOf, status: 'blocked', reason: dg.reason };
      }
      await setIssueState(call.issueKey, state);
      for (const field of ['priority', 'duplicates']) {
        const f = state.fields[field];
        if (!f) continue;
        if (f.status === 'suggested' && autonomy[field] === 'auto') {
          await applyField(projectKey, call.issueKey, field, 'auto');
          did[field] = field === 'duplicates' && f.action === 'relate' ? 'linked as related' : 'applied';
        } else {
          if (f.status === 'blocked') await append(projectKey, { kind: 'action', callId: sealed.callId, issueKey: call.issueKey, field, did: 'blocked', reason: f.reason });
          else if (f.status === 'suggested') await append(projectKey, { kind: 'action', callId: sealed.callId, issueKey: call.issueKey, field, did: 'suggested', value: f.value });
          did[field] = f.status === 'blocked' ? `blocked: ${f.reason}` : f.status;
        }
      }

      // 4. Reveal (sample issues only), after the seal and the action.
      let revealed = null;
      if (snap.mode === 'sample' && sealed.sampleId) {
        const truth = revealFor(sealed, sample);
        if (truth) {
          await append(projectKey, { kind: 'reveal', callId: sealed.callId, issueKey: call.issueKey, truth: { priority: truth.priority, duplicateOf: truth.duplicateOf }, sourceKey: truth.sourceKey, duplicateOfSourceKey: truth.duplicateOfSourceKey });
          revealed = {
            maintainersPriority: truth.priority,
            priorityMatch: truth.priority === call.priority,
            maintainersDuplicateOf: truth.duplicateOf,
            duplicateMatch: (truth.duplicateOf || null) === (call.duplicateOf || null),
            source: truth.sourceKey,
          };
        }
      }
      results.push({ issueKey: call.issueKey, status: 'sealed', seq: sealed.seq, hash: sealed.hash.slice(0, 12), priority: call.priority, duplicateOf: call.duplicateOf, did, revealed });
    } catch (e) {
      results.push({ issueKey: key, status: 'error', errors: [e.message] });
    }
  }

  const sealedN = results.filter((x) => x.status === 'sealed');
  const applied = sealedN.filter((x) => Object.values(x.did).some((d) => d === 'applied' || d === 'linked as related')).length;
  const suggested = sealedN.filter((x) => Object.values(x.did).includes('suggested')).length;
  const scored = sealedN.filter((x) => x.revealed);
  const summary = {
    sealed: sealedN.length, applied, suggested, rejected: results.length - sealedN.length,
    autonomyThisBatch: autonomy,
    againstMaintainers: scored.length ? {
      priorityExact: `${scored.filter((x) => x.revealed.priorityMatch).length} of ${scored.length}`,
      duplicatesRight: `${scored.filter((x) => x.revealed.duplicateMatch).length} of ${scored.length}`,
    } : null,
  };
  return { projectKey, summary, results };
}
