// Guards: pure checks that run before Tally touches Jira. The agent decides; these only refuse unsafe moves.
export const LEVELS = ['Lowest', 'Low', 'Medium', 'High', 'Highest'];
export const URGENT = new Set(['Highest', 'High']);
export const RELATE_BELOW = 0.5;

export const rank = (p) => LEVELS.indexOf(p);

/** Validate the shape of one call from the agent. Returns { ok, errors, call } with a normalised call. */
export function validateCall(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['call is not an object'] };
  const issueKey = typeof raw.issueKey === 'string' ? raw.issueKey.trim().toUpperCase() : '';
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(issueKey)) errors.push('issueKey is not a Jira issue key');
  const priority = typeof raw.priority === 'string' ? LEVELS.find((l) => l.toLowerCase() === raw.priority.trim().toLowerCase()) : undefined;
  if (!priority) errors.push(`priority must be one of ${LEVELS.join(', ')}`);
  let duplicateOf = raw.duplicateOf ?? null;
  if (duplicateOf === '' || duplicateOf === 'null' || duplicateOf === 'none') duplicateOf = null;
  if (duplicateOf !== null) {
    duplicateOf = String(duplicateOf).trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(duplicateOf)) errors.push('duplicateOf must be an issue key or null');
    if (duplicateOf === issueKey) errors.push('an issue cannot duplicate itself');
  }
  const confidence = Number(raw.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) errors.push('confidence must be a number from 0 to 1');
  const evidenceIds = Array.isArray(raw.evidenceIds) ? raw.evidenceIds.map(String).filter((e) => /^E[1-9]\d*$/.test(e)) : [];
  const reason = typeof raw.reason === 'string' ? raw.reason.trim().slice(0, 280) : '';
  if (!reason) errors.push('reason is required (max 280 characters)');
  return { ok: errors.length === 0, errors, call: { issueKey, priority, duplicateOf, confidence, evidenceIds, reason } };
}

/** Issue must be open and in the project the action was asked about. */
export function checkIssue(issue, projectKey) {
  if (!issue) return { ok: false, reason: 'issue not found' };
  if (issue.projectKey !== projectKey) return { ok: false, reason: `issue is not in project ${projectKey}` };
  if (issue.statusCategory === 'done') return { ok: false, reason: 'issue is already closed' };
  return { ok: true };
}

/**
 * Did a person set the current priority? `changes` is the issue's priority changelog, oldest first.
 * Jira logs no change for a priority chosen at creation, so with no changes a live issue's priority
 * counts as a person's (it may be the default; Tally cannot tell, so it stays on the safe side).
 * Sample issues are created by Tally's own loader.
 */
export function prioritySetByPerson({ changes = [], mode }) {
  const last = changes.at(-1);
  return last ? last.byType !== 'app' : mode !== 'sample';
}

/** Priority change: never lower a priority a human set, never touch a level Tally cannot rank. */
export function checkPriority({ current, proposed, setByHuman }) {
  if (!current || current === proposed) return { ok: true, change: current !== proposed };
  if (rank(current) < 0 || rank(proposed) < 0) {
    return { ok: false, reason: `Tally cannot rank ${rank(current) < 0 ? current : proposed}, so it leaves the priority alone` };
  }
  if (setByHuman && rank(proposed) < rank(current)) {
    return { ok: false, reason: `${current} may have been set by a person, so Tally won't lower it` };
  }
  return { ok: true, change: true };
}

/**
 * Is h earlier than issue? Sample issues carry the original Apache date with no time: on the same
 * day, Jira's creation order (jiraCreated) decides, which follows the maintainers' issue order.
 * Used by evidence gathering and by the duplicate guard, so both apply one rule.
 */
export function isEarlier(h, issue) {
  if (h.key === issue.key) return false;
  const a = String(h.created || ''), b = String(issue.created || '');
  const dateOnly = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x);
  if (dateOnly(a) || dateOnly(b)) {
    if (a.slice(0, 10) !== b.slice(0, 10)) return a.slice(0, 10) < b.slice(0, 10);
    return new Date(h.jiraCreated) < new Date(issue.jiraCreated);
  }
  // Issues created in bulk can share a moment: then the issue number, which follows creation order, decides.
  const gap = new Date(b) - new Date(a);
  if (Math.abs(gap) < 120000 && h.key.split('-')[0] === issue.key.split('-')[0]) return Number(h.key.split('-').pop()) < Number(issue.key.split('-').pop());
  return gap > 0;
}

/** Duplicate target: one of the issues Tally showed as evidence, exists, same project, older, does not point back. */
export function checkDuplicate({ issue, target, evidenceKeys }) {
  if (evidenceKeys && target && !evidenceKeys.includes(target.key)) return { ok: false, reason: 'duplicate target was not in the evidence Tally gave the agent' };
  if (!target) return { ok: false, reason: 'duplicate target not found' };
  if (target.projectKey !== issue.projectKey) return { ok: false, reason: 'duplicate target is in another project' };
  if (!isEarlier(target, issue)) return { ok: false, reason: 'duplicate target is not older than this issue' };
  if (target.duplicateOf && target.duplicateOf === issue.key) return { ok: false, reason: 'duplicate target already points back at this issue' };
  return { ok: true };
}

/** What to do with a valid duplicate call: resolve as Duplicate, or only link "relates to" when unsure. */
export function duplicateAction(confidence) {
  return confidence < RELATE_BELOW ? 'relate' : 'resolve';
}

/** Undo plan: every change stores previous values; undo restores exactly those. */
export function undoPlan(applied) {
  const steps = [];
  if (applied.priority) steps.push({ field: 'priority', to: applied.priority.from });
  if (applied.duplicate) {
    steps.push({ field: 'link', remove: applied.duplicate.linkId || null, target: applied.duplicate.target });
    if (applied.duplicate.action === 'resolve') steps.push({ field: 'status', to: applied.duplicate.fromStatus, resolution: applied.duplicate.fromResolution ?? null });
  }
  return steps;
}
