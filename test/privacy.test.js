// Tally stores no Atlassian account IDs (no personal data to report or erase). The account is
// used only for the permission check at the time of the request (src/lib/context.js) and Jira reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.(js|jsx)$/.test(f) ? [p] : [];
});

test('no stored record or state carries an account ID', () => {
  for (const f of files('src')) {
    const src = readFileSync(f, 'utf8');
    // Any `by:` written to the chain or issue state must be a role, never an identity.
    // jira.js only reads Jira's changelog in memory (priorityHistory) and stores nothing.
    if (!f.endsWith('jira.js')) for (const m of src.matchAll(/\bby:\s*([^,}\n]+)/g)) {
      assert.match(m[1].trim(), /^'(person|auto)'$|^by$/, `${f}: by: ${m[1].trim()}`);
    }
    for (const m of src.matchAll(/\b(applyField|undoField)\([^)]*\)/g)) {
      assert.doesNotMatch(m[0], /accountId|atlassianId/, `${f}: ${m[0]}`);
    }
    if (!/src\/lib\/(context|jira)\.js$/.test(f)) assert.doesNotMatch(src, /accountId|atlassianId/, `${f} mentions an account ID`);
  }
});
