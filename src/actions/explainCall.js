// MCP tool explain-call (GET): why Tally linked, suggested or left one issue alone, from the sealed record. Reads only.
import * as jira from '../lib/jira.js';
import { authorizedProject, plainError } from '../lib/context.js';
import { readChain, getIssueState } from '../lib/store.js';
import { callReport } from '../lib/callReport.js';

export async function explainCall(payload, context) {
  try {
    const issueKey = String(payload?.issueKey || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(issueKey)) return { error: 'issueKey must look like KAN-123.' };
    // Jira answers as the calling person: an issue they cannot see is an error here too.
    const projectKey = await jira.visibleIssueProject(issueKey);
    await authorizedProject({ projectKey }, context, 'browse');
    const state = await getIssueState(issueKey);
    if (!state) return { issue: issueKey, called: false, note: 'Tally has made no call on this issue.' };
    return callReport(await readChain(state.project), state, issueKey);
  } catch (e) {
    return { error: plainError(e) };
  }
}
