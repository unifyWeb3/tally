import React from 'react';
import ForgeReconciler, { Label, Stack, Text, Textfield, useProductContext } from '@forge/react';
import { events, view } from '@forge/bridge';
import { stepInputs } from '../lib/stepInputs.js';

// The boxes hold their own text. Jira re-checks the rule after every save, and a form tied to the saved inputs
// would jump back to the old value while the admin is still typing.
function StepForm({ saved, isValidating }) {
  const start = React.useRef(stepInputs(saved)).current;
  const [values, setValues] = React.useState(start.values);
  // A new step opens with empty inputs. Save the two smart values for it, so it works without typing anything.
  // Never save on opening otherwise: that would overwrite what an admin typed.
  React.useEffect(() => { if (start.wasEmpty) view.submit(start.values); }, []);
  const change = (name) => (e) => { const next = { ...values, [name]: e.target.value }; setValues(next); view.submit(next); };
  const field = (name, label) => (
    <Stack space="space.050">
      <Label labelFor={name}>{label}</Label>
      <Textfield id={name} name={name} value={values[name]} isRequired isDisabled={isValidating} onChange={change(name)} />
    </Stack>
  );
  return (
    <Stack space="space.150">
      <Text>Put this after a "Use agent" step that runs Tally triage. Tally seals the agent's call, then acts alone only where its record allows. Otherwise it leaves a suggestion on the issue.</Text>
      {field('issueKey', 'Issue key')}
      {field('agentResponse', "The agent's answer")}
    </Stack>
  );
}

const App = () => {
  const context = useProductContext();
  const [isValidating, setIsValidating] = React.useState(false);
  React.useEffect(() => {
    const sub = events.on('AUTOMATION_ACTION_VALIDATE_RULE_EVENT', (e) => setIsValidating(!!e?.isValidating));
    return () => { sub.then((s) => s.unsubscribe()); };
  }, []);
  return context ? <StepForm saved={context.extension?.data?.inputs} isValidating={isValidating} /> : <Text>Loading…</Text>;
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
