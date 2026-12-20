// Finding issues to triage and gathering their evidence. Never touches the answer key.
import * as jira from './jira.js';
import { keyTerms, toEvidence, sharedTerms, textMatchBaseline, modePriority } from './evidence.js';
import { getSample, getIssueState, setEvidenceSnapshot } from './store.js';

export const SAMPLE_LABEL = 'tally-sample';
export const HISTORY_LABEL = 'tally-history';

const q = (s) => `"${String(s).replace(/["\\]/g, ' ')}"`;

/** Earlier issues sharing text with `issue`, ranked by shared key terms, as E1-E5. */
export async function evidenceFor(projectKey, issue, sampleMode) {
  const terms = keyTerms(`${issue.summary} ${issue.description.slice(0, 300)}`, 6);
  if (!terms.length) return [];
  const text = terms.map((t) => `text ~ ${q(t)}`).join(' OR ');
  const scope = sampleMode
    ? `labels = ${HISTORY_LABEL}`
    : `key != ${q(issue.key)} AND created < ${q(issue.jiraCreated.slice(0, 10))} AND (labels is EMPTY OR labels not in (${SAMPLE_LABEL}))`;
  const hits = await jira.search(`project = ${q(projectKey)} AND ${scope} AND (${text}) ORDER BY created DESC`, { max: 40 });
  const older = hits.filter((h) => h.key !== issue.key && new Date(h.created) < new Date(issue.created));
  older.sort((a, b) => sharedTerms(`${issue.summary} ${issue.description.slice(0, 300)}`, `${b.summary}`) - sharedTerms(`${issue.summary} ${issue.description.slice(0, 300)}`, `${a.summary}`));
  return toEvidence(older);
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
  let fallback = sample?.modePriority;
  if (mode === 'live' || !fallback) {
    const recent = await jira.search(`project = ${q(projectKey)} AND (labels is EMPTY OR labels not in (${SAMPLE_LABEL})) ORDER BY created DESC`, { max: 100, fields: ['priority'] });
    fallback = modePriority(recent.map((r) => r.priority));
  }
  const out = [];
  for (const issue of issues) {
    const evidence = await evidenceFor(projectKey, issue, mode === 'sample');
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
  return { mode, issues: out };
}
