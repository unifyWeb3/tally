// Apply and undo a sealed call's changes in Jira. Every change stores its previous values
// (in the action record and in issue state) so Undo puts them back: priority, link, and status where the workflow allows it.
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
    did = action === 'relate' ? 'linked-related' : 'linked-duplicate';
    // Acting alone, Tally only links. Closing takes a person, and a workflow that can say "Duplicate".
    if (action === 'resolve' && by === 'person') {
      try {
        if (await jira.resolveAsDuplicate(issueKey)) { previous.resolved = true; did = 'resolved-duplicate'; }
      } catch (e) { console.warn(`could not close ${issueKey} as Duplicate, left it linked: ${e.message}`); }
    }
  }
  const rec = await append(project, { kind: 'action', callId: st.callId, issueKey, field, did, value: s.value, previous, by });
  st.fields[field] = { ...s, status: 'applied', did, previous, appliedAt: rec.sealedAt, appliedBy: by };
  await setIssueState(issueKey, st);
  return rec;
}

/** Undo an applied field: restore the stored previous values, then seal an undo record. */
export async function undoField(project, issueKey, field, by) {
  const st = await getIssueState(issueKey);
  const s = st?.fields?.[field];
  if (!s || s.status !== 'applied') throw new Error(`nothing applied for ${field}`);
  // Someone made this change by hand in Jira, so there is nothing of Tally's to restore.
  if (!s.previous) throw new Error('A person made this change in Jira. Change it back there and Tally will count it.');
  if (field === 'priority') {
    if (s.previous.priority) await jira.setPriority(issueKey, s.previous.priority);
  } else {
    if (s.previous.resolved) await jira.reopen(issueKey, s.previous.status);
    if (s.previous.linkId) await jira.deleteLink(s.previous.linkId);
  }
  const rec = await append(project, { kind: 'undo', callId: st.callId, issueKey, field, restored: s.previous, by });
  // Undoing a change on a live issue counts as a miss, once: the trigger may have sealed it already.
  if (st.mode === 'live' && s.outcome !== 'reverted') {
    await append(project, { kind: 'outcome', callId: st.callId, issueKey, field, result: 'reverted', finalPriority: s.previous.priority || null });
  }
  st.fields[field] = { ...s, status: 'undone', outcome: st.mode === 'live' ? 'reverted' : s.outcome, undoneAt: rec.sealedAt };
  await setIssueState(issueKey, st);
  return rec;
}
