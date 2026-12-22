// What the automation step's form starts with. Jira opens a new step with empty strings, not missing values.
const DEFAULTS = { issueKey: '{{issue.key}}', agentResponse: '{{agentResponse}}' };

export function stepInputs(saved) {
  const values = {};
  let wasEmpty = false;
  for (const [k, d] of Object.entries(DEFAULTS)) {
    const v = String(saved?.[k] ?? '').trim();
    if (!v) wasEmpty = true;
    values[k] = v || d;
  }
  return { values, wasEmpty };
}
