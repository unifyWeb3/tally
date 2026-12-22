// Blind test on issues the team already closed. Pure helpers: hide the answer, then read it.
// The agent sees made-up keys and the original text. It never sees the real key, priority, status,
// resolution, links, labels, components or dates. Tally never changes a tested issue.

/** Remove what would give the answer away: links to other issues, URLs and "duplicate of ..." remarks. */
export function redact(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/gi, '[link removed]')
    .replace(/[^.\n]*\b(?:duplicates?|dupe|dup) of\b[^.\n]*/gi, ' [removed]')
    .replace(/[^.\n]*\b(?:closed?|closing|resolved?|resolving|marked) (?:this )?as (?:a )?(?:duplicate|dupe)\b[^.\n]*/gi, ' [removed]')
    .replace(/[^.\n]*\b(?:in favou?r of|superseded by)\b[^.\n]*/gi, ' [removed]')
    .replace(/\b[A-Z][A-Z0-9_]+-\d+\b/g, '[issue]')
    .trim();
}

/** Text as first written: the first change to a field holds the original in `fromString`. */
export function originalText(issue, changes = []) {
  const first = (field) => changes.find((c) => String(c.field).toLowerCase() === field)?.fromString;
  return { summary: first('summary') || issue.summary, description: first('description') ?? issue.description };
}

/** Made-up, unique keys that look like issue keys, so nothing about the real key reaches the agent. */
export function makeAliases(prefix, keys, random = Math.random) {
  const used = new Set();
  const out = {};
  for (const key of keys) {
    if (out[key]) continue;
    let n;
    do { n = 10000 + Math.floor(random() * 90000); } while (used.has(n));
    used.add(n);
    out[key] = `${prefix}-${n}`;
  }
  return out;
}

const num = (key) => Number(String(key).split('-').pop());

/**
 * What the team decided: priority, and the older issue it linked as a Duplicate. With several such links,
 * the agent is right if it named any of them. Resolved as Duplicate with no link: nobody can tell which issue
 * was meant, so duplicates are not scored for it.
 */
export function teamDecision(issue, calledDuplicate = null) {
  const project = issue.key.split('-')[0];
  const older = issue.links.filter((l) => l.type === 'Duplicate' && l.key && l.key.split('-')[0] === project && num(l.key) < num(issue.key)).map((l) => l.key);
  return {
    truth: { priority: issue.priority, duplicateOf: older.includes(calledDuplicate) ? calledDuplicate : older[0] || null },
    duplicateUnknown: !older.length && issue.resolution === 'Duplicate',
  };
}
