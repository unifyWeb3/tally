// Finding issues to triage and gathering their evidence. Never touches the answer key.
import * as jira from './jira.js';
import { searchTerms, rankBySimilarity, toEvidence, textMatchBaseline, modePriority, baseRates } from './evidence.js';
import { getSample, getIssueState, setEvidenceSnapshot, getTested } from './store.js';
import { redact, originalText, makeAliases } from './replay.js';
import { isEarlier } from './guards.js';

export { isEarlier };

export const SAMPLE_LABEL = 'tally-sample';
export const HISTORY_LABEL = 'tally-history';

const q = (s) => `"${String(s).replace(/["\\]/g, ' ')}"`;

/**
 * Earlier issues similar to `issue`, as E1-E5. Every earlier issue in scope is listed (once per
 * batch) and merged with Jira text-search hits; the merged pool is ranked by in-app similarity.
 * Evidence is empty only when no earlier issue shares a word.
 */
export async function evidenceFor(projectKey, issue, sampleMode, cache = {}) {
  const scope = sampleMode
    ? `labels = ${HISTORY_LABEL}`
    : `(labels is EMPTY OR labels not in (${SAMPLE_LABEL}, ${HISTORY_LABEL}))`;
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
    const open = await jira.search(`project = ${q(projectKey)} AND statusCategory != Done AND (labels is EMPTY OR labels not in (${SAMPLE_LABEL}, ${HISTORY_LABEL})) ORDER BY created DESC`, { max: 500, fields: ['summary'] });
    for (let i = 0; i < open.length && picked.length < size; i += 25) {
      const slice = open.slice(i, i + 25);
      const states = await Promise.all(slice.map((x) => getIssueState(x.key)));
      slice.forEach((x, j) => { if (!states[j] && picked.length < size) picked.push(x.key); });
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
    : `project = ${q(projectKey)} AND (labels is EMPTY OR labels not in (${SAMPLE_LABEL}, ${HISTORY_LABEL})) ORDER BY created DESC`, { max: mode === 'sample' ? 300 : 100, fields: ['priority'] });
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

/** The newest closed issues of the team's own that have not been tested and that Tally never triaged. */
export async function nextPastIssues(projectKey, size) {
  const own = `(labels is EMPTY OR labels not in (${SAMPLE_LABEL}, ${HISTORY_LABEL}))`;
  const closed = await jira.search(`project = ${q(projectKey)} AND statusCategory = Done AND ${own} ORDER BY created DESC`, { max: 500, fields: ['summary'] });
  const picked = [];
  for (let i = 0; i < closed.length && picked.length < size; i += 25) {
    const slice = closed.slice(i, i + 25);
    const used = await Promise.all(slice.map(async (x) => (await getTested(projectKey, x.key)) || (await getIssueState(x.key))));
    slice.forEach((x, j) => { if (!used[j] && picked.length < size) picked.push(x.key); });
  }
  if (!picked.length) return [];
  return jira.search(`key in (${picked.map(q).join(',')}) ORDER BY key ASC`, { max: picked.length });
}

/** A blind batch: what the agent sees carries no real key and no outcome. The real keys stay in Forge storage. */
export async function buildPastBatch(projectKey, size) {
  const issues = await nextPastIssues(projectKey, size);
  if (!issues.length) return { mode: 'replay', issues: [], baseRates: null };
  const tested = new Set(issues.map((i) => i.key));
  const own = `(labels is EMPTY OR labels not in (${SAMPLE_LABEL}, ${HISTORY_LABEL}))`;
  const others = (await jira.search(`project = ${q(projectKey)} AND ${own} ORDER BY created DESC`, { max: 300 })).filter((x) => !tested.has(x.key));
  const priorities = others.map((x) => x.priority);
  const fallback = modePriority(priorities);
  const texts = await Promise.all(issues.map(async (i) => originalText(i, await jira.changes(i.key))));
  const cache = {};
  const prepared = [];
  for (const [n, issue] of issues.entries()) {
    const text = { summary: redact(texts[n].summary), description: redact(texts[n].description).slice(0, 1500) };
    const evidence = await evidenceFor(projectKey, { ...issue, ...text }, false, cache);
    prepared.push({ issue, text, evidence });
  }
  const issueAlias = makeAliases('PAST', issues.map((i) => i.key));
  const refAlias = makeAliases('REF', prepared.flatMap((p) => p.evidence.map((e) => e.key)));
  const out = [];
  for (const { issue, text, evidence } of prepared) {
    const alias = issueAlias[issue.key];
    const baselines = { mode: { priority: fallback, duplicateOf: null }, text: textMatchBaseline({ ...issue, ...text }, evidence, { fallback }) };
    const aliases = Object.fromEntries(evidence.map((e) => [refAlias[e.key], e.key]));
    await setEvidenceSnapshot(projectKey, alias, { mode: 'replay', realKey: issue.key, aliases, evidence, baselines, at: new Date().toISOString() });
    out.push({
      issueKey: alias, ...text, type: issue.type,
      evidence: evidence.map((e) => ({ id: e.id, key: refAlias[e.key], summary: redact(e.summary), priority: e.priority })),
    });
  }
  return { mode: 'replay', issues: out, baseRates: { from: `${priorities.length} other issues in this project`, rates: baseRates(priorities) } };
}
