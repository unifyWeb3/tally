import React, { useEffect, useState } from 'react';
import { Box, Stack, Inline, Heading, Text, Lozenge, Button, SectionMessage, DynamicTable, Spinner, Code, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';

const step = xcss({ paddingBlock: 'space.100' });

const STAGE = {
  tested: () => ({ title: 'Tested on closed issues, answers hidden', text: 'Nothing in Jira changed.' }),
  acted: (s) => ({ title: `Acted alone: linked ${s.alone.length} duplicates`, text: `${s.alone.map((x) => `${x.issueKey} to ${x.target}`).join(', ')}. We wrote these open issues to resemble older ones.` }),
  undone: (s) => ({ title: `A person undid ${s.issueKey}`, text: 'We staged this undo to show the rule at work. The link itself was right.' }),
};

export function RecordedRun({ onClose, Permissions, History }) {
  const [run, setRun] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { invoke('getRecordedRun').then(setRun).catch((e) => setError(e.message || String(e))); }, []);
  if (error) return <SectionMessage appearance="error" title="Could not open the recorded run"><Text>{error}</Text></SectionMessage>;
  if (!run) return <Spinner />;
  const min = run.config.minScored;
  const head = { cells: ['Issue', 'Tally said', 'Really decided', 'Why', 'Sealed'].map((c) => ({ key: c, content: c })) };
  const say = (x) => `${x.priority}${x.duplicateOf ? `, duplicate of ${x.duplicateOf}` : ''}`;
  const rows = run.calls.map((c) => ({ key: `${c.seq}`, cells: [
    { key: 'i', content: c.issueKey }, { key: 's', content: say(c) }, { key: 't', content: c.truth ? say(c.truth) : 'Open issue' },
    { key: 'w', content: c.reason }, { key: 'h', content: `#${c.seq} ${c.hash}` },
  ] }));
  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Heading size="large">A recorded run</Heading>
        <Button onClick={onClose}>Back to this space</Button>
      </Inline>
      <SectionMessage appearance="information" title={`Recorded on ${run.recordedOn}. This is not your space.`}>
        <Text>{`Tally triaged a demo team of closed Apache Kafka issues in our ${run.space} space. These are the ${run.chain.length} sealed records from that run. The scores below are worked out from them again now, by the same code that decides in your space.`}</Text>
      </SectionMessage>
      {run.stages.map((s, i) => {
        const t = STAGE[s.key](s);
        return (
          <Box key={`${s.key}-${s.n}`} xcss={step}>
            <Stack space="space.100">
              <Heading size="small">{`${i + 1}. ${t.title}`}</Heading>
              <Text>{t.text}</Text>
              <Permissions track={s} minScored={min} scope="yet" />
            </Stack>
          </Box>
        );
      })}
      <History items={run.history} />
      <DynamicTable caption="Every sealed call" head={head} rows={rows} rowsPerPage={10} />
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={run.chain.ok ? 'success' : 'removed'}>{run.chain.ok ? 'Record intact' : 'Record broken'}</Lozenge>
        <Text size="small">{`${run.chain.length} entries, last hash `}</Text><Code>{run.lastHash}</Code>
      </Inline>
    </Stack>
  );
}
