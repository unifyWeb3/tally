import React from 'react';
import ForgeReconciler, { Form, Label, Stack, Text, Textfield, useForm, useProductContext } from '@forge/react';
import { view } from '@forge/bridge';

const DEFAULTS = { issueKey: '{{issue.key}}', agentResponse: '{{agentResponse}}' };

function StepForm({ inputs }) {
  const { handleSubmit, register, getValues } = useForm({ defaultValues: { ...DEFAULTS, ...inputs } });
  const save = (more = {}) => view.submit({ ...getValues(), ...more });
  // Pass the defaults on at once, so the step can be saved without typing anything.
  React.useEffect(() => { save(); }, []);
  const field = (name) => {
    const { onChange, ...rest } = register(name, { required: true });
    return <Textfield {...rest} onChange={(e) => { onChange(e); save({ [name]: e.target.value }); }} />;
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
  return context ? <StepForm inputs={context.extension?.data?.inputs || {}} /> : <Text>Loading…</Text>;
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
