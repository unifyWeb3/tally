import React, { useEffect, useState, useCallback } from 'react';
import ForgeReconciler, { Stack, Inline, Text, Strong, Lozenge, Button, SectionMessage, Spinner, Link, Code } from '@forge/react';
import { invoke } from '@forge/bridge';

const STATUS = {
  suggested: ['moved', 'Suggested, waiting for you'],
  applied: ['success', 'Applied'],
  rejected: ['removed', 'Rejected'],
  undone: ['default', 'Undone'],
  blocked: ['removed', 'Blocked by a guard'],
  unchanged: ['default', 'Already set'],
};

function FieldRow({ label, f, canEdit, onAct, busy }) {
  if (!f) return <Text>{`${label}: no change`}</Text>;
  const [appearance, text] = STATUS[f.status] || ['default', f.status];
  const shown = label === 'Duplicate' && f.action === 'relate' ? `relates to ${f.value} (confidence under 0.5)` : f.value;
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <Text><Strong>{`${label} → `}</Strong>{label === 'Duplicate' ? <Link href={`/browse/${f.value}`}>{shown}</Link> : shown}</Text>
        <Lozenge appearance={appearance}>{f.appliedBy === 'auto' && f.status === 'applied' ? (label === 'Duplicate' ? 'Linked by Tally on its own' : 'Set by Tally on its own') : text}</Lozenge>
      </Inline>
      {f.status === 'blocked' && <Text size="small">{`Not applied: ${f.reason}.`}</Text>}
      {f.status === 'applied' && label === 'Duplicate' && f.did === 'linked-duplicate' && <Text size="small">Linked only. If you agree, close it in Jira as Duplicate.</Text>}
      {f.status === 'applied' && f.previous && <Text size="small">{`Was: ${f.previous.priority || f.previous.status || 'nothing'}.`}</Text>}
      {canEdit && f.status === 'suggested' && (
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={busy} onClick={() => onAct('accept')}>{`Accept ${label.toLowerCase()}`}</Button>
          <Button isDisabled={busy} onClick={() => onAct('reject')}>Reject</Button>
        </Inline>
      )}
      {canEdit && f.status === 'applied' && <Button isDisabled={busy} onClick={() => onAct('undo')}>{`Undo ${label.toLowerCase()}`}</Button>}
    </Stack>
  );
}

const App = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const d = await invoke('getIssueCall');
      if (d.error) setError(d.error); else setData(d);
    } catch (e) { setError(e.message || String(e)); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const act = (field) => async (kind) => {
    setBusy(true);
    setError(null);
    const r = await invoke(kind, { field });
    if (r.error) setError(r.error);
    await refresh();
    setBusy(false);
  };

  if (!data && !error) return <Spinner label="Loading Tally call" />;
  if (error && !data) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!data.call) return <Text>No Tally call yet. Ask "Tally triage" in Rovo chat to triage this project.</Text>;

  const { call, sealed, reveal, canEdit } = data;
  const cited = new Set(call.evidenceIds);
  return (
    <Stack space="space.150">
      {error && <SectionMessage appearance="warning"><Text>{error}</Text></SectionMessage>}
      <Text size="small">{`Sealed ${new Date(sealed.sealedAt).toUTCString().slice(5, 22)} UTC · record #${sealed.seq} · `}<Code>{sealed.hash.slice(0, 16)}</Code>{` · confidence ${call.confidence.toFixed(2)}`}</Text>
      <FieldRow label="Priority" f={call.fields.priority} canEdit={canEdit} onAct={act('priority')} busy={busy} />
      <FieldRow label="Duplicate" f={call.fields.duplicates} canEdit={canEdit} onAct={act('duplicates')} busy={busy} />
      <Text>{`Why: ${call.reason}`}</Text>
      {call.evidence.length > 0 && (
        <Stack space="space.050">
          <Text size="small"><Strong>Evidence</Strong> (cited ones in bold)</Text>
          {call.evidence.map((e) => (
            <Text key={e.id} size="small">
              {cited.has(e.id) ? <Strong>{`${e.id} `}</Strong> : `${e.id} `}
              <Link href={`/browse/${e.key}`}>{e.key}</Link>
              {` ${e.summary.slice(0, 80)} · ${e.priority || 'no priority'} · ${e.status || ''}${e.resolution ? ` (${e.resolution})` : ''}`}
            </Text>
          ))}
        </Stack>
      )}
      {reveal && (
        <SectionMessage appearance={reveal.truth.priority === call.fields.priority?.value ? 'success' : 'information'} title="What the Apache Kafka maintainers decided">
          <Text>
            {`Priority ${reveal.truth.priority} (${reveal.truth.priority === call.fields.priority?.value ? 'match' : 'miss'}). `}
            {reveal.truth.duplicateOf ? `Duplicate of ${reveal.truth.duplicateOf}. ` : 'Not a duplicate. '}
            {'Original: '}<Link href={`https://issues.apache.org/jira/browse/${reveal.sourceKey}`} openNewTab>{reveal.sourceKey}</Link>
          </Text>
          <Text size="small">Revealed only after this call was sealed.</Text>
        </SectionMessage>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
