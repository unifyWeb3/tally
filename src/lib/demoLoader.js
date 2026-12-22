// "Load a demo team": closed Apache Kafka issues, with their real priorities and duplicate links, created already
// closed so a new site has past issues to test on. Then five open issues we wrote for the demo, labelled
// `tally-staged`. Runs in steps to stay inside the UI invocation limit; safe to call again after a failure.
import bundle from '../data/demo-backlog.json';
import staged from '../data/demo-open.json';
import * as jira from './jira.js';
import { getDemo, setDemo, rememberProject, lockKv } from './store.js';
import { claimChunk } from './loadLock.js';

const CHUNK = 25;
export const DEMO_INFO = { closed: bundle.issues.length, tested: bundle.tested, duplicates: bundle.duplicates, open: staged.length };
const TOTAL = bundle.issues.length + staged.length;

const progress = (s) => ({ next: s.next, total: TOTAL, done: !!s.done, warnings: s.warnings });

function fieldsOf(projectKey, typeId, x, label) {
  return {
    project: { key: projectKey }, issuetype: { id: typeId }, summary: x.summary, labels: [label],
    description: jira.textToAdf(x.description || '(no description in the original report)'),
    ...(x.priority ? { priority: { name: x.priority } } : {}),
  };
}

export async function loadDemoStep(projectKey) {
  let s = await getDemo(projectKey);
  if (s?.done) return progress(s);
  if (!s) { s = { next: 0, created: {}, warnings: [], done: false }; await rememberProject(projectKey); }
  const claim = await claimChunk(lockKv, `${projectKey}:demo`, s.next);
  if (!claim.ok) return { ...progress(s), busy: true };

  const project = await jira.getProject(projectKey);
  const types = (project.issueTypes || []).filter((t) => !t.subtask);
  const type = types.find((t) => t.name === 'Task') || types.find((t) => t.name === 'Bug') || types[0];
  const create = async (items, label, transition) => {
    const res = await jira.bulkCreate(items.map((x) => ({
      fields: fieldsOf(projectKey, type.id, x, label),
      ...(transition ? { transition: { id: transition } } : {}),
      ...(x.sourceKey ? { properties: [{ key: 'tally.demo', value: { sourceKey: x.sourceKey } }] } : {}),
    })));
    const failed = new Set((res.errors || []).map((e) => e.failedElementNumber));
    if (failed.size) s.warnings.push(`${failed.size} issues could not be created: ${JSON.stringify(res.errors[0]?.elementErrors || {}).slice(0, 200)}`);
    const ok = items.filter((_, i) => !failed.has(i));
    (res.issues || []).forEach((c, i) => { if (ok[i]?.id) s.created[ok[i].id] = c.key; });
    return res.issues || [];
  };

  if (s.next < bundle.issues.length) {
    let slice = bundle.issues.slice(s.next, s.next + CHUNK);
    if (!s.doneTransition) {
      // The first issue shows which transition closes an issue in this space's workflow.
      const [first] = await create(slice.slice(0, 1), 'demo-kafka');
      if (!first) throw new Error(s.warnings.at(-1) || 'the first issue could not be created');
      s.doneTransition = await jira.close(first.key);
      if (!s.doneTransition) throw new Error('this space\'s workflow has no way to close an issue');
      slice = slice.slice(1);
      s.next += 1;
    }
    await create(slice, 'demo-kafka', s.doneTransition);
    s.next += slice.length;
  } else {
    const links = bundle.issues.filter((x) => x.duplicateOf && s.created[x.id] && s.created[x.duplicateOf]);
    for (let i = 0; i < links.length; i += 5) {
      await Promise.all(links.slice(i, i + 5).map((x) => jira.createLink('Duplicate', s.created[x.id], s.created[x.duplicateOf])));
    }
    await create(staged, 'tally-staged');
    s.next = TOTAL;
    s.done = true;
  }
  await setDemo(projectKey, s);
  return progress(s);
}
