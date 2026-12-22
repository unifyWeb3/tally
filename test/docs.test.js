// What judges and users read must match the data: the published numbers are recomputed from the sealed records,
// and every link to a file in this repository must lead somewhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRecord } from '../src/lib/record.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
const readme = read('README.md');
const run = JSON.parse(read('src/data/recorded-run.json')).records;

/** The cells of one row of the results table, without bold marks. */
const row = (name) => {
  const line = readme.split('\n').find((l) => l.startsWith(`| ${name} |`));
  assert.ok(line, `README has no row "${name}"`);
  return line.split('|').slice(2, -1).map((c) => c.replace(/\*/g, '').trim());
};

test('README: the TEAM and text-match columns match the sealed records', () => {
  const lastReveal = run.reduce((n, r, i) => (r.kind === 'reveal' ? i + 1 : n), 0);
  const { agent, text } = buildRecord(run.slice(0, lastReveal)).own.scores;
  const [, TEAM, TEXT] = [0, 1, 2];
  const wrong = (s) => `${s.duplicates.called - s.duplicates.right} of ${s.duplicates.called}`;
  assert.equal(row('Duplicate flags that were wrong')[TEAM], wrong(agent));
  assert.equal(row('Duplicate flags that were wrong')[TEXT], wrong(text));
  assert.equal(row('Real duplicates found')[TEAM], `${agent.duplicates.found} of ${agent.duplicates.truth}`);
  assert.equal(row('Real duplicates found')[TEXT], `${text.duplicates.found} of ${text.duplicates.truth}`);
  assert.equal(row('Priority exactly right')[TEAM], `${agent.priority.exactN} of 40`);
  assert.equal(row('Priority exactly right')[TEXT], `${text.priority.exactN} of 40`);
  assert.equal(row('Urgent issues caught')[TEAM], `${agent.priority.urgentHit} of ${agent.priority.urgentTruth}`);
  assert.equal(row('Urgent calls that were right')[TEAM], `${agent.priority.urgentRight} of ${agent.priority.urgentCalled}`);
});

test('docs: every link to a file in this repository exists', () => {
  const files = ['README.md', 'NOTICE.md', ...readdirSync(join(root, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`)];
  let checked = 0;
  for (const f of files) {
    for (const m of read(f).matchAll(/(?:\]\(|src=")([^)"#\s]+)/g)) {
      if (/^[a-z]+:/i.test(m[1])) continue;
      const target = normalize(join(dirname(f), m[1]));
      assert.ok(existsSync(join(root, target)), `${f} links to ${m[1]}, which does not exist`);
      checked += 1;
    }
  }
  assert.ok(checked > 30, `only ${checked} links were checked`);
});
