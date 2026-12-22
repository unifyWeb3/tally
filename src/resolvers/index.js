// UI Kit resolvers for the project page and the issue panel.
import ResolverModule from '@forge/resolver';
import * as jira from '../lib/jira.js';
import { readChain, getSample, getDemo, getSettings, setSettings, getIssueState, setIssueState, append } from '../lib/store.js';
import { buildRecord, losses } from '../lib/record.js';
import { loadStep, SAMPLE_INFO } from '../lib/sampleLoader.js';
import { loadDemoStep, DEMO_INFO } from '../lib/demoLoader.js';
import { recordedRun } from '../lib/recordedRun.js';
import { applyField, undoField } from '../lib/apply.js';

// @forge/resolver is CommonJS (exports.default = Resolver). With "type": "module", both Node and the
// Forge bundler hand a default import the whole module.exports, so unwrap .default when present.
const Resolver = ResolverModule.default ?? ResolverModule;
const resolver = new Resolver();

async function perms(req, projectKey) {
  const project = await jira.getProject(projectKey);
  return { project, ...(await jira.permissions(project.key)) };
}

const projectKeyOf = (req) => req.context?.extension?.project?.key;
const issueKeyOf = (req) => req.context?.extension?.issue?.key;

resolver.define('getProjectState', async (req) => {
  const projectKey = projectKeyOf(req);
  const p = await perms(req, projectKey);
  if (!p.browse) return { error: 'You cannot browse this project.' };
  const [records, settings, sample, demo] = await Promise.all([readChain(projectKey), getSettings(projectKey), getSample(projectKey), getDemo(projectKey)]);
  const rec = buildRecord(records, { force: settings.force });
  const testTotal = sample?.testOrder?.length || 0;
  return {
    projectKey, isAdmin: p.admin, settings,
    sample: sample ? { done: sample.done, next: sample.next, total: sample.total, created: Object.keys(sample.created).length, testTotal, warnings: sample.warnings || [] } : null,
    sampleInfo: SAMPLE_INFO,
    demo: demo ? { next: demo.next, done: demo.done, total: DEMO_INFO.closed + DEMO_INFO.open, warnings: demo.warnings || [] } : null,
    demoInfo: DEMO_INFO,
    record: { chain: rec.chain, scores: rec.scores, autonomy: rec.autonomy, own: { scores: rec.own.scores, autonomy: rec.own.autonomy, replayed: rec.own.replayed, scored: rec.own.scored, history: rec.own.history, losses: losses(rec.own.scores) }, history: rec.history, live: rec.live, recent: rec.recent, counts: rec.counts, config: rec.config, versions: rec.versions, currentVersion: rec.currentVersion, losses: losses(rec.scores) },
  };
});

// Read-only and the same everywhere: a real run from our demo space, for sites without Rovo.
resolver.define('getRecordedRun', () => recordedRun());

resolver.define('loadSampleStep', async (req) => {
  const projectKey = projectKeyOf(req);
  const p = await perms(req, projectKey);
  if (!p.admin) return { error: 'Only a project admin can load the sample.' };
  try {
    return await loadStep(projectKey);
  } catch (e) {
    return { error: e.message };
  }
});

resolver.define('loadDemoStep', async (req) => {
  const projectKey = projectKeyOf(req);
  const p = await perms(req, projectKey);
  if (!p.admin) return { error: 'Only a space admin can load the demo team.' };
  try {
    return await loadDemoStep(projectKey);
  } catch (e) {
    return { error: e.message };
  }
});

resolver.define('setForce', async (req) => {
  const projectKey = projectKeyOf(req);
  const p = await perms(req, projectKey);
  if (!p.admin) return { error: 'Only a project admin can change autonomy.' };
  const { field, value } = req.payload;
  if (!['priority', 'duplicates'].includes(field)) return { error: 'unknown field' };
  const s = await getSettings(projectKey);
  s.force = { ...s.force, [field]: !!value };
  await setSettings(projectKey, s);
  await append(projectKey, { kind: 'setting', field, forceAsksFirst: !!value, by: 'person' });
  return s;
});

resolver.define('getIssueCall', async (req) => {
  const issueKey = issueKeyOf(req);
  const st = await getIssueState(issueKey);
  if (!st) return { call: null };
  const p = await perms(req, st.project);
  if (!p.browse) return { error: 'You cannot browse this project.' };
  const records = await readChain(st.project);
  const mine = records.filter((r) => r.callId === st.callId);
  const reveal = mine.find((r) => r.kind === 'reveal');
  const sealed = mine.find((r) => r.kind === 'call');
  return { call: st, canEdit: p.edit, sealed: sealed && { seq: sealed.seq, hash: sealed.hash, sealedAt: sealed.sealedAt }, reveal: reveal && { truth: reveal.truth, source: reveal.source, sourceKey: reveal.sourceKey, duplicateOfSourceKey: reveal.duplicateOfSourceKey } };
});

async function guardEdit(req) {
  const issueKey = issueKeyOf(req);
  const st = await getIssueState(issueKey);
  if (!st) throw new Error('No Tally call on this issue.');
  const p = await perms(req, st.project);
  if (!p.edit) throw new Error('You cannot edit issues in this project.');
  return { issueKey, st };
}

resolver.define('accept', async (req) => {
  try {
    const { issueKey, st } = await guardEdit(req);
    const field = req.payload.field;
    if (st.fields[field]?.status !== 'suggested') return { error: 'Nothing to accept.' };
    // Apply first: an accept counts only once Jira has really changed.
    await applyField(st.project, issueKey, field, 'person');
    await append(st.project, { kind: 'accept', callId: st.callId, issueKey, field, by: 'person' });
    if (st.mode === 'live') await append(st.project, { kind: 'outcome', callId: st.callId, issueKey, field, result: 'accepted' });
    return { ok: true };
  } catch (e) { return { error: e.message }; }
});

resolver.define('reject', async (req) => {
  try {
    const { issueKey, st } = await guardEdit(req);
    const field = req.payload.field;
    const f = st.fields[field];
    if (!f || f.status !== 'suggested') return { error: 'Nothing to reject.' };
    await append(st.project, { kind: 'reject', callId: st.callId, issueKey, field, by: 'person' });
    if (st.mode === 'live') {
      const issue = await jira.getIssue(issueKey);
      await append(st.project, { kind: 'outcome', callId: st.callId, issueKey, field, result: 'rejected', finalPriority: issue.priority });
    }
    st.fields[field] = { ...f, status: 'rejected' };
    await setIssueState(issueKey, st);
    return { ok: true };
  } catch (e) { return { error: e.message }; }
});

resolver.define('undo', async (req) => {
  try {
    const { issueKey, st } = await guardEdit(req);
    await undoField(st.project, issueKey, req.payload.field, 'person');
    return { ok: true };
  } catch (e) { return { error: e.message }; }
});

export const handler = resolver.getDefinitions();
