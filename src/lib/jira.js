// Jira REST v3 calls (asApp unless a call says asUser). Endpoints and scopes checked against the v3 OpenAPI spec, Dec 21 2026.
import api, { route } from '@forge/api';

async function call(method, path, body, client = api.asApp()) {
  const res = await client.requestJira(path, {
    method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  const json = text ? (() => { try { return JSON.parse(text); } catch { return { raw: text }; } })() : null;
  if (!res.ok) {
    const msg = json?.errorMessages?.join('; ') || JSON.stringify(json?.errors || json || {}).slice(0, 300);
    const err = new Error(`Jira ${method} failed (${res.status}): ${msg}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

export const getProject = (key) => call('GET', route`/rest/api/3/project/${key}`);

/**
 * Can the calling user browse, edit and administer the project? Runs asUser against
 * GET /mypermissions, so Jira answers for the person in Forge context and never for an agent input.
 * (POST /permissions/check with an accountId needs Administer Jira when called asApp: 403 live, Dec 21.)
 */
export async function permissions(projectKey) {
  const res = await api.asUser().requestJira(
    route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=${'BROWSE_PROJECTS,EDIT_ISSUES,ADMINISTER_PROJECTS,ADMINISTER'}`,
    { headers: { Accept: 'application/json' } },
  );
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`Jira permission check failed (${res.status}): ${text.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  const result = readMyPermissions(JSON.parse(text));
  console.log(`permissions ${projectKey}: ${JSON.stringify(result)}`);
  return result;
}

/**
 * Turn a /mypermissions body into flags. A space (project) admin or a Jira admin may load the
 * sample and change autonomy: a site admin who created a company-managed space can lack
 * ADMINISTER_PROJECTS when the scheme gives it only to a role they are not in.
 */
export function readMyPermissions(body) {
  const perms = body?.permissions || {};
  const has = (perm) => perms[perm]?.havePermission === true;
  const jiraAdmin = has('ADMINISTER');
  return {
    browse: has('BROWSE_PROJECTS'),
    edit: has('EDIT_ISSUES'),
    admin: has('ADMINISTER_PROJECTS') || jiraAdmin,
    projectAdmin: has('ADMINISTER_PROJECTS'),
    jiraAdmin,
  };
}

export const ISSUE_FIELDS = ['summary', 'description', 'issuetype', 'components', 'created', 'status', 'resolution', 'priority', 'labels', 'project', 'issuelinks'];

export async function search(jql, { fields = ISSUE_FIELDS, max = 50, properties = ['tally.sample'], asUser = false } = {}) {
  const out = [];
  let nextPageToken;
  const client = asUser ? api.asUser() : api.asApp();
  do {
    const n = Math.min(100, max - out.length);
    const f = fields.join(',');
    const p = properties.join(',');
    const page = await call('GET', nextPageToken
      ? route`/rest/api/3/search/jql?jql=${jql}&maxResults=${n}&fields=${f}&properties=${p}&nextPageToken=${nextPageToken}`
      : route`/rest/api/3/search/jql?jql=${jql}&maxResults=${n}&fields=${f}&properties=${p}`, undefined, client);
    out.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && out.length < max);
  return out.map(simplify);
}

export async function getIssue(key) {
  const i = await call('GET', route`/rest/api/3/issue/${key}?fields=${ISSUE_FIELDS.join(',')}&properties=tally.sample`);
  return simplify(i);
}

/** The project of an issue the calling person can see. Runs asUser, so Jira refuses if they can't. */
export async function visibleIssueProject(key) {
  const i = await call('GET', route`/rest/api/3/issue/${key}?fields=project`, undefined, api.asUser());
  return i.fields?.project?.key;
}

/** Flatten a Jira issue. Sample issues keep their original Apache date and outcome in the tally.sample property. */
export function simplify(i) {
  const f = i.fields || {};
  const sample = i.properties?.['tally.sample'] || null;
  return {
    key: i.key,
    id: i.id,
    projectKey: f.project?.key,
    projectId: f.project?.id,
    summary: f.summary || '',
    description: adfToText(f.description).slice(0, 1500),
    type: f.issuetype?.name || null,
    components: (f.components || []).map((c) => c.name),
    created: sample?.created || f.created,
    jiraCreated: f.created,
    status: sample?.status || f.status?.name || null,
    statusCategory: f.status?.statusCategory?.key || null,
    resolution: sample?.resolution || f.resolution?.name || null,
    priority: f.priority?.name || null,
    labels: f.labels || [],
    sampleId: sample?.sampleId || null,
    links: (f.issuelinks || []).map((l) => ({
      id: l.id, type: l.type?.name, direction: l.outwardIssue ? 'outward' : 'inward',
      key: (l.outwardIssue || l.inwardIssue)?.key,
    })),
  };
}

export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  const inner = (node.content || []).map(adfToText).join(node.type === 'doc' ? '\n' : '');
  return node.type === 'paragraph' ? `${inner}\n` : inner;
}

export function textToAdf(text) {
  const paras = String(text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).slice(0, 30);
  return {
    type: 'doc', version: 1,
    content: (paras.length ? paras : ['(no description)']).map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p.slice(0, 2000) }] })),
  };
}

export const bulkCreate = (issueUpdates) => call('POST', route`/rest/api/3/issue/bulk`, { issueUpdates });
export const setPriority = (key, name) => call('PUT', route`/rest/api/3/issue/${key}?notifyUsers=false`, { fields: { priority: { name } } });
export const setProperty = (key, prop, value) => call('PUT', route`/rest/api/3/issue/${key}/properties/${prop}`, value);
export const getChangelog = (key) => call('GET', route`/rest/api/3/issue/${key}/changelog?maxResults=100`);
export const deleteLink = (id) => call('DELETE', route`/rest/api/3/issueLink/${id}`);

// Jira's request example: inwardIssue HSP-1, outwardIssue MKY-1, type Duplicate. Direction checked live.
export const createLink = (typeName, fromKey, toKey) => call('POST', route`/rest/api/3/issueLink`, { type: { name: typeName }, inwardIssue: { key: fromKey }, outwardIssue: { key: toKey } });

/** Link `fromKey` (the newer issue) to `toKey` (the older one). Returns the new link id, read back from the issue. */
export async function link(typeName, fromKey, toKey) {
  await createLink(typeName, fromKey, toKey);
  const after = await getIssue(fromKey);
  return after.links.find((l) => l.type === typeName && l.key === toKey)?.id || null;
}

/**
 * Close an issue as a duplicate, only if the workflow offers a done transition that can set the resolution
 * to Duplicate. Returns the new status, or null when it can't: then the issue stays open and only linked.
 */
export async function resolveAsDuplicate(key) {
  const { transitions = [] } = await call('GET', route`/rest/api/3/issue/${key}/transitions?expand=transitions.fields`);
  const done = transitions.find((t) => t.to?.statusCategory?.key === 'done' && (t.fields?.resolution?.allowedValues || []).some((v) => v.name === 'Duplicate'));
  if (!done) return null;
  await call('POST', route`/rest/api/3/issue/${key}/transitions`, { transition: { id: done.id }, fields: { resolution: { name: 'Duplicate' } } });
  return done.to?.name || 'done';
}

/** Close an issue by the workflow's first done transition. Returns that transition's id, or null if there is none. */
export async function close(key) {
  const { transitions = [] } = await call('GET', route`/rest/api/3/issue/${key}/transitions`);
  const done = transitions.find((t) => t.to?.statusCategory?.key === 'done');
  if (!done) return null;
  await call('POST', route`/rest/api/3/issue/${key}/transitions`, { transition: { id: done.id } });
  return done.id;
}

/** Move an issue back to a to-do status (undo of a resolve). */
export async function reopen(key, statusName) {
  const { transitions = [] } = await call('GET', route`/rest/api/3/issue/${key}/transitions`);
  const back = transitions.find((t) => t.to?.name === statusName) || transitions.find((t) => t.to?.statusCategory?.key === 'new') || transitions.find((t) => t.to?.statusCategory?.key === 'indeterminate');
  if (!back) throw new Error('no transition back to an open status');
  await call('POST', route`/rest/api/3/issue/${key}/transitions`, { transition: { id: back.id } });
}

/** Every field change on an issue, oldest first: { field, from, to, fromString, byType, at }. No account IDs. */
export async function changes(key) {
  const log = await getChangelog(key);
  return (log.values || []).flatMap((h) => (h.items || []).map((i) => ({ field: i.field, fromString: i.fromString, toString: i.toString, byType: h.author?.accountType, at: h.created })));
}

/** The issue's priority changes, oldest first, with who made them ('atlassian' person or 'app'). */
export async function priorityHistory(key) {
  const log = await getChangelog(key);
  const changes = [];
  for (const h of log.values || []) {
    for (const item of h.items || []) {
      if (item.field === 'priority') changes.push({ byType: h.author?.accountType, from: item.fromString, to: item.toString, at: h.created });
    }
  }
  return changes;
}
