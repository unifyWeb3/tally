// Rovo action get-batch (GET): the next issues to triage, each with evidence E1-E5.
// It reads issues and earlier issues from Jira only. It cannot see the answer key.
import { authorizedProject } from '../lib/context.js';
import { buildBatch, buildPastBatch } from '../lib/batch.js';
import { rememberProject } from '../lib/store.js';

export async function getBatch(payload, context) {
  try {
    const { projectKey } = await authorizedProject(payload, context, 'browse');
    await rememberProject(projectKey);
    const size = Math.max(1, Math.min(10, parseInt(payload?.size, 10) || 10));
    const past = String(payload?.source || '').trim().toLowerCase() === 'past';
    const batch = past ? await buildPastBatch(projectKey, size) : await buildBatch(projectKey, size);
    if (past && !batch.issues.length) return { projectKey, mode: 'replay', issues: [], note: 'No closed issues left to test on in this project.' };
    if (!batch.issues.length) {
      return { projectKey, mode: batch.mode, issues: [], note: 'No untriaged issues left in this project. If it has no closed issues yet, an admin can press "Load a demo team" on the Tally page.' };
    }
    return {
      projectKey,
      mode: batch.mode,
      ...(past ? { blindTest: 'These issues are already closed. Their keys are made up and their priority, status, resolution and links are hidden. Decide only from the text and evidence given here. Do not search Jira for them.' } : {}),
      instructions: 'Decide priority (Highest, High, Medium, Low, Lowest) and duplicateOf (an evidence issue key or null) for EVERY issue, cite evidence ids, then call submit-calls once with all calls. Start from the base rates: most issues here are Medium. Call Highest or High only on a strong signal in the issue text (data loss, security, outage, crash or release blocker with no workaround). Set duplicateOf when an evidence issue describes the same failure. Keep confidence below 0.7 unless an evidence issue directly shows the answer.',
      baseRates: batch.baseRates,
      issues: batch.issues,
    };
  } catch (e) {
    return { error: e.message };
  }
}
