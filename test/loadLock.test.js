import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimChunk, STALE_MS } from '../src/lib/loadLock.js';

function fakeKv() {
  const m = new Map();
  return {
    m,
    get: async (k) => m.get(k),
    setIfAbsent: async (k, v) => (m.has(k) ? false : (m.set(k, v), true)),
    del: async (k) => { m.delete(k); },
  };
}

test('second loader on the same chunk is refused', async () => {
  const kv = fakeKv();
  const [a, b] = await Promise.all([claimChunk(kv, 'TL2', 0, 1000), claimChunk(kv, 'TL2', 0, 1001)]);
  assert.equal([a, b].filter((x) => x.ok).length, 1);
});

test('next chunk is claimable; other projects are independent', async () => {
  const kv = fakeKv();
  assert.ok((await claimChunk(kv, 'TL2', 0, 1000)).ok);
  assert.ok((await claimChunk(kv, 'TL2', 50, 1001)).ok);
  assert.ok((await claimChunk(kv, 'OTHER', 0, 1002)).ok);
});

test('a stale claim from a crashed step can be taken over', async () => {
  const kv = fakeKv();
  await claimChunk(kv, 'TL2', 100, 1000);
  assert.equal((await claimChunk(kv, 'TL2', 100, 1000 + STALE_MS - 1)).ok, false);
  const t = await claimChunk(kv, 'TL2', 100, 1000 + STALE_MS + 1);
  assert.ok(t.ok && t.takeover);
});
