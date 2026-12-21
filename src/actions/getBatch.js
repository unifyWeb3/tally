// Rovo action get-batch (GET): the next issues to triage, each with evidence E1-E5.
// It reads issues and earlier issues from Jira only. It cannot see the answer key.
import { authorizedProject } from '../lib/context.js';
import { buildBatch } from '../lib/batch.js';
import { rememberProject } from '../lib/store.js';

export async function getBatch(payload, context) {
  try {
    const { projectKey } = await authorizedProject(payload, context, 'browse');
    await rememberProject(projectKey);
    const size = Math.max(1, Math.min(10, parseInt(payload?.size, 10) || 10));
    const batch = await buildBatch(projectKey, size);
    if (!batch.issues.length) {
      return { projectKey, mode: batch.mode, issues: [], note: 'No untriaged issues. If this is a new site, an admin can press "Load real sample" on the Tally project page.' };
    }
    return {
      projectKey,
      mode: batch.mode,
      instructions: 'Decide priority (Highest, High, Medium, Low, Lowest) and duplicateOf (an evidence issue key or null) for EVERY issue, cite evidence ids, then call submit-calls once with all calls. Start from the base rates: most issues here are Medium. Call Highest or High only on a strong signal in the issue text (data loss, security, outage, crash or release blocker with no workaround). Set duplicateOf when an evidence issue describes the same failure. Keep confidence below 0.7 unless an evidence issue directly shows the answer.',
      baseRates: batch.baseRates,
      issues: batch.issues,
    };
  } catch (e) {
    return { error: e.message };
  }
}
