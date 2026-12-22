// MCP tool find-similar-issues (GET): existing issues like a bug somebody is about to report. Reads only.
// The search runs as the calling person, so it can only return issues they may see. The draft is never stored or logged.
import * as jira from '../lib/jira.js';
import { authorizedProject, plainError } from '../lib/context.js';
import { readChain } from '../lib/store.js';
import { searchTerms } from '../lib/evidence.js';
import { rankDraft, searchHitRate } from '../lib/similar.js';
import { SAMPLE_LABEL, HISTORY_LABEL } from '../lib/batch.js';

const q = (s) => `"${String(s).replace(/["\\]/g, ' ')}"`;

export async function findSimilar(payload, context) {
  try {
    const summary = String(payload?.summary || '').trim().slice(0, 300);
    if (!summary) return { error: 'Give the bug a one-line summary, for example "App crashes when saving a large file".' };
    const draft = { summary, description: String(payload?.description || '').slice(0, 1500) };
    const { projectKey } = await authorizedProject(payload, context, 'browse');
    const scope = `project = ${q(projectKey)} AND (labels is EMPTY OR labels not in (${SAMPLE_LABEL}, ${HISTORY_LABEL}))`;
    const terms = searchTerms(summary);
    const [hits, newest, records] = await Promise.all([
      terms.length ? jira.search(`${scope} AND (${terms.map((t) => `text ~ ${q(t)}`).join(' OR ')}) ORDER BY created DESC`, { max: 100, asUser: true }) : [],
      jira.search(`${scope} ORDER BY created DESC`, { max: 200, asUser: true }),
      readChain(projectKey),
    ]);
    const pool = new Map([...hits, ...newest].map((i) => [i.key, i]));
    const candidates = rankDraft(draft, [...pool.values()]);
    const measured = searchHitRate(records);
    return {
      project: projectKey, searched: pool.size, candidates,
      measured: measured.realDuplicates ? { ...measured, from: 'blind tests on this project\'s closed issues' } : null,
      note: candidates.length
        ? 'These are candidates ranked by shared words, not a verdict. Open the closest ones and compare what actually fails before calling it a duplicate.'
        : 'No existing issue shares a distinctive word with this draft. That does not prove it is new: try other words for the same failure.',
    };
  } catch (e) {
    return { error: plainError(e) };
  }
}
