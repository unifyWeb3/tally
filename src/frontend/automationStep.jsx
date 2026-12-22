import React from 'react';
import ForgeReconciler, { Label, Stack, Text, Textfield, useProductContext } from '@forge/react';
import { view } from '@forge/bridge';
import { stepInputs } from '../lib/stepInputs.js';

// The boxes hold their own text. Jira re-checks the rule after every save, and a form tied to the saved inputs
// would jump back to the old value while the admin is still typing. For the same reason they aren't disabled during
// the check: that takes the cursor away after one letter.
function StepForm({ saved }) {
  const start = React.useRef(stepInputs(saved)).current;
  const [values, setValues] = React.useState(start.values);
  // A new step opens with empty inputs. Save the two smart values for it, so it works without typing anything.
  // Never save on opening otherwise: that would overwrite what an admin typed.
  React.useEffect(() => { if (start.wasEmpty) view.submit(start.values); }, []);
  const change = (name) => (e) => { const next = { ...values, [name]: e.target.value }; setValues(next); view.submit(next); };
  const field = (name, label) => (
    <Stack space="space.050">
      <Label labelFor={name}>{label}</Label>
      <Textfield id={name} name={name} value={values[name]} isRequired onChange={change(name)} />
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
  return context ? <StepForm saved={context.extension?.data?.inputs} /> : <Text>Loading…</Text>;
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
