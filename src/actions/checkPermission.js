// Rovo MCP tool check-permission (GET): may Tally act alone on this field right now? Read-only.
import { authorizedProject, plainError } from '../lib/context.js';
import { readChain, getSettings } from '../lib/store.js';
import { buildRecord, permissionReport } from '../lib/record.js';

export async function checkPermission(payload, context) {
  try {
    const { projectKey } = await authorizedProject(payload, context, 'browse');
    const [records, settings] = await Promise.all([readChain(projectKey), getSettings(projectKey)]);
    return permissionReport(buildRecord(records, { force: settings.force }), projectKey, payload?.field);
  } catch (e) {
    return { error: plainError(e) };
  }
}
