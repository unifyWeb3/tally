# Tally

**Atlassian lets you choose what its triage agent may do alone. Tally makes the agent earn that on your own past issues, and takes it back when it starts getting things wrong.**

Tally is a Rovo agent for Jira that finds duplicates and sets priority. First it is tested on issues your team already closed, with the answers hidden. A field may act alone only while its record is good enough. The rules are code; the AI can't change them.

**Who it's for:** Jira team leads who want to let AI triage act without asking, but only where it has proved itself.

**[Install Tally for Jira][install]** · Demo video: TODO · [Try it](#try-it) · [Results](#results) · [What's real and what's simplified](#whats-real-and-whats-simplified)

## Why not Atlassian's own agent?

The [Jira Triage Agent][jta] covers more fields and lets admins choose how much it does alone. In its launch post and the support pages we read, we found no figure for how often it is right, and nothing that ties its freedom to its results. That is the part Tally adds.

| | Who decides what it may do alone | What happens when it gets worse |
| --- | --- | --- |
| Jira Triage Agent (as documented) | An admin | An admin has to notice |
| Tally | Its record on your issues | It loses permission by itself |

## Try it

You need a Jira Cloud site with Rovo, and site admin rights. **Check first that Jira shows an Ask Rovo button at the top right.** Without it, Tally installs but you can't chat with it. An organization admin can check Rovo at admin.atlassian.com ([Atlassian's guide](https://support.atlassian.com/organization-administration/docs/manage-rovo-access/)).

1. [Install Tally][install] and choose your site.
2. Create an empty **company-managed** space. In its tab row, select **+**, then **Tally**.
3. No closed issues yet? Press **Load a demo team**: 140 closed issues from Apache Kafka's public Jira, plus 5 open ones we wrote. It takes about three minutes.
4. In Rovo chat, choose **Tally triage** and send `Test yourself on this space's past issues`. Each run tests 10. A field needs 30, so run it at least three times.
5. Go back to the Tally tab and press **Refresh**. Each field says **May act alone** or **Must ask**, and why.
6. Send `Triage the next 10 issues in this project`. Where Tally has permission, it links duplicates itself. Everywhere else it suggests.
7. To accept, reject or undo, open an issue and select the apps button under its title, then **Tally call**. Jira hides app panels until you do this once. To show it on every issue, a Jira admin can open the panel's **•••** menu and choose **Show for all work items**.

In a space with real closed issues, skip step 3.

## How it works

1. **Blind test.** Tally picks your newest closed issues and gives the agent only the text and similar earlier issues, under made-up keys. Priority, status, resolution, links and real keys are hidden. Remarks such as "duplicate of" are removed. Nothing in Jira changes.
2. **Sealed first.** Each call goes into an append-only hash chain in Forge storage. Only then does Tally read what your team decided.
3. **Scored against two simple rivals:** always picking the most common priority, and plain text matching.
4. **Permission per field.** To act alone, a field needs 30 scored calls and must beat both rivals. Duplicates also need at least 5 flags with 85% right. Priority also has to catch 80% of urgent issues with 60% of its urgent calls right.
5. **Permission can be lost.** Accepting, rejecting, undoing, or simply editing the issue in Jira counts as a result. If any check fails, including 3 misses in the last 10 (a duplicate it failed to spot is a miss too), the field goes back to asking. This is checked again before every call.

**Safety.** A duplicate must be one of the issues Tally showed the agent. Acting alone, Tally only links it; closing it takes a person. It never lowers a priority a person set. If the record is altered, nothing acts alone.

**Built on:** a Rovo agent with three Forge actions, a UI Kit space page and issue panel, an issue-updated trigger, a daily scheduled job and Forge storage. A read-only Rovo MCP tool lets other AI clients ask what the agent has earned. Scopes: `read:jira-work`, `write:jira-work`, `storage:app`. No calls outside Atlassian, and no Forge LLM.

## Results

**Blind test on a demo team** (40 closed Kafka issues, 13 of them duplicates), scored against what the maintainers really did:

| | Tally | Text match | Always "Medium" |
| --- | --- | --- | --- |
| Duplicate flags that were wrong | **0 of 7** | 1 of 3 | none flagged |
| Real duplicates found | **7 of 13** | 2 of 13 | 0 of 13 |
| Priority exactly right | 57% | 57% | 57% |

Duplicates earned permission after 30 results. Tally then linked 3 new issues we wrote to resemble older ones, by itself. We then undid two of those links to test the other direction, and Tally lost permission at the second undo ([record](evidence/demo-team-permission-lost.txt)). Priority must still ask: it only ties with always saying Medium, and it caught 1 of 3 urgent issues.

**Practice run** on 60 other Apache Kafka issues (agent v3), scored against what Kafka's maintainers decided:

| | Tally | Text match | Always "Medium" |
| --- | --- | --- | --- |
| Duplicate flags that were wrong | **0 of 7** | 3 of 7 | none flagged |
| Real duplicates found | **7 of 15** | 4 of 15 | 0 of 15 |
| Priority exactly right | 48% | 42% | **52%** |
| Urgent issues caught | **4 of 7** | 2 of 7 | 0 of 7 |

- **Duplicates earned permission, lost it, and earned it back** (on practice issues only): earned after 30 calls, lost at 43 after 3 misses in 10, earned again at 47. A missed duplicate stays open for a person, while a wrong flag disturbs a real issue, so being right counts for more than finding everything.
- **Priority did not.** It lost to always saying Medium, so it must ask.
- **Seven flags is a small sample,** in both runs. It passes our bar but doesn't prove the true rate is above 85%. We haven't measured wrong flags on a real team's live issues.
- **Early issues were easier.** It found 6 of the 9 duplicates dated before July 2026, and only 1 of the 6 later ones.

The full record is in [`evidence/tl2-v3-track-record.txt`](evidence/tl2-v3-track-record.txt). To read a record from another AI client, a site admin turns on Tally's tool under Connected apps, then: `claude mcp add --transport http tally https://mcp.atlassian.com/forge/2d507bac-1604-4a41-b0bb-27d8ec5c1a71` ([example](evidence/mcp-external-client.txt)).

## What's real and what's simplified

- **Real:** the issues, the maintainers' decisions, the agent's calls and the scores. Nothing is hardcoded.
- **Seeded:** a demo team is Kafka's history, not yours. 13 of its newest 40 issues are duplicates, far more than usual, so the test has enough to score. The open issues labelled `tally-staged` are ours.
- **The test can leak a little.** Rovo is told not to search for a tested issue, but we can't make that impossible. Evidence shows today's priority of older issues.
- **The record is tamper-evident, not tamper-proof.** Nothing outside the app anchors it.
- **It runs when you ask in chat.** It doesn't triage new issues by itself yet.
- **Two fields only,** and priority needs Jira's five standard names. Tally leaves other names alone.

## How the practice run was made

- **Data.** Public Apache Kafka Jira issues, with each one's original report date. History issues carry the maintainers' outcome. Test issues carry no outcome, and their original Apache key is shown only after the call is sealed. Only issues reported earlier count as evidence. The answer key is imported only by `src/reveal.js`, which refuses any call that is not already sealed.
- **Known bias in the sample.** All 9 test issues dated before July 2026 are real duplicates, against 6 of the 51 dated later. The early ones also have fewer than ten earlier issues to compare with in most cases, so they are easier. That is why the result above is split. One issue's description also says "closed in favor of [link removed]", which hints at the answer.
- **The agent sees results between batches.** Each batch's report includes the maintainers' decisions, so later batches in the same chat may learn from earlier ones. No call is ever scored on an answer shown before it was sealed.
- **Evidence.** The full record and the split are in `evidence/tl2-v3-track-record.txt`.
- **Earlier versions.** An earlier space, TAL, holds versions v1 to v3 and stays on the record.
  - v1 had a bug: the evidence search returned no earlier issues for 9 of the first 10.
  - v2 fixed the evidence search and gave the agent the project's real priority rates.
  - v3 changed only how evidence is gathered. The gaps were found by simulating the 6 remaining duplicates against the answer key; the fix is structural and nothing was tuned to a score.
  - TAL's sample was accidentally loaded twice, so its duplicate scores are unreliable. The loader now locks each chunk. The TL2 numbers above come from v3 only, on a single load.
- **The guard fix.** The duplicate guard was later fixed to treat a same-day target as older by Jira creation order. Scoring always read the sealed call, so no score changed.
- **An old live example no longer counts.** Before today's change, a good practice record could unlock real issues: Tally linked and closed TL2-273, an issue we wrote, that way. Practice can't do that any more.

## Develop

```
npm install
npm test
forge deploy -e development && forge install -e development
```

[install]: https://developer.atlassian.com/console/install/2d507bac-1604-4a41-b0bb-27d8ec5c1a71?signature=AYABeGgbkJH7GGEL4m7pyFmzPlIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBar9IN%2BIoTpHEDQZ66KcZZAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDL2WMWWr7RyDeJ%2BkkAIBEIA73WduRQ7qczqypsXlU%2FXe1w%2BsWXx%2BcrVPKtaeshDB%2FIiM%2BcfQmpG7hjC%2FQZVmLKHL2xWapQTzeu%2F%2FiyUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFXJ1cWDi2LV02Koq5EkvsMAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMIy58d9lSUNrnC%2BVDAgEQgDun1ZbhegfKxLI2SQMUXIG5oU5swZd%2B9DwBHnuuS1jBRUS%2BY%2Ff17U%2BMPYOigTcSdDpFJB%2BD14KuviVLYgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARRtOO4ElymIjkQs%2FoumbwYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwKLqcEFTZvRGIAsIcCARCAO0UNBZ4x8PHMO44NJXHxtV1E045diSbgXYNU%2FyiHTAw8yOCP2TJFuHdbg8HBw7hJtR1hTya0pW%2FCG5yaAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIB0K5%2Bl71b2WO3cN7ysLQX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJm6QA9WDkLc%2FPUsFYY%2BSjPRqYU%2B1mIN6ty3XnsGQR4HrbpN7tqVz94aDxmDNEgrHnETYAgRvDk0IMrYQ1EFrhwX%2Bs%3D&product=jira
[jta]: https://www.atlassian.com/blog/Jira/introducing-jira-triage-agent
