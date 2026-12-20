// Trigger avi:jira:updated:issue (ignoreSelf): a person changing a field Tally auto-applied
// within 7 days counts as reverting it, a live miss sealed in the record.
import { getIssueState, setIssueState, append } from '../lib/store.js';

const WEEK = 7 * 24 * 3600 * 1000;

export async function issueUpdated(event) {
  if (event?.selfGenerated) return;
  const key = event?.issue?.key;
  if (!key) return;
  const st = await getIssueState(key);
  if (!st || st.mode !== 'live') return;
  const items = event?.changelog?.items || [];
  const touched = (name) => items.some((i) => String(i.field || i.fieldId || '').toLowerCase() === name);
  const checks = [
    ['priority', touched('priority')],
    ['duplicates', touched('status') || touched('resolution') || touched('link')],
  ];
  let changed = false;
  for (const [field, hit] of checks) {
    const f = st.fields?.[field];
    if (!hit || !f || f.status !== 'applied' || f.appliedBy !== 'auto' || f.outcome) continue;
    if (Date.now() - new Date(f.appliedAt).getTime() > WEEK) continue;
    const finalPriority = field === 'priority' ? (items.find((i) => i.field === 'priority')?.toString || null) : null;
    await append(st.project, { kind: 'outcome', callId: st.callId, issueKey: key, field, result: 'reverted', finalPriority, by: event.atlassianId || null });
    st.fields[field] = { ...f, outcome: 'reverted' };
    changed = true;
  }
  if (changed) await setIssueState(key, st);
}
