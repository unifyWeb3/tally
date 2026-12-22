import React from 'react';
import ForgeReconciler, { Form, Label, Stack, Text, Textfield, useForm, useProductContext } from '@forge/react';
import { events, view } from '@forge/bridge';
import { stepInputs } from '../lib/stepInputs.js';

function StepForm({ saved, isValidating }) {
  const { values, wasEmpty } = stepInputs(saved);
  const { handleSubmit, register, getValues } = useForm({ defaultValues: values, disabled: isValidating });
  // A new step opens with empty inputs. Save the two smart values for it, so it works without typing anything.
  // Never save on opening otherwise: that would overwrite what an admin typed.
  React.useEffect(() => { if (wasEmpty) view.submit(values); }, []);
  const field = (name) => {
    const { onChange, ...rest } = register(name, { required: true, disabled: isValidating });
    return <Textfield {...rest} onChange={(e) => { onChange(e); view.submit({ ...getValues(), [name]: e.target.value }); }} />;
  };
  return (
    <Form onSubmit={handleSubmit((data) => view.submit(data))}>
      <Stack space="space.150">
        <Text>Put this after a "Use agent" step that runs Tally triage. Tally seals the agent's call, then acts alone only where its record allows. Otherwise it leaves a suggestion on the issue.</Text>
        <Stack space="space.050"><Label labelFor="issueKey">Issue key</Label>{field('issueKey')}</Stack>
        <Stack space="space.050"><Label labelFor="agentResponse">The agent's answer</Label>{field('agentResponse')}</Stack>
      </Stack>
    </Form>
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
