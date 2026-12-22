// Loads src/index.js the way the Forge runtime does (ESM, CommonJS packages, JSON imports) and checks
// every handler named in manifest.yml is an exported function. Catches module-init crashes such as
// "Resolver is not a constructor" before deploy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

// The Forge bundler imports JSON without an import attribute; teach Node to do the same.
registerHooks({
  load(url, context, next) {
    if (url.endsWith('.json')) return { format: 'json', source: readFileSync(new URL(url)), shortCircuit: true };
    return next(url, context);
  },
});

const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
const handlers = [...manifest.matchAll(/handler:\s*index\.(\w+)/g)].map((m) => m[1]);

test('manifest lists the ten handlers', () => {
  assert.deepEqual(handlers.sort(), ['checkPermission', 'explainCall', 'findSimilar', 'getBatch', 'getRecord', 'issueUpdated', 'resolver', 'sealAgentCall', 'submitCalls', 'sweep']);
});

test('src/index.js loads and exports every manifest handler as a function', async () => {
  const mod = await import('../src/index.js');
  for (const h of handlers) assert.equal(typeof mod[h], 'function', `index.${h} is ${typeof mod[h]}`);
});
