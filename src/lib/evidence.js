// Evidence and the no-AI text-match baseline. Pure functions; Jira calls live in jira.js.
const STOP = new Set(`a an and are as at be but by can do does for from has have how if in into is it its not of on or
that the their then there these this to was were when where which while with without after before should would could
issue issues error errors fails failed failing when use using used new add adds added support make makes kafka apache`.split(/\s+/));

/** Distinctive lower-case terms of a summary, most informative first (longer, rarer-looking words). */
export function keyTerms(text, max = 6) {
  const seen = new Set();
  const terms = [];
  for (const raw of String(text || '').toLowerCase().split(/[^a-z0-9_.]+/)) {
    const w = raw.replace(/^[._]+|[._]+$/g, '');
    if (w.length < 4 || STOP.has(w) || /^\d+$/.test(w) || seen.has(w)) continue;
    seen.add(w);
    terms.push(w);
  }
  return terms.sort((a, b) => b.length - a.length).slice(0, max);
}

/** JQL for earlier issues in the same project that share text with this one. Quotes and specials stripped. */
export function evidenceJql(projectKey, issue, terms = keyTerms(issue.summary)) {
  const safe = terms.map((t) => t.replace(/[^a-z0-9_]/g, ' ').trim()).filter(Boolean);
  const text = safe.length ? safe.join(' ') : 'issue';
  return `project = "${projectKey}" AND key != "${issue.key}" AND created < "${issue.created.slice(0, 10)}" AND text ~ "${text}" ORDER BY created DESC`;
}

/** Shape the top 5 hits as E1-E5. */
export function toEvidence(hits) {
  return hits.slice(0, 5).map((h, i) => ({
    id: `E${i + 1}`, key: h.key, summary: h.summary, priority: h.priority || null,
    status: h.status || null, resolution: h.resolution || null, created: h.created || null,
  }));
}

export function sharedTerms(a, b) {
  const tb = new Set(keyTerms(b, 50));
  return keyTerms(a, 50).filter((t) => tb.has(t)).length;
}

/** Baseline B (no AI): top hit sharing >= minShared key terms is the duplicate; copy its priority. */
export function textMatchBaseline(issue, evidence, { minShared = 3, fallback = 'Medium' } = {}) {
  const top = evidence[0];
  if (!top) return { priority: fallback, duplicateOf: null };
  const shared = sharedTerms(issue.summary, top.summary);
  return {
    priority: top.priority || fallback,
    duplicateOf: shared >= minShared ? top.key : null,
  };
}

/** Baseline A: the project's most common priority among visible earlier issues; never a duplicate. */
export function modePriority(priorities, fallback = 'Medium') {
  const counts = new Map();
  for (const p of priorities) if (p) counts.set(p, (counts.get(p) || 0) + 1);
  let best = fallback;
  let n = 0;
  for (const [p, c] of counts) if (c > n) { best = p; n = c; }
  return best;
}
