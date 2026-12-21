// One loader per chunk. Before creating the chunk that starts at `offset`, a step writes
// `sampleclaim:<project>:<offset>` with FAIL_IF_EXISTS. A second, parallel loader (a double press,
// two tabs) fails that write and backs off instead of creating the same issues again.
// A claim older than STALE_MS whose chunk never completed (the step crashed) may be taken over.
export const STALE_MS = 120000;

const claimKey = (project, offset) => `sampleclaim:${project}:${offset}`;

/**
 * @param kv { get(key), setIfAbsent(key, value) -> boolean, del(key) }
 * @returns { ok: true } or { ok: false, reason }
 */
export async function claimChunk(kv, project, offset, now = Date.now()) {
  const key = claimKey(project, offset);
  if (await kv.setIfAbsent(key, { at: now })) return { ok: true };
  const held = await kv.get(key);
  if (held && now - held.at < STALE_MS) return { ok: false, reason: 'another load is creating these issues' };
  await kv.del(key);
  if (await kv.setIfAbsent(key, { at: now, takeover: true })) return { ok: true, takeover: true };
  return { ok: false, reason: 'another load took over this chunk' };
}
