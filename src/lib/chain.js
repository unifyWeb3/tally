// Sealed record: an append-only hash chain. Pure functions; storage lives in store.js.
// hash = sha256(prevHash + canonicalJSON(record without hash)).
// There is deliberately no update or delete here: outcomes, accepts, rejects and
// undos are new records that point at a callId.
import { createHash } from 'node:crypto';

export const GENESIS = '0'.repeat(64);

export function canonicalJSON(value) {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJSON).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJSON(value[k])}`).join(',')}}`;
}

export function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function hashRecord(record) {
  const { hash, ...body } = record; // eslint-disable-line no-unused-vars
  return sha256(body.prevHash + canonicalJSON(body));
}

/** Seal a new record on top of `head` ({ seq, hash } or null). Returns the full record. */
export function seal(head, body, now = new Date()) {
  if (body.seq !== undefined || body.hash !== undefined || body.prevHash !== undefined) {
    throw new Error('seal: body must not carry seq, prevHash or hash');
  }
  const record = {
    ...body,
    seq: head ? head.seq + 1 : 1,
    sealedAt: body.sealedAt || now.toISOString(),
    prevHash: head ? head.hash : GENESIS,
  };
  record.hash = hashRecord(record);
  return record;
}

/** Verify records in seq order. Reports the first broken link. */
export function verify(records) {
  let prev = GENESIS;
  let expectSeq = 1;
  for (const r of records) {
    if (r.seq !== expectSeq) return { ok: false, length: records.length, brokenAt: expectSeq, reason: `missing or out-of-order record (found seq ${r.seq})` };
    if (r.prevHash !== prev) return { ok: false, length: records.length, brokenAt: r.seq, reason: 'prevHash does not match the previous record' };
    if (hashRecord(r) !== r.hash) return { ok: false, length: records.length, brokenAt: r.seq, reason: 'record contents do not match its hash' };
    prev = r.hash;
    expectSeq += 1;
  }
  return { ok: true, length: records.length, head: prev };
}
