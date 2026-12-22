// The MCP tools answer clients outside Atlassian, so they must be useful there and unable to change anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
