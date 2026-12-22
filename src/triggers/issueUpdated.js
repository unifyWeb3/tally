// Trigger avi:jira:updated:issue (ignoreSelf): what people do in Jira after a live call is its outcome.
// They never need to open the Tally panel. Each outcome is sealed in the record.
import { getIssueState, setIssueState, append } from '../lib/store.js';
import { outcomeFromChange } from '../lib/outcome.js';

export async function issueUpdated(event) {
  if (event?.selfGenerated) return;
  const key = event?.issue?.key;
  if (!key) return;
  const st = await getIssueState(key);
  if (!st || st.mode !== 'live') return;
  const items = event?.changelog?.items || [];
  let changed = false;
  for (const field of ['priority', 'duplicates']) {
    const f = st.fields?.[field];
    const o = f && outcomeFromChange(field, f, items);
    if (!o) continue;
    await append(st.project, { kind: 'outcome', callId: st.callId, issueKey: key, field, result: o.result, ...(o.finalPriority !== undefined ? { finalPriority: o.finalPriority } : {}), by: 'person' });
    st.fields[field] = { ...f, status: o.status, outcome: o.result };
    changed = true;
  }
  if (changed) await setIssueState(key, st);
}
