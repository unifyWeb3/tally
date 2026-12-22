// Forge KVS storage. The chain is append-only: each record is written once under its own
// key with keyPolicy FAIL_IF_EXISTS, so no code path can overwrite or delete a sealed record.
import { kvs, WhereConditions } from '@forge/kvs';
import { seal } from './chain.js';

const pad = (n) => String(n).padStart(8, '0');
const recKey = (project, seq) => `chain:${project}:${pad(seq)}`;
const headKey = (project) => `head:${project}`;

async function findHead(project) {
  let head = (await kvs.get(headKey(project))) || null;
  // The head pointer may lag a record written just before a crash: walk forward to the true end.
  for (;;) {
    const next = await kvs.get(recKey(project, head ? head.seq + 1 : 1));
    if (!next) return head;
    head = { seq: next.seq, hash: next.hash };
  }
}

/** Append one record. Retries if another invocation took the same seq first. */
export async function append(project, body, now = new Date()) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const head = await findHead(project);
    const record = seal(head, body, now);
    try {
      await kvs.set(recKey(project, record.seq), record, { keyPolicy: 'FAIL_IF_EXISTS' });
    } catch (e) {
      if (attempt < 7) continue; // seq taken: re-read the head and seal again
      throw e;
    }
    await kvs.set(headKey(project), { seq: record.seq, hash: record.hash });
    return record;
  }
  throw new Error('could not append to the record');
}

/** All records for a project, in seq order. */
export async function readChain(project) {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(`chain:${project}:`)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const r of page.results) out.push(r.value);
    cursor = page.nextCursor;
  } while (cursor);
  out.sort((a, b) => a.seq - b.seq);
  // Queries can lag behind writes; reads by key do not. Pick up any record sealed a moment ago.
  for (;;) {
    const next = await kvs.get(recKey(project, out.length ? out.at(-1).seq + 1 : 1));
    if (!next) return out;
    out.push(next);
  }
}

// ----- sample map and settings (mutable app state, not part of the record) -----
export const getSample = async (project) => (await kvs.get(`sample:${project}`)) || null;
export const setSample = (project, value) => kvs.set(`sample:${project}`, value);
export const getDemo = async (project) => (await kvs.get(`demo:${project}`)) || null;
export const setDemo = (project, value) => kvs.set(`demo:${project}`, value);
export const getSettings = async (project) => (await kvs.get(`settings:${project}`)) || { force: { priority: false, duplicates: false } };
export const setSettings = (project, value) => kvs.set(`settings:${project}`, value);
export const getEvidenceSnapshot = (project, issueKey) => kvs.get(`ev:${project}:${issueKey}`);
export const setEvidenceSnapshot = (project, issueKey, value) => kvs.set(`ev:${project}:${issueKey}`, value);
export const getIssueState = async (issueKey) => (await kvs.get(`issue:${issueKey}`)) || null;
export const setIssueState = (issueKey, value) => kvs.set(`issue:${issueKey}`, value);
/** Set once an issue has been used in a blind test, so it is never tested twice. */
export const getTested = (project, issueKey) => kvs.get(`tested:${project}:${issueKey}`);
export const setTested = (project, issueKey, value) => kvs.set(`tested:${project}:${issueKey}`, value);
export const listProjects = async () => (await kvs.get('projects')) || [];
export async function rememberProject(project) {
  const all = await listProjects();
  if (!all.includes(project)) await kvs.set('projects', [...all, project]);
}

/** Key-value adapter for loadLock.claimChunk. */
export const lockKv = {
  get: (key) => kvs.get(key),
  async setIfAbsent(key, value) {
    try { await kvs.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' }); return true; } catch { return false; }
  },
  del: (key) => kvs.delete(key),
};
