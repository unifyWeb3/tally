// Who is calling, and may they act on this project? Authorization never uses agent inputs.
import * as jira from './jira.js';

export function accountIdOf(payload, context) {
  return context?.principal?.accountId || context?.accountId || payload?.context?.accountId || null;
}

/** Resolve the project for an action: the issue/project the chat was opened on wins over the agent's input. */
export async function authorizedProject(payload, context, need = 'browse') {
  const fromContext = payload?.context?.jira?.projectKey;
  const projectKey = String(fromContext || payload?.projectKey || '').trim().toUpperCase();
  if (!projectKey) throw new Error('Open Rovo chat from a Jira project or issue, or tell me the project key.');
  const project = await jira.getProject(projectKey);
  const accountId = accountIdOf(payload, context);
  if (!accountId) throw new Error('Could not identify the user for a permission check.');
  const perms = await jira.permissions(accountId, project.id);
  if (!perms.browse) throw new Error(`You can't browse project ${projectKey}.`);
  if (need === 'edit' && !perms.edit) throw new Error(`You can't edit issues in ${projectKey}, so Tally won't act there for you.`);
  return { projectKey: project.key, project, accountId, perms };
}
