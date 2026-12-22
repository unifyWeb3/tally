![Tally in Jira: Duplicates may act alone, Priority must ask](docs/images/earned.png)

# Tally

**Atlassian lets you choose what its triage agent may do alone. Tally makes the agent earn that on your own past issues, and takes it back when it gets things wrong.**

**[Install Tally for Jira][install]** · Demo video: TODO · [Try it](#try-it) · [Results](#results) · [What's real and what's simplified](#whats-real-and-whats-simplified)

On 40 closed issues with the answers hidden, Tally earned the right to link duplicates by itself in two separate runs (1 of 8 and 0 of 7 flags wrong). Priority didn't pass, so it still has to ask.

**Who it's for:** Jira team leads who want AI triage to act without asking, but only where it has proved itself.

## Why not Atlassian's own agent?

The [Jira Triage Agent][jta] covers more fields and lets admins choose how much it does alone. In its launch post and the support pages we read, we found no figure for how often it is right, and nothing that ties its freedom to its results. That is the part Tally adds.

| | Who decides what it may do alone | What happens when it gets worse |
| --- | --- | --- |
| Jira Triage Agent (as documented) | An admin | An admin has to notice |
| Tally | Its record on your issues | It loses permission by itself |

## Try it

**One minute, no Rovo needed.** [Install Tally][install] on a Jira Cloud site you administer. In a **company-managed** space, select **+** in the tab row, then **Tally**, then **See a recorded run**. It replays a real run from our demo space: tested, acted alone, undone, permission lost.

**The full loop.** This needs Rovo. Check that Jira shows an **Ask Rovo** button at the top right. If it doesn't, an organization admin can [check Rovo's access][rovo-access], or anyone with the Forge CLI can get a free Atlassian demo site with `forge site provision`.

1. In an empty company-managed space, open the Tally tab and press **Load a demo team**: 140 closed issues from Apache Kafka's public Jira, plus 5 open ones we wrote. It takes about three minutes. If your space already has closed issues, skip this.
2. Press **Test Tally in Rovo**. Each run tests 10 closed issues and changes nothing in Jira. A field needs 30, so run it at least three times, then press **Refresh**.
3. Each field now says **May act alone** or **Must ask**, and why.
4. Press **Triage open issues in Rovo**. Rovo asks you to confirm before Tally's calls are sent. Where Tally has permission, it links duplicates itself. Everywhere else it suggests.
5. Open a linked issue, select the apps button under its title, then **Tally call**, and press **Undo duplicate**. Back on the Tally tab, see what that did to its permission.

Jira hides app panels until you open them once. A Jira admin can use the panel's **•••** menu and **Show for all work items**.

## How it works

```mermaid
flowchart LR
  A[Closed issue,<br/>answer hidden] --> B[Agent makes a call]
  B --> C[Call is sealed]
  C --> D[Team's real<br/>decision is read]
  D --> E{Good enough<br/>record?}
  E -- yes --> F[May act alone]
  E -- no --> G[Must ask]
  F -- undo, reject, miss --> D
```

1. **Blind test.** The agent gets only the text and similar earlier issues, under made-up keys. Priority, status, resolution, links and real keys are hidden. Remarks such as "duplicate of" are removed.
2. **Sealed first.** Each call goes into an append-only hash chain in Forge storage. Only then does Tally read what your team decided.
3. **Scored against two simple rivals:** always picking the most common priority, and plain text matching.
4. **Permission per field, set by code.** To act alone, a field needs 30 scored calls and must beat both rivals. Duplicates also need at least 5 flags with 85% right. Priority also has to catch 80% of urgent issues with 60% of its urgent calls right.
5. **Permission can be lost.** Accepting, rejecting, undoing, or simply editing the issue in Jira counts as a result. If any check fails, including 3 misses in the last 10, the field goes back to asking. This is checked again before every call.

**Safety.** A duplicate must be one of the issues Tally showed the agent. Acting alone, Tally only links it; closing it takes a person. It never lowers a priority a person set. If the record is altered, nothing acts alone.

**Built on:** a Rovo agent, a UI Kit space page and issue panel, an issue-updated trigger, a daily scheduled job, Forge storage, and a read-only Rovo MCP server so other AI clients can ask what the agent has earned. Scopes: `read:jira-work`, `write:jira-work`, `storage:app`. No calls outside Atlassian, and no Forge LLM.

## Results

Two blind tests, each on the **same 40 closed Kafka issues** (13 of them duplicates), in two spaces on 22 December 2026. They show how much results vary from run to run. They are not two different data sets.

| | Tally, KT run | Tally, TEAM run | Text match | Always "Medium" |
| --- | --- | --- | --- | --- |
| Duplicate flags that were wrong | **1 of 8** | **0 of 7** | 1 of 3 | none flagged |
| Real duplicates found | **7 of 13** | **7 of 13** | 2 of 13 | 0 of 13 |
| Priority exactly right | 63% | 57% | 57% | 57% |
| Urgent issues caught | 1 of 3 | 1 of 3 | 0 of 3 | 0 of 3 |

- **Duplicates earned permission in both,** after 30 results. In each space Tally then linked 3 new issues, which we wrote to resemble older ones, by itself.
- **Then it lost permission.** We undid correct links on purpose to test this. KT lost it on the first undo ([before](evidence/demo-team-kt-earned.txt), [after](evidence/demo-team-kt-lost.txt)), TEAM on the second ([record](evidence/demo-team-permission-lost.txt)).
- **Priority must ask in both.** It caught 1 of 3 urgent issues, and only 1 of its 6 (KT) and 1 of its 7 (TEAM) urgent calls was right.
- **Seven or eight flags is a small sample.** It passes our bar but doesn't prove the true rate is above 85%. We haven't measured wrong flags on a real team's live issues.

![KT after one undo: Duplicates must ask](docs/images/lost.png)

An earlier [practice run](docs/practice-run.md) on 60 other Kafka issues earned duplicates at 30 results, lost it at 43 and earned it back at 47. On priority it scored 48%, below the 52% of always saying Medium.

To read a record from another AI client, a site admin turns on Tally's tools under Connected apps, then: `claude mcp add --transport http tally https://mcp.atlassian.com/forge/2d507bac-1604-4a41-b0bb-27d8ec5c1a71` ([example](evidence/mcp-external-client.txt)).

## What's real and what's simplified

- **Real:** the issues, the maintainers' decisions, the agent's calls and the scores. Nothing is hardcoded.
- **Seeded:** a demo team is Kafka's history, not yours. 13 of its newest 40 issues are duplicates, far more than usual, so the test has enough to score. The open issues labelled `tally-staged` are ours.
- **The test can leak a little.** Rovo is told not to search for a tested issue, but we can't make that impossible. Evidence shows today's priority of older issues.
- **The record is tamper-evident, not tamper-proof.** Nothing outside the app anchors it.
- **It runs when you ask in chat,** and Rovo asks you to confirm each batch. "By itself" means no person approves the individual link. It doesn't triage new issues as they arrive yet.
- **Two fields only,** and priority needs Jira's five standard names. Tally leaves other names alone.

## Develop

```
npm install
npm test
forge deploy -e development && forge install -e development
```

[install]: https://developer.atlassian.com/console/install/2d507bac-1604-4a41-b0bb-27d8ec5c1a71?signature=AYABeGgbkJH7GGEL4m7pyFmzPlIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBar9IN%2BIoTpHEDQZ66KcZZAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDL2WMWWr7RyDeJ%2BkkAIBEIA73WduRQ7qczqypsXlU%2FXe1w%2BsWXx%2BcrVPKtaeshDB%2FIiM%2BcfQmpG7hjC%2FQZVmLKHL2xWapQTzeu%2F%2FiyUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFXJ1cWDi2LV02Koq5EkvsMAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMIy58d9lSUNrnC%2BVDAgEQgDun1ZbhegfKxLI2SQMUXIG5oU5swZd%2B9DwBHnuuS1jBRUS%2BY%2Ff17U%2BMPYOigTcSdDpFJB%2BD14KuviVLYgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARRtOO4ElymIjkQs%2FoumbwYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwKLqcEFTZvRGIAsIcCARCAO0UNBZ4x8PHMO44NJXHxtV1E045diSbgXYNU%2FyiHTAw8yOCP2TJFuHdbg8HBw7hJtR1hTya0pW%2FCG5yaAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIB0K5%2Bl71b2WO3cN7ysLQX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJm6QA9WDkLc%2FPUsFYY%2BSjPRqYU%2B1mIN6ty3XnsGQR4HrbpN7tqVz94aDxmDNEgrHnETYAgRvDk0IMrYQ1EFrhwX%2Bs%3D&product=jira
[jta]: https://www.atlassian.com/blog/Jira/introducing-jira-triage-agent
[rovo-access]: https://support.atlassian.com/organization-administration/docs/manage-rovo-access/
