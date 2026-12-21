// Finding issues to triage and gathering their evidence. Never touches the answer key.
import * as jira from './jira.js';
import { searchTerms, rankBySimilarity, toEvidence, textMatchBaseline, modePriority, baseRates } from './evidence.js';
import { getSample, getIssueState, setEvidenceSnapshot } from './store.js';

export const SAMPLE_LABEL = 'tally-sample';
export const HISTORY_LABEL = 'tally-history';

const q = (s) => `"${String(s).replace(/["\\]/g, ' ')}"`;

const MIN_CANDIDATES = 5;

/**
 * Earlier issues similar to `issue`, as E1-E5. Step 1: Jira text search on summary terms.
 * Step 2, when that gives fewer than 5 earlier issues (index lag after bulk create, odd terms,
 * or few earlier issues): list the earlier issues in scope without a text filter. Both are ranked
 * by the same in-app similarity, so evidence is empty only when no earlier issue shares a word.
 * "Earlier" uses the original report date for sample issues, so no evidence comes from the future.
 */
export async function evidenceFor(projectKey, issue, sampleMode, cache = {}) {
  const scope = sampleMode
    ? `labels = ${HISTORY_LABEL}`
    : `key != ${q(issue.key)} AND created < ${q(issue.jiraCreated.slice(0, 10))} AND (labels is EMPTY OR labels not in (${SAMPLE_LABEL}))`;
  const isOlder = (h) => h.key !== issue.key && new Date(h.created) < new Date(issue.created);
  const terms = searchTerms(issue.summary);
  let jqlHits = [];
  let jqlError = null;
  if (terms.length) {
    try {
      jqlHits = await jira.search(`project = ${q(projectKey)} AND ${scope} AND (${terms.map((t) => `text ~ ${q(t)}`).join(' OR ')}) ORDER BY created DESC`, { max: 100 });
    } catch (e) { jqlError = e.message.slice(0, 120); }
  }
  let pool = jqlHits.filter(isOlder);
  const fromJql = pool.length;
  let fallback = 0;
  if (fromJql < MIN_CANDIDATES) {
    // In sample mode the scope is the same for every issue in the batch: fetch it once.
    const all = sampleMode && cache.history
      ? cache.history
      : await jira.search(`project = ${q(projectKey)} AND ${scope} ORDER BY created DESC`, { max: 300 });
    if (sampleMode) cache.history = all;
    const seen = new Set(pool.map((h) => h.key));
    const extra = all.filter((h) => isOlder(h) && !seen.has(h.key));
    fallback = extra.length;
    pool = pool.concat(extra);
  }
  const ranked = rankBySimilarity(issue, pool);
  const evidence = toEvidence(ranked);
  console.log(`evidence ${issue.key}: terms=${JSON.stringify(terms)} jqlHits=${jqlHits.length} jqlOlder=${fromJql} fallbackAdded=${fallback} ranked=${ranked.length} returned=${evidence.length}${jqlError ? ` jqlError=${jqlError}` : ''}`);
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
