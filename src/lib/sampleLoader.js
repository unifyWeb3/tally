// "Load real sample": bulk-create the real Apache Kafka history and test issues in this project.
// Runs from the project page in steps (one Jira bulk call of up to 50 issues per step) to stay
// inside the 25 s UI invocation limit. Never writes the maintainers' answers into Jira.
import bundle from '../data/sample-issues.json';
import * as jira from './jira.js';
import { getSample, setSample, rememberProject, lockKv } from './store.js';
import { claimChunk } from './loadLock.js';
import { modePriority } from './evidence.js';
import { SAMPLE_LABEL, HISTORY_LABEL } from './batch.js';

const CHUNK = 50;

export function plan() {
  const history = bundle.history.map((h) => ({ ...h, kind: 'history' }));
  const test = bundle.test.map((t) => ({ ...t, kind: 'test' }));
  return [...history, ...test];
}

export const SAMPLE_INFO = {
  project: bundle.project,
  source: bundle.source,
  fetchedAt: bundle.fetchedAt,
  history: bundle.history.length,
  test: bundle.test.length,
};

function describe(item) {
  const lines = [
    item.description || '(no description in the original report)',
    `Original type: ${item.type}${item.components.length ? ` · Components: ${item.components.join(', ')}` : ''} · Reported ${item.created} in the public Apache ${bundle.project} Jira.`,
  ];
  if (item.kind === 'history') lines.push(`Maintainers' outcome: ${item.status}${item.resolution ? ` (${item.resolution})` : ''}.`);
  return jira.textToAdf(lines.join('\n\n'));
}

function pickType(project) {
  const types = (project.issueTypes || []).filter((t) => !t.subtask);
  return types.find((t) => t.name === 'Bug') || types.find((t) => t.name === 'Task') || types[0];
}

/** One loading step. Returns progress. Safe to call repeatedly; resumes where it stopped. */
export async function loadStep(projectKey) {
  const project = await jira.getProject(projectKey);
  const items = plan();
  let s = await getSample(projectKey);
  if (s?.done) return progress(s, items.length);
  if (!s) {
    s = {
      project: projectKey, next: 0, total: items.length, created: {}, testOrder: bundle.test.map((t) => t.sampleId),
      modePriority: modePriority(bundle.history.map((h) => h.priority)), done: false, startedAt: new Date().toISOString(), warnings: [],
    };
    await rememberProject(projectKey);
  }
  // Claim this chunk before creating anything: a parallel loader gets busy, not duplicates.
  const claim = await claimChunk(lockKv, projectKey, s.next);
  if (!claim.ok) {
    if (!(await getSample(projectKey))) await setSample(projectKey, s);
    return { ...progress(s, items.length), busy: true, note: claim.reason };
  }
  const type = pickType(project);
  const slice = items.slice(s.next, s.next + CHUNK);
  const updates = slice.map((item) => ({
    fields: {
      project: { key: projectKey },
      issuetype: { id: type.id },
      summary: item.summary.slice(0, 250),
      description: describe(item),
      labels: [item.kind === 'history' ? HISTORY_LABEL : SAMPLE_LABEL],
      ...(item.kind === 'history' && item.priority ? { priority: { name: item.priority } } : {}),
    },
    properties: [{ key: 'tally.sample', value: { sampleId: item.sampleId, created: item.created, status: item.status || null, resolution: item.resolution || null, kind: item.kind } }],
  }));
  let res;
  try {
    res = await jira.bulkCreate(updates);
  } catch (e) {
    // Some projects have no priority field on the create screen: retry without it and say so.
    if (!/priority/i.test(e.message)) throw e;
    res = await jira.bulkCreate(updates.map((u) => ({ ...u, fields: Object.fromEntries(Object.entries(u.fields).filter(([k]) => k !== 'priority')) })));
    s.warnings.push('This project has no priority field on create; history issues were created without their real priority.');
  }
  const failed = new Set((res.errors || []).map((er) => er.failedElementNumber));
  let j = 0;
  slice.forEach((item, i) => {
    if (failed.has(i)) return;
    const created = res.issues?.[j++];
    if (created) s.created[item.sampleId] = created.key;
  });
  if (failed.size) s.warnings.push(`${failed.size} issues failed in step at ${s.next}: ${JSON.stringify(res.errors[0]?.elementErrors || {}).slice(0, 200)}`);
  s.next += slice.length;
  s.done = s.next >= items.length;
  if (s.done) s.finishedAt = new Date().toISOString();
  await setSample(projectKey, s);
  return progress(s, items.length);
}

function progress(s, total) {
  return { next: s.next, total, created: Object.keys(s.created).length, done: s.done, warnings: s.warnings || [] };
}
