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

/** Word tokens for similarity: dotted and camel names split into parts, stop words and numbers dropped. */
export function tokens(text) {
  return String(text || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
}

/** JQL text terms from the summary: up to `max` distinct tokens, longest first. */
export function searchTerms(summary, max = 8) {
  return [...new Set(tokens(summary))].sort((a, b) => b.length - a.length).slice(0, max);
}

/**
 * Rank candidates by text similarity to `issue`: shared terms weighted by rarity across the
 * candidate pool (IDF), summary matches counting double, normalised by candidate length.
 * Returns [{ ...candidate, similarity }] best first. Pure and deterministic (ties: newer first, then key).
 */
export function rankBySimilarity(issue, candidates) {
  const qs = new Set(tokens(issue.summary));
  const qd = new Set(tokens(String(issue.description || '').slice(0, 600)));
  const docs = candidates.map((c) => ({ c, s: new Set(tokens(c.summary)), d: new Set(tokens(String(c.description || '').slice(0, 600))) }));
  const df = new Map();
  for (const { s, d } of docs) for (const t of new Set([...s, ...d])) df.set(t, (df.get(t) || 0) + 1);
  const N = docs.length || 1;
  const idf = (t) => Math.log(1 + N / (df.get(t) || 1));
  const scored = docs.map(({ c, s, d }) => {
    let score = 0;
    for (const t of new Set([...qs, ...qd])) {
      const inS = s.has(t), inD = d.has(t);
      if (!inS && !inD) continue;
      const w = (qs.has(t) ? 2 : 1) * (inS ? 2 : 1);
      score += idf(t) * w;
    }
    return { ...c, similarity: Math.round((score / Math.sqrt(4 + s.size + d.size / 4)) * 1000) / 1000 };
  });
  return scored
    .filter((x) => x.similarity > 0)
    .sort((a, b) => b.similarity - a.similarity || String(b.created).localeCompare(String(a.created)) || String(a.key).localeCompare(String(b.key)));
}

/** Priority base rates of earlier issues: [{ priority, n, share }] most common first. */
export function baseRates(priorities) {
  const counts = new Map();
  let total = 0;
  for (const p of priorities) if (p) { counts.set(p, (counts.get(p) || 0) + 1); total += 1; }
  return [...counts].map(([priority, n]) => ({ priority, n, share: Math.round((n / total) * 100) / 100 })).sort((a, b) => b.n - a.n);
}
