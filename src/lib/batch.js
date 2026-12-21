// Finding issues to triage and gathering their evidence. Never touches the answer key.
import * as jira from './jira.js';
import { searchTerms, rankBySimilarity, toEvidence, textMatchBaseline, modePriority, baseRates } from './evidence.js';
import { getSample, getIssueState, setEvidenceSnapshot } from './store.js';

export const SAMPLE_LABEL = 'tally-sample';
export const HISTORY_LABEL = 'tally-history';

const q = (s) => `"${String(s).replace(/["\\]/g, ' ')}"`;

/**
 * Is `h` earlier than `issue`? Full timestamps when both have them. Sample issues carry only the
 * original report date, so on the same day the Jira creation order breaks the tie (history issues
 * are created before test issues, so a same-day duplicate target counts as earlier).
 */
export function isEarlier(h, issue) {
  if (h.key === issue.key) return false;
  const a = String(h.created || ''), b = String(issue.created || '');
  const dateOnly = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x);
  if (dateOnly(a) || dateOnly(b)) {
    if (a.slice(0, 10) !== b.slice(0, 10)) return a.slice(0, 10) < b.slice(0, 10);
    return new Date(h.jiraCreated) < new Date(issue.jiraCreated);
  }
  return new Date(a) < new Date(b);
}

/**
 * Earlier issues similar to `issue`, as E1-E5. Every earlier issue in scope is listed (once per
 * batch) and merged with Jira text-search hits; the merged pool is ranked by in-app similarity.
 * Evidence is empty only when no earlier issue shares a word.
 */
export async function evidenceFor(projectKey, issue, sampleMode, cache = {}) {
  const scope = sampleMode
    ? `labels = ${HISTORY_LABEL}`
    : `(labels is EMPTY OR labels not in (${SAMPLE_LABEL}))`;
  const isOlder = (h) => isEarlier(h, issue);
  const terms = searchTerms(issue.summary);
  let jqlHits = [];
  let jqlError = null;
  if (terms.length) {
    try {
      jqlHits = await jira.search(`project = ${q(projectKey)} AND ${scope} AND (${terms.map((t) => `text ~ ${q(t)}`).join(' OR ')}) ORDER BY created DESC`, { max: 100 });
    } catch (e) { jqlError = e.message.slice(0, 120); }
  }
  // The scope listing is the same for every issue in the batch: fetch it once, filter per issue.
  if (!cache.scopeAll) cache.scopeAll = await jira.search(`project = ${q(projectKey)} AND ${scope} ORDER BY created DESC`, { max: 300 });
  const pool = new Map();
  for (const h of jqlHits) if (isOlder(h)) pool.set(h.key, h);
  const fromJql = pool.size;
  for (const h of cache.scopeAll) if (isOlder(h) && !pool.has(h.key)) pool.set(h.key, h);
  const ranked = rankBySimilarity(issue, [...pool.values()]);
  const evidence = toEvidence(ranked);
  console.log(`evidence ${issue.key}: terms=${JSON.stringify(terms)} jqlHits=${jqlHits.length} jqlOlder=${fromJql} listedAdded=${pool.size - fromJql} ranked=${ranked.length} returned=${evidence.length}${jqlError ? ` jqlError=${jqlError}` : ''}`);
  return evidence;
}

/** Up to `size` untriaged issues: sample issues first (in order), else recent open issues without a call. */
export async function nextIssues(projectKey, size) {
  const sample = await getSample(projectKey);
  const picked = [];
  let mode = 'live';
  if (sample?.done) {
    for (const sid of sample.testOrder) {
      const key = sample.created[sid];
      if (!key) continue;
      if (await getIssueState(key)) continue;
      picked.push(key);
      if (picked.length >= size) break;
    }
    if (picked.length) mode = 'sample';
  }
  if (!picked.length) {
    const open = await jira.search(`project = ${q(projectKey)} AND statusCategory != Done AND (labels is EMPTY OR labels not in (${SAMPLE_LABEL}, ${HISTORY_LABEL})) ORDER BY created DESC`, { max: 40, fields: ['summary'] });
    for (const i of open) {
      if (await getIssueState(i.key)) continue;
      picked.push(i.key);
      if (picked.length >= size) break;
    }
  }
  if (!picked.length) return { mode, issues: [], sample };
  const issues = await jira.search(`key in (${picked.map(q).join(',')}) ORDER BY key ASC`, { max: picked.length });
  return { mode, issues, sample };
}

/** Build the batch and snapshot each issue's evidence and baseline calls, so submit-calls scores against exactly what was shown. */
export async function buildBatch(projectKey, size) {
  const { mode, issues, sample } = await nextIssues(projectKey, size);
  // Base rates come from the earlier issues the agent may also see as evidence (never the answer key).
  const earlier = await jira.search(mode === 'sample'
    ? `project = ${q(projectKey)} AND labels = ${HISTORY_LABEL} ORDER BY created DESC`
    : `project = ${q(projectKey)} AND (labels is EMPTY OR labels not in (${SAMPLE_LABEL})) ORDER BY created DESC`, { max: mode === 'sample' ? 300 : 100, fields: ['priority'] });
  const rates = baseRates(earlier.map((r) => r.priority));
  let fallback = sample?.modePriority;
  if (mode === 'live' || !fallback) fallback = modePriority(earlier.map((r) => r.priority));
  const out = [];
  const cache = {};
  for (const issue of issues) {
    const evidence = await evidenceFor(projectKey, issue, mode === 'sample', cache);
    const baselines = { mode: { priority: fallback, duplicateOf: null }, text: textMatchBaseline(issue, evidence, { fallback }) };
    await setEvidenceSnapshot(projectKey, issue.key, { mode, evidence, baselines, at: new Date().toISOString() });
    out.push({
      issueKey: issue.key,
      summary: issue.summary,
      description: issue.description,
      type: issue.type,
      components: issue.components,
      created: issue.created.slice(0, 10),
      evidence,
    });
  }
  return { mode, issues: out, baseRates: { from: `${earlier.length} earlier issues in this project`, rates } };
}
