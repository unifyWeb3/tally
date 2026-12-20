// Rovo action get-record (GET): the track record in plain text, losses included.
import { authorizedProject } from '../lib/context.js';
import { readChain, getSettings } from '../lib/store.js';
import { buildRecord, recordText } from '../lib/record.js';

export async function getRecord(payload, context) {
  try {
    const { projectKey } = await authorizedProject(payload, context, 'browse');
    const [records, settings] = await Promise.all([readChain(projectKey), getSettings(projectKey)]);
    return recordText(buildRecord(records, { force: settings.force }), projectKey);
  } catch (e) {
    return `Could not read the record: ${e.message}`;
  }
}
