// Pure: read a person's edit in Jira as the outcome of a live call. Only edits to the field Tally called
// count; anything else on the issue is ignored.
const WEEK = 7 * 24 * 3600 * 1000;

/** @returns {{ result, status, finalPriority? } | null} */
export function outcomeFromChange(field, f, items, now = Date.now()) {
  const named = (name) => items.filter((i) => String(i.field || i.fieldId || '').toLowerCase() === name);
  const mentions = (id, text) => id === f.value || String(text || '').split(/\s+/).includes(f.value);
  if (f.status === 'suggested') {
    if (field === 'priority') {
      const p = named('priority').at(-1);
      if (!p) return null;
      return p.toString === f.value ? { result: 'accepted', status: 'applied' } : { result: 'rejected', status: 'rejected', finalPriority: p.toString || null };
    }
    return named('link').some((l) => mentions(l.to, l.toString)) ? { result: 'accepted', status: 'applied' } : null;
  }
  if (f.status !== 'applied' || f.outcome === 'reverted') return null;
  if (f.appliedAt && now - new Date(f.appliedAt).getTime() > WEEK) return null;
  if (field === 'priority') {
    const p = named('priority').at(-1);
    return p && p.toString !== f.value ? { result: 'reverted', status: 'undone', finalPriority: p.toString || null } : null;
  }
  if (named('link').some((l) => mentions(l.from, l.fromString))) return { result: 'reverted', status: 'undone' };
  // A person closing an issue Tally linked on its own, as a Duplicate, confirms the call.
  if (!f.outcome && named('resolution').some((r) => r.toString === 'Duplicate')) return { result: 'accepted', status: 'applied' };
  return null;
}
