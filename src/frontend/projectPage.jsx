import React, { useEffect, useState, useCallback, useRef } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Heading, Text, Strong, Lozenge, Button, ProgressBar, SectionMessage,
  DynamicTable, Spinner, Toggle, Label, Link, EmptyState, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const pct = (x) => (x === null || x === undefined ? '–' : `${Math.round(x * 100)}%`);
const frac = (a, b) => (b ? `${a} of ${b}` : '–');
const card = xcss({ padding: 'space.200', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius' });

function AutonomyLine({ field, label, d, children }) {
  const earned = d.mode === 'auto';
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Inline space="space.150" alignBlock="center" spread="space-between">
          <Heading size="small">{label}</Heading>
          <Lozenge appearance={earned ? 'success' : d.forced ? 'removed' : 'moved'} isBold>
            {earned ? 'Earned: acts on its own' : d.forced && d.reasons[0]?.includes('admin') ? 'Asks first (set by admin)' : 'Kept back: asks first'}
          </Lozenge>
        </Inline>
        {children}
        {!earned && d.reasons.length > 0 && <Text size="small">Why: {d.reasons.join('; ')}.</Text>}
      </Stack>
    </Box>
  );
}

function VersionTable({ versions }) {
  const rows = versions.filter((x) => x.scored > 0 || x.current).map((x) => {
    const a = x.scores.agent, m = x.scores.mode, t = x.scores.text;
    const cells = [
      `v${x.version}${x.current ? ' (current)' : ''}`,
      `${x.scored}`,
      x.scored ? `${pct(a.priority.exact)} (always-Medium ${pct(m.priority.exact)}, text match ${pct(t.priority.exact)})` : '–',
      x.scored ? `${frac(a.priority.urgentHit, a.priority.urgentTruth)} caught, ${pct(a.priority.urgentPrecision)} precise` : '–',
      x.scored ? `${frac(a.duplicates.found, a.duplicates.truth)} found (text match ${frac(t.duplicates.found, t.duplicates.truth)})` : '–',
      x.note || '–',
    ];
    return { key: `v${x.version}`, cells: cells.map((c, i) => ({ key: `${x.version}-${i}`, content: <Text>{c}</Text> })) };
  });
  const head = { cells: ['Version', 'Scored', 'Priority exact', 'Urgent', 'Duplicates', 'What changed'].map((c) => ({ key: c, content: c })) };
  return (
    <Stack space="space.050">
      <Heading size="xsmall">Record by agent version</Heading>
      <Text size="small">Sealed calls can't be deleted. Each version keeps its own record; only the current version counts toward autonomy.</Text>
      <DynamicTable head={head} rows={rows} />
    </Stack>
  );
}

function Scoreboard({ s }) {
  const head = { cells: [
    { key: 'who', content: 'Who decides' },
    { key: 'ur', content: 'Urgent caught' },
    { key: 'up', content: 'Urgent precision' },
    { key: 'ex', content: 'Exact priority' },
    { key: 'w1', content: 'Within one level' },
    { key: 'dp', content: 'Duplicate precision' },
    { key: 'dr', content: 'Duplicates found' },
  ] };
  const row = (key, who, x) => ({ key, cells: [
    { key: 'who', content: who },
    { key: 'ur', content: `${frac(x.priority.urgentHit, x.priority.urgentTruth)} (${pct(x.priority.urgentRecall)})` },
    { key: 'up', content: pct(x.priority.urgentPrecision) },
    { key: 'ex', content: pct(x.priority.exact) },
    { key: 'w1', content: pct(x.priority.within) },
    { key: 'dp', content: pct(x.duplicates.precision) },
    { key: 'dr', content: `${frac(x.duplicates.found, x.duplicates.truth)}` },
  ] });
  return (
    <DynamicTable
      caption={`Record vs baselines on ${s.agent.n} scored calls (the Apache Kafka maintainers' real decisions)`}
      head={head}
      rows={[
        row('agent', 'Tally triage (Rovo agent)', s.agent),
        row('mode', 'Always "Medium", never duplicate', s.mode),
        row('text', 'Text match, no AI', s.text),
      ]}
    />
  );
}

function RecentCalls({ recent }) {
  if (!recent.length) return null;
  const head = { cells: ['Issue', 'Agent', 'Priority', 'Duplicate of', 'Confidence', 'What Tally did', 'Maintainers decided', 'Sealed hash'].map((c) => ({ key: c, content: c })) };
  const rows = recent.map((r) => ({ key: r.callId, cells: [
    { key: 'i', content: <Link href={`/browse/${r.issueKey}`}>{r.issueKey}</Link> },
    { key: 'v', content: `v${r.version || 1}` },
    { key: 'p', content: r.priority },
    { key: 'd', content: r.duplicateOf || '–' },
    { key: 'c', content: r.confidence.toFixed(2) },
    { key: 'w', content: r.did + (r.events.length ? ` · ${r.events.join(', ')}` : '') },
    { key: 'm', content: r.truth ? `${r.truth.priority}${r.truth.duplicateOf ? `, dup of ${r.truth.duplicateOf}` : ''} ${r.truth.priority === r.priority && (r.truth.duplicateOf || null) === (r.duplicateOf || null) ? '✓' : '✗'}` : r.mode === 'live' ? 'live issue' : '–' },
    { key: 'h', content: `#${r.seq} ${r.hash.slice(0, 10)}…` },
  ] }));
  return <DynamicTable caption="Latest calls" head={head} rows={rows} rowsPerPage={10} />;
}

const App = () => {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const s = await invoke('getProjectState');
      if (s.error) setError(s.error); else { setState(s); setError(null); }
    } catch (e) { setError(e.message || String(e)); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const loadingRef = useRef(false);
  const loadSample = async () => {
    // Disable at once: a second press while the first step is in flight used to start a parallel load.
    if (loadingRef.current) return;
    loadingRef.current = true;
    setError(null);
    setLoading({ next: sample?.next || 0, total: sample?.total || (sampleInfo.history + sampleInfo.test) });
    try {
      for (let guard = 0; guard < 60; guard++) {
        const p = await invoke('loadSampleStep');
        if (p.error) { setError(`Loading stopped: ${p.error}. Press "Continue loading" to resume.`); return; }
        setLoading(p);
        if (p.done) break;
        if (p.busy) await new Promise((r) => setTimeout(r, 3000)); // another load holds this chunk: wait, then re-check
      }
    } finally {
      loadingRef.current = false;
      setLoading(null);
      await refresh();
    }
  };

  const setForce = async (field, value) => {
    const r = await invoke('setForce', { field, value });
    if (r.error) setError(r.error);
    await refresh();
  };

  if (!state && !error) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Reading the sealed record…</Text></Inline>;
  if (!state) return <SectionMessage appearance="error" title="Tally couldn't read this project"><Text>{error}</Text><Button onClick={refresh}>Try again</Button></SectionMessage>;

  const { record: r, sample, sampleInfo, isAdmin, settings } = state;
  const s = r.scores;
  const a = s.agent;
  const scored = r.counts.sampleScored;
  const scoredAll = r.counts.sampleScoredAll || scored;
  const v = r.currentVersion;
  const sampleReady = sample?.done;
  const left = sampleReady ? Math.max(0, sample.testTotal - scoredAll) : null;

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading size="large">Tally: AI triage that has to earn its permissions</Heading>
        <Text>Every triage call from the Rovo agent is sealed before the real answer is known, scored against what the team actually did, and a field only acts on its own once its record clears the bar.</Text>
      </Stack>

      {error && <SectionMessage appearance="warning" title="Something went wrong"><Text>{error}</Text></SectionMessage>}

      {!r.chain.ok && (
        <SectionMessage appearance="error" title={`Record broken at seq ${r.chain.brokenAt}`}>
          <Text>{r.chain.reason}. Nothing acts on its own until the record verifies again.</Text>
        </SectionMessage>
      )}

      {/* 10-second answer */}
      {scored > 0 ? (
        <Stack space="space.150">
          <Heading size="medium">{`Agent v${v} triaged ${scored} real Apache Kafka issues${scoredAll > scored ? ` (${scoredAll} of ${sample?.testTotal || scoredAll} across all versions)` : ` of ${sample?.testTotal || scored}`}.`}</Heading>
          {scoredAll > scored && <Text size="small">{`Scores and autonomy below are for agent v${v} only. Earlier versions stay sealed and are shown under "Record by agent version".`}</Text>}
          <AutonomyLine field="priority" label="Priority" d={r.autonomy.priority}>
            <Text><Strong>{`Caught ${frac(a.priority.urgentHit, a.priority.urgentTruth)} urgent issues (${pct(a.priority.urgentRecall)}), ${pct(a.priority.urgentPrecision)} of its urgent calls right.`}</Strong>{' '}Always-Medium catches none; text match caught {frac(s.text.priority.urgentHit, s.text.priority.urgentTruth)}.</Text>
            <Text size="small">{`Exact ${pct(a.priority.exact)} vs always-Medium ${pct(s.mode.priority.exact)}. Within one level ${pct(a.priority.within)}, but always-Medium is already within one level ${pct(s.mode.priority.within)} of the time, so that number proves little.`}</Text>
          </AutonomyLine>
          <AutonomyLine field="duplicates" label="Duplicates" d={r.autonomy.duplicates}>
            <Text><Strong>{`Found ${frac(a.duplicates.found, a.duplicates.truth)} real duplicates, ${pct(a.duplicates.precision)} of its duplicate calls right.`}</Strong>{' '}Text match found {frac(s.text.duplicates.found, s.text.duplicates.truth)} at {pct(s.text.duplicates.precision)}.</Text>
          </AutonomyLine>
          <Text size="small">{r.chain.ok ? `Every call was sealed before the answer was revealed. Record intact: ${r.chain.length} records.` : 'Record broken: see above.'}</Text>
          {r.losses.length > 0 && <SectionMessage appearance="information" title="Where Tally does not beat a baseline"><Text>{r.losses.join(' · ')}</Text></SectionMessage>}
        </Stack>
      ) : scoredAll > 0 ? (
        <SectionMessage appearance="information" title={`Agent v${v} has no scored calls yet`}>
          <Text>{`${scoredAll} calls from earlier versions are sealed and shown under "Record by agent version". Ask Tally triage in Rovo chat: "Triage the next 10 issues in this project" to start v${v}'s record.`}</Text>
        </SectionMessage>
      ) : (
        <EmptyState
          header={sampleReady ? 'Sample ready. No calls yet.' : 'No calls yet'}
          description={sampleReady
            ? `${sample.testTotal} real Apache Kafka issues are waiting. Open Rovo chat, pick "Tally triage" and ask: "Triage the next 10 issues in this project". Both fields ask first until the record earns more.`
            : `Load ${sampleInfo.history + sampleInfo.test} real Apache ${sampleInfo.project} issues (${sampleInfo.test} to triage, ${sampleInfo.history} earlier issues as history) to see how the agent does against the maintainers' real decisions. Both fields ask first until the record earns more.`}
        />
      )}

      {/* Sample loading */}
      {(!sampleReady || loading) && (
        <Box xcss={card}>
          <Stack space="space.100">
            <Heading size="small">Real sample: Apache {sampleInfo.project}</Heading>
            <Text>{`Fetched ${sampleInfo.fetchedAt.slice(0, 10)} from Apache's public Jira. Answers are never written into Jira; each is revealed only after the agent's call is sealed.`}</Text>
            {loading || (sample && !sample.done) ? (
              <Stack space="space.050">
                <ProgressBar value={(loading || sample).next / (loading || sample).total} ariaLabel="Sample loading progress" />
                <Text size="small">{`Created ${(loading || sample).next} of ${(loading || sample).total} issues…`}</Text>
              </Stack>
            ) : null}
            {isAdmin
              ? <Button appearance="primary" isDisabled={!!loading} onClick={loadSample}>{sample && !sample.done ? 'Continue loading' : loading ? 'Loading…' : 'Load real sample'}</Button>
              : <Text>Ask a project admin to load the sample.</Text>}
            {sample?.warnings?.length > 0 && <Text size="small">{sample.warnings.join(' ')}</Text>}
          </Stack>
        </Box>
      )}
      {sampleReady && !loading && left > 0 && scoredAll > 0 && (
        <Text>{`${left} sample issues left. Ask Tally triage in Rovo chat: "Triage the next 10 issues in this project".`}</Text>
      )}

      {scored > 0 && <Scoreboard s={s} />}

      {scored > 0 && (
        <Stack space="space.050">
          <Heading size="xsmall">Calibration: how often calls were fully right, by confidence</Heading>
          <Inline space="space.300">
            {s.calibration.filter((b) => b.n).map((b) => <Text key={b.from}>{`${b.from.toFixed(1)}–${b.to.toFixed(1)}: ${b.right}/${b.n}`}</Text>)}
          </Inline>
        </Stack>
      )}

      {r.live.calls > 0 && (
        <Stack space="space.050">
          <Heading size="xsmall">Live issues (scored by your team, kept separate from the sample)</Heading>
          <Text>{`${r.live.calls} calls · accepted ${r.live.accepted} · rejected ${r.live.rejected} · kept 7 days ${r.live.kept} · reverted ${r.live.reverted} · waiting ${r.live.pending}`}</Text>
        </Stack>
      )}

      {r.versions?.some((x) => x.scored > 0) && <VersionTable versions={r.versions} />}

      <RecentCalls recent={r.recent} />

      <Box xcss={card}>
        <Stack space="space.100">
          <Heading size="small">Autonomy rules</Heading>
          <Text>{`A field acts on its own only after ${r.config.minScored} scored calls. Priority: catch at least ${pct(r.config.priority.urgentRecall)} of urgent issues (real priority Highest or High) with at least ${pct(r.config.priority.urgentPrecision)} precision, with at least ${r.config.priority.minUrgent} urgent issues scored, and catch more than both baselines. Duplicates: at least ${pct(r.config.duplicates.precision)} precision on at least ${r.config.duplicates.minDuplicates} real duplicates, and find more than both baselines. ${r.config.recent.maxMisses} misses in the last ${r.config.recent.window} send a field back to asking first. Undo always works.`}</Text>
          {isAdmin && (
            <Inline space="space.300" alignBlock="center">
              <Inline space="space.050" alignBlock="center"><Toggle id="force-priority" isChecked={!!settings.force.priority} onChange={() => setForce('priority', !settings.force.priority)} /><Label labelFor="force-priority">Priority always asks first</Label></Inline>
              <Inline space="space.050" alignBlock="center"><Toggle id="force-duplicates" isChecked={!!settings.force.duplicates} onChange={() => setForce('duplicates', !settings.force.duplicates)} /><Label labelFor="force-duplicates">Duplicates always ask first</Label></Inline>
            </Inline>
          )}
        </Stack>
      </Box>
      <Button appearance="subtle" onClick={refresh}>Refresh</Button>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
