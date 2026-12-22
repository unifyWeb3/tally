// The MCP tools answer clients outside Atlassian, so they must be useful there and unable to change anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { rankDraft, searchHitRate } from '../src/lib/similar.js';
import { callReport } from '../src/lib/callReport.js';
import { seal } from '../src/lib/chain.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const manifest = read('manifest.yml');
const list = (name) => manifest.match(new RegExp(`\\n      ${name}:\\n((?:        - .+\\n)+)`))[1].trim().split('\n').map((l) => l.replace(/^\s*- /, ''));
const run = JSON.parse(read('src/data/recorded-run.json')).records;

test('MCP: every tool is a GET action whose code calls nothing that writes to Jira or the record', () => {
  const files = { 'find-similar-issues': 'findSimilar', 'check-permission': 'checkPermission', 'explain-call': 'explainCall', 'get-record': 'getRecord' };
  assert.deepEqual(list('tools').sort(), Object.keys(files).sort());
  for (const [key, file] of Object.entries(files)) {
    const block = manifest.split(`    - key: ${key}\n`)[1].split('\n    - key:')[0];
    assert.match(block, /actionVerb: GET/, key);
    assert.match(block, new RegExp(`function: ${file}`), key);
    assert.doesNotMatch(read(`src/actions/${file}.js`), /\b(append|set[A-Z]\w+|applyField|undoField|createLink|link|bulkCreate|rememberProject|buildBatch|console\.\w+)\(/, key);
  }
});

test('MCP: the triage agent cannot use the lookup tools, so it cannot look up a blind-test answer', () => {
  assert.deepEqual(list('actions'), ['get-batch', 'submit-calls', 'get-record']);
});

test('find-similar-issues: puts the same failure first and says which words matched', () => {
  const pool = [
    { key: 'T-1', summary: 'Broker fails to start when /tmp is mounted noexec', description: 'UnsatisfiedLinkError from the snappy library', status: 'Done', created: '2026-01-02' },
    { key: 'T-2', summary: 'Typo in the upgrade notes', description: '', status: 'Done', created: '2026-01-03' },
    { key: 'T-3', summary: 'Consumer lag metric is wrong after a restart', description: '', status: 'To Do', created: '2026-01-04' },
  ];
  const out = rankDraft({ summary: 'Broker will not start, noexec on /tmp', description: 'snappy UnsatisfiedLinkError' }, pool);
  assert.equal(out[0].key, 'T-1');
  assert.equal(out[0].rank, 1);
  assert.ok(out[0].sharedWords.includes('noexec'));
  assert.ok(!out.some((c) => c.key === 'T-2'));
  assert.deepEqual(rankDraft({ summary: 'zzzz qqqq' }, pool), []);
});

test('find-similar-issues: its hit rate comes from the sealed blind tests', () => {
  assert.deepEqual(searchHitRate(run), { realDuplicates: 13, originalInTopFive: 11, originalRankedFirst: 9 });
  assert.deepEqual(searchHitRate([]), { realDuplicates: 0, originalInTopFive: 0, originalRankedFirst: 0 });
});

test('explain-call: tells what was said, done and undone, and notices a changed record', () => {
  const undone = run.find((r) => r.kind === 'undo');
  const state = { callId: undone.callId, fields: { duplicates: { status: 'undone', appliedBy: 'auto' } } };
  const rep = callReport(run, state, undone.issueKey);
  assert.equal(rep.issue, undone.issueKey);
  assert.ok(rep.said.duplicateOf);
  assert.equal(rep.now.duplicates.doneBy, 'Tally, on its own');
  assert.ok(rep.history.some((h) => h.what === 'undo'));
  assert.match(rep.record, /^intact, 97/);
  const changed = run.map((r, i) => (i === 5 ? { ...r, reason: 'edited' } : r));
  assert.match(callReport(changed, state, undone.issueKey).record, /^broken at entry 6/);
  assert.match(callReport([seal(null, { kind: 'call', callId: 'x' })], state, 'T-9').error, /missing/);
});

// The tools end to end, against a stand-in for Jira and Forge storage that records every request.
const calls = [];
let answer = () => ({ status: 404, body: {} });
const kv = new Map();
globalThis.__mcpTest = {
  request: (as) => async (path, opts = {}) => {
    calls.push({ as, path, method: opts.method || 'GET' });
    const { status = 200, body } = answer(path, as);
    return { ok: status < 400, status, text: async () => JSON.stringify(body) };
  },
  kv,
};
const stubs = {
  '@forge/api': `const t = globalThis.__mcpTest;
    export const route = (s, ...v) => s.reduce((a, x, i) => a + x + (i < v.length ? encodeURIComponent(v[i]) : ''), '');
    export default { asApp: () => ({ requestJira: t.request('app') }), asUser: () => ({ requestJira: t.request('user') }) };`,
  '@forge/kvs': `const { kv } = globalThis.__mcpTest;
    const refuse = async () => { throw new Error('an MCP tool tried to write'); };
    export const WhereConditions = { beginsWith: (p) => p };
    export const kvs = { get: async (k) => kv.get(k), set: refuse, delete: refuse, transact: refuse,
      query: () => { let p; const q = { where: (_, x) => { p = x; return q; }, limit: () => q, cursor: () => q,
        getMany: async () => ({ results: [...kv].filter(([k]) => k.startsWith(p)).map(([key, value]) => ({ key, value })) }) }; return q; } };`,
};
registerHooks({
  resolve: (spec, ctx, next) => (stubs[spec] ? { url: `data:text/javascript,${encodeURIComponent(stubs[spec])}`, shortCircuit: true } : next(spec, ctx)),
});
const can = (browse) => ({ body: { permissions: { BROWSE_PROJECTS: { havePermission: browse } } } });
const issue = (key, summary) => ({ key, fields: { summary, status: { name: 'Done' }, created: '2026-01-02T00:00:00.000Z', project: { key: 'TEAM' } } });
const jiraFor = (browse, issues) => (path) => {
  if (path.includes('/mypermissions')) return can(browse);
  if (path.includes('/project/')) return { body: { key: 'TEAM', id: '1' } };
  if (path.includes('/search/jql')) return { body: { issues } };
  if (path.includes('/issue/')) return { body: { fields: { project: { key: 'TEAM' } } } };
  return { status: 404, body: {} };
};
const who = { principal: { accountId: 'someone' } };

test('find-similar-issues end to end: searches as the person asking, writes nothing', async () => {
  const { findSimilar } = await import('../src/actions/findSimilar.js');
  calls.length = 0;
  answer = jiraFor(true, [issue('TEAM-1', 'App crashes when saving a large file'), issue('TEAM-2', 'Typo in the menu')]);
  const out = await findSimilar({ projectKey: 'team', summary: 'Crash saving a "large" file' }, who);
  assert.equal(out.candidates[0].key, 'TEAM-1');
  assert.equal(out.measured, null);
  const searches = calls.filter((c) => c.path.includes('/search/jql'));
  assert.equal(searches.length, 2);
  assert.ok(searches.every((c) => c.as === 'user'));
  assert.ok(calls.every((c) => c.method === 'GET'));
  assert.match((await findSimilar({ projectKey: 'TEAM' }, who)).error, /one-line summary/);
});

test('MCP: a person who cannot browse the project gets nothing', async () => {
  const { findSimilar } = await import('../src/actions/findSimilar.js');
  const { checkPermission } = await import('../src/actions/checkPermission.js');
  const { explainCall } = await import('../src/actions/explainCall.js');
  answer = jiraFor(false, [issue('TEAM-1', 'Secret crash')]);
  for (const out of [await findSimilar({ projectKey: 'TEAM', summary: 'crash' }, who), await checkPermission({ projectKey: 'TEAM', field: 'duplicates' }, who), await explainCall({ issueKey: 'TEAM-1' }, who)]) {
    assert.deepEqual(Object.keys(out), ['error']);
    assert.match(out.error, /can't browse/);
  }
});

test('MCP: a failed sign-in and an unknown issue say what to do', async () => {
  const { checkPermission } = await import('../src/actions/checkPermission.js');
  const { explainCall } = await import('../src/actions/explainCall.js');
  answer = (path) => (path.includes('/mypermissions') ? { status: 401, body: {} } : jiraFor(true, [])(path));
  assert.match((await checkPermission({ projectKey: 'TEAM', field: 'duplicates' }, who)).error, /Open the Tally tab once/);
  answer = () => ({ status: 404, body: { errorMessages: ['gone'] } });
  assert.match((await explainCall({ issueKey: 'TEAM-999' }, who)).error, /nothing with that key/);
  assert.match((await explainCall({ issueKey: 'nope' }, who)).error, /KAN-123/);
});

test('explain-call and check-permission end to end, on the recorded run', async () => {
  const { explainCall } = await import('../src/actions/explainCall.js');
  const { checkPermission } = await import('../src/actions/checkPermission.js');
  const { findSimilar } = await import('../src/actions/findSimilar.js');
  const { setIssueState } = await import('../src/lib/store.js');
  answer = jiraFor(true, []);
  for (const r of run) kv.set(`chain:TEAM:${String(r.seq).padStart(8, '0')}`, r);
  const { readChain } = await import('../src/lib/store.js');
  assert.equal((await readChain('TEAM')).length, 97);
  assert.equal((await checkPermission({ projectKey: 'TEAM', field: 'duplicates' }, who)).permission, 'must ask');
  assert.equal((await findSimilar({ projectKey: 'TEAM', summary: 'anything at all' }, who)).measured.originalInTopFive, 11);
  await assert.rejects(setIssueState('TEAM-141', {}), /tried to write/);
  const undone = run.find((r) => r.kind === 'undo');
  assert.equal((await explainCall({ issueKey: undone.issueKey }, who)).called, false);
});
