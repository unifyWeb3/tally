import React, { useEffect, useState, useCallback, useRef } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Heading, Text, Strong, Lozenge, Button, ProgressBar, SectionMessage,
  DynamicTable, Spinner, Toggle, Label, Link, Code, Tabs, TabList, Tab, TabPanel, xcss,
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';
import { RecordedRun } from './RecordedRun.jsx';

const pct = (x) => (x === null || x === undefined ? '–' : `${Math.round(x * 100)}%`);
const frac = (a, b) => (b ? `${a} of ${b}` : '–');
const cardAlone = xcss({ padding: 'space.200', backgroundColor: 'color.background.success', borderColor: 'color.border.success', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius', minWidth: '320px' });
const card = xcss({ minWidth: '320px', padding: 'space.200', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius' });

const FIELD_LABEL = { duplicates: 'Duplicates', priority: 'Priority' };

/** What the record shows for one field, in one sentence. Wrong calls first: that is what permission rests on. */
function evidenceLine(field, s) {
  const a = s.agent, m = s.mode, t = s.text;
  if (field === 'duplicates') {
    const d = a.duplicates;
    if (!d.called) return `No duplicate flagged yet. ${d.truth} real ones so far.`;
    return `${d.called - d.right} of ${d.called} flags wrong. Found ${d.found} of ${d.truth} real duplicates (text match found ${t.duplicates.found}).`;
  }
  const p = a.priority;
  return `${pct(p.exact)} exactly right. Always picking the most common priority gets ${pct(m.priority.exact)}. Urgent issues caught: ${frac(p.urgentHit, p.urgentTruth)}.`;
}

function PermissionCard({ field, d, scores, minScored, scope }) {
  const alone = d.mode === 'auto';
  const n = scores.agent.nBy[field];
  return (
    <Box xcss={alone ? cardAlone : card}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center">
          <Heading size="small">{FIELD_LABEL[field]}</Heading>
          <Lozenge appearance={alone ? 'success' : 'moved'} isBold>{alone ? 'May act alone' : 'Must ask'}</Lozenge>
        </Inline>
        <Text>{n ? evidenceLine(field, scores) : `Not tested ${scope}.`}</Text>
        {n > 0 && n < minScored && (
          <Stack space="space.050">
            <ProgressBar value={n / minScored} ariaLabel={`${n} of ${minScored} scored calls`} />
            <Text size="small">{`${n} of the ${minScored} scored calls it needs`}</Text>
          </Stack>
        )}
        {n >= minScored && !alone && <Text size="small">{`Why: ${d.reasons.join('; ')}.`}</Text>}
        {n >= minScored && alone && <Text size="small">{field === 'duplicates' ? 'It links duplicates by itself. Closing one still takes a person.' : 'It sets priority by itself, but never lowers one a person set.'}</Text>}
      </Stack>
    </Box>
  );
}

function Permissions({ track, minScored, scope }) {
  return (
    <Inline space="space.200" shouldWrap grow="fill">
      {['duplicates', 'priority'].map((f) => <PermissionCard key={f} field={f} d={track.autonomy[f]} scores={track.scores} minScored={minScored} scope={scope} />)}
    </Inline>
  );
}

// Keeps the label whole when the text beside it wraps.
const label = xcss({ minWidth: '56px' });

function History({ items }) {
  if (!items.length) return null;
  return (
    <Stack space="space.100">
      <Heading size="xsmall">Permission won and lost</Heading>
      {[...items].reverse().map((h) => (
        <Inline key={`${h.field}-${h.seq}`} space="space.100" alignBlock="center">
          <Box xcss={label}><Lozenge appearance={h.to === 'auto' ? 'success' : 'removed'}>{h.to === 'auto' ? 'Earned' : 'Lost'}</Lozenge></Box>
          <Text><Strong>{FIELD_LABEL[h.field]}</Strong>{` after ${h.at} results (record #${h.seq}): ${h.why}.`}</Text>
        </Inline>
      ))}
    </Stack>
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

function Scoreboard({ s, caption }) {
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
      caption={caption}
      head={head}
      rows={[
        row('agent', 'Tally triage (Rovo agent)', s.agent),
        row('mode', 'Always the most common priority, never a duplicate', s.mode),
        row('text', 'Text match, no AI', s.text),
      ]}
    />
  );
}

function RecentCalls({ recent }) {
  if (!recent.length) return null;
  const head = { cells: ['Issue', 'Agent', 'Priority', 'Duplicate of', 'Confidence', 'What Tally did', 'Really decided', 'Sealed hash'].map((c) => ({ key: c, content: c })) };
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
  const [showRun, setShowRun] = useState(false);
  const [noRovo, setNoRovo] = useState(false);
  const [asked, setAsked] = useState(false);

  // Opens Rovo chat with Tally and the prompt filled in. On a site without Rovo, say so and offer the recorded run.
  const ask = (prompt) => async () => {
    try {
      if (!(await rovo.isEnabled())) { setNoRovo(true); return; }
      await rovo.open({ type: 'forge', agentName: 'Tally triage', agentKey: 'tally-triage', prompt });
      setNoRovo(false);
      setAsked(true);
    } catch { setNoRovo(true); }
  };

  const refresh = useCallback(async () => {
    try {
      const s = await invoke('getProjectState');
      if (s.error) setError(s.error); else { setState(s); setError(null); }
    } catch (e) { setError(e.message || String(e)); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const loadingRef = useRef(false);
  const load = (step, first) => async () => {
    // Disable at once: a second press while the first step is in flight used to start a parallel load.
    if (loadingRef.current) return;
    loadingRef.current = true;
    setError(null);
    setLoading({ step, ...first });
    try {
      for (let guard = 0; guard < 60; guard++) {
        const p = await invoke(step);
        if (p.error) { setError(`Loading stopped: ${p.error}. Press "Continue loading" to resume.`); return; }
        setLoading({ step, ...p });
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

  const { record: r, sample, sampleInfo, isAdmin, settings, demo, demoInfo } = state;
  const { own } = r;
  if (showRun) return <RecordedRun onClose={() => setShowRun(false)} Permissions={Permissions} History={History} />;
  const loadSample = load('loadSampleStep', { next: sample?.next || 0, total: sampleInfo.history + sampleInfo.test });
  const loadDemo = load('loadDemoStep', { next: demo?.next || 0, total: demoInfo.closed + demoInfo.open });
  const loadingDemo = loading?.step === 'loadDemoStep' ? loading : null;
  const loadingSample = loading?.step === 'loadSampleStep' ? loading : null;
  const min = r.config.minScored;
  const practiced = r.counts.sampleScored;
  const practicedAll = r.counts.sampleScoredAll;
  const sampleReady = sample?.done;
  const left = sampleReady ? Math.max(0, sample.testTotal - practicedAll) : 0;
  const practice = { scores: r.scores, autonomy: r.autonomy };

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading size="large">Tally: AI triage that earns its permissions</Heading>
        <Text>Tally is tested on issues your team already decided, without seeing the answers. A good record lets it act alone. Mistakes take that away. The rules are code, so the AI can't change them.</Text>
      </Stack>

      {error && <SectionMessage appearance="warning" title="Something went wrong"><Text>{error}</Text></SectionMessage>}

      {!r.chain.ok && (
        <SectionMessage appearance="error" title={`Record broken at #${r.chain.brokenAt}`}>
          <Text>{r.chain.reason}. Nothing acts alone until the record checks out again.</Text>
        </SectionMessage>
      )}

      <Stack space="space.150">
        <Heading size="medium">On your issues</Heading>
        <Permissions track={own} minScored={min} scope="on your issues yet" />
        {own.scored > 0
          ? <Text size="small">{`From ${own.replayed} closed issues tested blind and what your team did with ${r.live.calls} live calls (${r.live.accepted} accepted, ${r.live.rejected + r.live.reverted} rejected or undone, ${r.live.kept} left alone and not scored, ${r.live.pending} waiting).`}</Text>
          : null}
        {own.replayed < min && (
          <SectionMessage appearance="information" title={own.replayed ? 'Keep testing' : 'Start here: test Tally on issues you already closed'}>
            <Text>In Rovo chat, choose Tally triage and send: <Strong>Test yourself on this space's past issues</Strong>. It takes 10 at a time and changes nothing in Jira.</Text>
          </SectionMessage>
        )}
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {own.replayed < min && <Button appearance="primary" onClick={ask("Test yourself on this space's past issues")}>Test Tally in Rovo</Button>}
          {own.replayed >= min && <Button appearance="primary" onClick={ask('Triage the next 10 issues in this project')}>Triage open issues in Rovo</Button>}
          <Button onClick={() => setShowRun(true)}>See a recorded run</Button>
          {!own.scored && !noRovo && <Text size="small">No Ask Rovo button on this site? The recorded run shows what Tally does.</Text>}
        </Inline>
        {asked && !noRovo && <Text size="small">Chat opened without Tally? Press the button again. The first press can be lost while Rovo loads.</Text>}
        {noRovo && (
          <SectionMessage appearance="warning" title="Rovo chat didn't open on this site">
            <Text>Tally's agent runs in Rovo, so it can't triage here until an organization admin turns Rovo on. You can still see a recorded run from our demo space.</Text>
          </SectionMessage>
        )}
        <History items={own.history} />
        {demo?.done && <Text size="small">{`Demo space: the closed issues here are ${demoInfo.closed} real Apache Kafka issues, so "your team" means Kafka's maintainers. ${demoInfo.duplicates} of the newest ${demoInfo.tested} are duplicates, more than usual, so the test has enough to score. We wrote the ${demoInfo.open} open ones labelled tally-staged.`}</Text>}
        {demo?.warnings?.length > 0 && <Text size="small">{demo.warnings.join(' ')}</Text>}
        {!demo?.done && !own.scored && !sample && (
          <Box xcss={card}>
            <Stack space="space.100">
              <Text><Strong>New site with no closed issues?</Strong>{` Load a demo team: ${demoInfo.closed} closed issues from Apache Kafka's public Jira with their real priorities and duplicate links, plus ${demoInfo.open} open ones. Use an empty space.`}</Text>
              {(loadingDemo || demo) && <ProgressBar value={(loadingDemo || demo).next / (loadingDemo || demo).total} ariaLabel="Demo loading progress" />}
              {isAdmin
                ? <Inline><Button isDisabled={!!loading} onClick={loadDemo}>{loadingDemo ? 'Loading…' : demo ? 'Continue loading' : 'Load a demo team'}</Button></Inline>
                : <Text>Ask a space admin to load it.</Text>}
            </Stack>
          </Box>
        )}
      </Stack>

      <Tabs id="tally-tabs">
        <TabList>
          <Tab>Practice on Apache Kafka</Tab>
          <Tab>Scores</Tab>
          <Tab>Latest calls</Tab>
          <Tab>Rules</Tab>
        </TabList>

        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.200">
              <Text>{demo && !sample
                ? 'Practice is a separate run on sample issues. This space uses the demo team instead, so there is nothing to load here.'
                : `Practice uses ${sampleInfo.history + sampleInfo.test} real issues from Apache Kafka's public Jira, loaded as seeded sample data. Its results only let Tally act on the practice issues, never on yours.`}</Text>
              {practiced > 0 && <Permissions track={practice} minScored={min} scope="in practice yet" />}
              {practiced > 0 && <Text size="small">{`Agent v${r.currentVersion}: ${practiced} of ${sample?.testTotal || practiced} practice issues, scored against what Kafka's maintainers decided.`}</Text>}
              <History items={r.history} />
              {(!sampleReady || loadingSample) && !(demo && !sample) && (
                <Stack space="space.100">
                  {(loadingSample || (sample && !sample.done)) && (
                    <Stack space="space.050">
                      <ProgressBar value={(loadingSample || sample).next / (loadingSample || sample).total} ariaLabel="Sample loading progress" />
                      <Text size="small">{`Created ${(loadingSample || sample).next} of ${(loadingSample || sample).total} issues…`}</Text>
                    </Stack>
                  )}
                  <Text size="small">{`This creates ${sampleInfo.history + sampleInfo.test} issues in this space, so use an empty one. Fetched ${sampleInfo.fetchedAt.slice(0, 10)}. The answers are never written into Jira.`}</Text>
                  {isAdmin
                    ? <Inline><Button appearance="primary" isDisabled={!!loading} onClick={loadSample}>{sample && !sample.done ? 'Continue loading' : loadingSample ? 'Loading…' : 'Load real sample'}</Button></Inline>
                    : <Text>Ask a space admin to load the sample.</Text>}
                  {sample?.warnings?.length > 0 && <Text size="small">{sample.warnings.join(' ')}</Text>}
                </Stack>
              )}
              {sampleReady && !loading && left > 0 && (
                <SectionMessage appearance="information" title={`${left} practice issues left`}>
                  <Text>In Rovo chat, choose Tally triage and send: <Strong>Triage the next 10 issues in this project</Strong>.</Text>
                </SectionMessage>
              )}
            </Stack>
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.300">
              {own.scored > 0 && <Scoreboard s={own.scores} caption={`Your issues: ${own.scored} results, against what your team decided`} />}
              {own.scored > 0 && own.losses.length > 0 && <SectionMessage appearance="information" title="Where Tally does not beat a baseline on your issues"><Text>{own.losses.join(' · ')}</Text></SectionMessage>}
              {practiced > 0 && <Scoreboard s={r.scores} caption={`Practice: ${practiced} calls, against what the Apache Kafka maintainers decided`} />}
              {practiced > 0 && r.losses.length > 0 && <SectionMessage appearance="information" title="Where Tally does not beat a baseline in practice"><Text>{r.losses.join(' · ')}</Text></SectionMessage>}
              {r.versions.some((x) => x.scored > 0) && <VersionTable versions={r.versions} />}
              {!own.scored && !practiced && <Text>No scored calls yet.</Text>}
            </Stack>
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.200">
            {r.recent.length ? <RecentCalls recent={r.recent} /> : <Text>No calls yet.</Text>}
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.150">
              <Text><Strong>To act alone</Strong>{` a field needs ${min} scored calls and must beat both baselines: always picking the most common priority, and plain text matching.`}</Text>
              <Text><Strong>Duplicates</Strong>{` also need at least ${r.config.duplicates.minCalled} flags, with ${pct(r.config.duplicates.precision)} of them right.`}</Text>
              <Text><Strong>Priority</Strong>{` also needs to catch ${pct(r.config.priority.urgentRecall)} of urgent issues, with ${pct(r.config.priority.urgentPrecision)} of its urgent calls right.`}</Text>
              <Text><Strong>It loses permission</Strong>{` the moment any check fails, including ${r.config.recent.maxMisses} misses in the last ${r.config.recent.window} results. An undo or a rejection is a miss.`}</Text>
              {isAdmin && (
                <Inline space="space.300" alignBlock="center" shouldWrap>
                  <Inline space="space.050" alignBlock="center"><Toggle id="force-duplicates" isChecked={!!settings.force.duplicates} onChange={() => setForce('duplicates', !settings.force.duplicates)} /><Label labelFor="force-duplicates">Duplicates must always ask</Label></Inline>
                  <Inline space="space.050" alignBlock="center"><Toggle id="force-priority" isChecked={!!settings.force.priority} onChange={() => setForce('priority', !settings.force.priority)} /><Label labelFor="force-priority">Priority must always ask</Label></Inline>
                </Inline>
              )}
            </Stack>
          </Box>
        </TabPanel>
      </Tabs>

      <Inline space="space.100" alignBlock="center">
        <Text size="small">{r.chain.ok ? `Every call was sealed before its answer was read. Record intact: ${r.chain.length} entries${r.recent[0] ? ', latest call ' : '.'}` : 'Record broken.'}</Text>
        {r.chain.ok && r.recent[0] && <Code>{r.recent[0].hash.slice(0, 12)}</Code>}
        <Button appearance="subtle" onClick={refresh}>Refresh</Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
