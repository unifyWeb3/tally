// "Has this been reported already?" for a bug that is not in Jira yet. Pure functions; no AI and nothing stored.
import { rankBySimilarity, tokens } from './evidence.js';

export const MAX_CANDIDATES = 5;

/** The existing issues closest to a draft, best first, with the words they share. */
export function rankDraft(draft, pool, max = MAX_CANDIDATES) {
  const words = new Set(tokens(`${draft.summary} ${draft.description || ''}`));
  return rankBySimilarity(draft, pool).slice(0, max).map((c, i) => ({
    rank: i + 1, key: c.key, summary: c.summary, status: c.status || null, resolution: c.resolution || null,
    priority: c.priority || null, created: String(c.created || '').slice(0, 10) || null,
    sharedWords: [...new Set(tokens(`${c.summary} ${c.description || ''}`))].filter((w) => words.has(w)).slice(0, 8),
  }));
}

/**
 * How often this search put the real original in front of the agent, worked out from the sealed blind tests:
 * of the closed issues the team really resolved as duplicates, how many had their original in the five shown.
 */
export function searchHitRate(records) {
  const truth = new Map(records.filter((r) => r.kind === 'reveal').map((r) => [r.callId, r.truth]));
  const out = { realDuplicates: 0, originalInTopFive: 0, originalRankedFirst: 0 };
  for (const c of records) {
    if (c.kind !== 'call' || c.mode !== 'replay') continue;
    const original = truth.get(c.callId)?.duplicateOf;
    if (!original) continue;
    out.realDuplicates += 1;
    const at = Object.entries(c.evidenceKeys || {}).find(([, key]) => key === original)?.[0];
    if (at) out.originalInTopFive += 1;
    if (at === 'E1') out.originalRankedFirst += 1;
  }
  return out;
}
