// Apply and undo a sealed call's changes in Jira. Every change stores its previous values
// (in the action record and in issue state) so Undo always restores exactly what was there.
import * as jira from './jira.js';
import { duplicateAction } from './guards.js';
import { append, getIssueState, setIssueState } from './store.js';

/** Apply one field of a call. Returns the action record. `by` is 'auto' or 'person'. Tally stores no account IDs:
 * who did it is checked by Jira permissions at the time, not kept. */
export async function applyField(project, issueKey, field, by) {
  const st = await getIssueState(issueKey);
  if (!st) throw new Error('no Tally call on this issue');
  const s = st.fields[field];
  if (!s || !['suggested', 'pending'].includes(s.status)) throw new Error(`nothing to apply for ${field}`);
  let previous;
  let did;
  if (field === 'priority') {
    const issue = await jira.getIssue(issueKey);
    previous = { priority: issue.priority };
    await jira.setPriority(issueKey, s.value);
    did = 'applied';
  } else {
    const issue = await jira.getIssue(issueKey);
    const action = duplicateAction(st.confidence);
    const linkType = action === 'relate' ? 'Relates' : 'Duplicate';
    const linkId = await jira.link(linkType, issueKey, s.value);
    previous = { status: issue.status, linkId, linkType };
    if (action === 'resolve') {
      const jiraStatus = (await jira.getIssue(issueKey)).status;
      await jira.resolveAsDuplicate(issueKey);
      previous.status = jiraStatus;
      previous.resolved = true;
    }
    did = action === 'relate' ? 'linked-related' : 'resolved-duplicate';
  }
  const rec = await append(project, { kind: 'action', callId: st.callId, issueKey, field, did, value: s.value, previous, by });
  st.fields[field] = { ...s, status: 'applied', previous, appliedAt: rec.sealedAt, appliedBy: by };
  await setIssueState(issueKey, st);
  return rec;
}

/** Undo an applied field: restore the stored previous values, then seal an undo record. */
export async function undoField(project, issueKey, field, by) {
  const st = await getIssueState(issueKey);
  const s = st?.fields?.[field];
  if (!s || s.status !== 'applied') throw new Error(`nothing applied for ${field}`);
  if (field === 'priority') {
    if (s.previous.priority) await jira.setPriority(issueKey, s.previous.priority);
  } else {
    if (s.previous.resolved) await jira.reopen(issueKey, s.previous.status);
    if (s.previous.linkId) await jira.deleteLink(s.previous.linkId);
  }
  const rec = await append(project, { kind: 'undo', callId: st.callId, issueKey, field, restored: s.previous, by });
  // Undoing an auto-applied change counts as the team reverting it (a live miss).
  if (st.mode === 'live' && s.appliedBy === 'auto') {
    await append(project, { kind: 'outcome', callId: st.callId, issueKey, field, result: 'reverted', finalPriority: s.previous.priority || null });
  }
  st.fields[field] = { ...s, status: 'undone', undoneAt: rec.sealedAt };
  await setIssueState(issueKey, st);
  return rec;
}
