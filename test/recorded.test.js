import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({ load: (url, ctx, next) => (url.endsWith('.json') ? { format: 'json', source: readFileSync(new URL(url)), shortCircuit: true } : next(url, ctx)) });
const { recordedRun } = await import('../src/lib/recordedRun.js');

test('the recorded run is an intact chain: earned, acted alone, one undo survived, second undo lost it', () => {
  const run = recordedRun();
  assert.equal(run.chain.ok, true);
  assert.equal(run.chain.length, 97);
  assert.deepEqual(run.stages.map((s) => s.key), ['tested', 'acted', 'undone', 'undone']);
  assert.deepEqual(run.stages.map((s) => s.autonomy.duplicates.mode), ['auto', 'auto', 'auto', 'suggest']);
  assert.ok(run.stages.every((s) => s.autonomy.priority.mode === 'suggest'));
  assert.deepEqual(run.stages[1].alone.map((a) => a.issueKey).sort(), ['TEAM-141', 'TEAM-142', 'TEAM-143']);
  assert.ok(run.stages[1].alone.every((a) => /^TEAM-\d+$/.test(a.target)));
  assert.equal(run.calls.length, 45);
  assert.equal(run.calls.filter((c) => c.truth).length, 40);
});

test('the recorded run carries no account ids or emails', () => {
  const raw = readFileSync(new URL('../src/data/recorded-run.json', import.meta.url), 'utf8');
  assert.doesNotMatch(raw, /accountId|\d{6}:[0-9a-f-]{36}|[\w.]+@[\w-]+\.\w+/);
});
