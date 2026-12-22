// Daily scheduled trigger: an auto-applied change on a live issue that nobody reverted
// within 7 days becomes a "kept" outcome in the record. It is sealed but never scored: silence isn't agreement.
import { kvs, WhereConditions } from '@forge/kvs';
import { append, setIssueState } from '../lib/store.js';

const WEEK = 7 * 24 * 3600 * 1000;

export async function sweep() {
  let cursor;
  let kept = 0;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith('issue:')).limit(20);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const { key, value: st } of page.results) {
      const issueKey = key.slice('issue:'.length);
      if (st.mode !== 'live') continue;
      let changed = false;
      for (const [field, f] of Object.entries(st.fields || {})) {
        if (f.status !== 'applied' || f.appliedBy !== 'auto' || f.outcome) continue;
        if (Date.now() - new Date(f.appliedAt).getTime() < WEEK) continue;
        await append(st.project, { kind: 'outcome', callId: st.callId, issueKey, field, result: 'kept' });
        st.fields[field] = { ...f, outcome: 'kept' };
        changed = true;
        kept += 1;
      }
      if (changed) await setIssueState(issueKey, st);
    }
    cursor = page.nextCursor;
  } while (cursor);
  console.log(`sweep: ${kept} changes kept for 7 days`);
}
