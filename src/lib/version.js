// The agent version stamped on every sealed call. Bump it whenever the prompt or the evidence
// given to the agent changes, and add a note: sealed calls can't be deleted, so each version's
// record stays visible under its own label. Calls sealed before versioning existed count as v1.
export const AGENT_VERSION = 2;

export const VERSION_NOTES = Object.freeze({
  1: 'First live batch (Dec 21). Bug: get-batch returned no similar earlier issues for 9 of 10 issues, so the agent could not name any duplicate. Kept as sealed; not counted toward autonomy.',
  2: 'Evidence fixed: earlier issues ranked by text similarity inside the app when Jira search returns fewer than 5. Priority base rates and confidence rules added to the prompt.',
});

export const versionOf = (call) => Number(call?.agentVersion) || 1;
