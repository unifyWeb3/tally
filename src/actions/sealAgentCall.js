// Jira automation step "Tally: seal and act on the agent's call". A rule can run the Tally agent, but an agent
// started by a rule may only read. The rule passes the agent's answer to this step, which an admin adds on
// purpose. It goes through the same code as chat: validate, seal, check permission, then act or suggest.
import { submitCalls } from './submitCalls.js';
import { extractCalls } from '../lib/agentAnswer.js';

const fail = (message) => ({ errors: [{ message: `Tally: ${message}` }] });

export async function sealAgentCall(payload, context) {
  const calls = extractCalls(payload?.agentResponse);
  if (!calls.length) return fail('the agent\'s answer had no triage call in it, so nothing was sealed or changed.');
  const wanted = String(payload?.issueKey || '').trim().toUpperCase();
  const mine = calls.filter((c) => String(c.issueKey || '').toUpperCase() === wanted);
  if (!mine.length) return fail(`the agent's answer had no call for ${wanted || 'this issue'}.`);
  const projectKey = wanted.replace(/-\d+$/, '');
  const out = await submitCalls({ projectKey, callsJson: mine.slice(0, 1) }, context, { by: 'automation' });
  console.log(`automation ${wanted}: ${out.error || JSON.stringify(out.results?.[0]?.did || out.results?.[0]?.errors)}`);
  if (out.error) return fail(out.error);
  const r = out.results[0];
  if (r.status !== 'sealed') return fail(`${r.issueKey}: ${r.errors.join('; ')}`);
  return { result: `${r.issueKey}: ${Object.entries(r.did).map(([f, d]) => `${f} ${d}`).join('; ')}` };
}
