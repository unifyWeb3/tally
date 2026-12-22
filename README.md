<div align="center">

<img src="docs/images/earned.png" alt="Tally in Jira. Duplicates: may act alone, 1 of 8 flags wrong. Priority: must ask, 63% exactly right." width="860" />

# Tally

### AI can triage your Jira issues without asking. **How far should you trust it?**

One software team checked about 90 closures its AI proposed and was surest of: [at least one in five was wrong][vsc]. So you check
everything yourself, or you guess.

**Tally makes the AI earn it.** It is a Forge app for Jira and Rovo that finds duplicates and suggests priorities. It tests
itself on issues your team already closed, with the answers hidden, and acts without asking only where it passes. When your team rejects or
undoes too much of its work, it loses that permission automatically.

**[Install Tally][install]** · **[Watch the demo (2:22)](https://youtu.be/Ea1zquZEACE)** · **[Website](https://tally-for-jira.vercel.app)** · **[See a recorded run](#verify-it-yourself)** · **[Results](#results)**

</div>

## Codegeist 2026

| | |
| --- | --- |
| **Category** | Apps for Software Teams. A new app: first commit 21 December 2026 |
| **Bonus prizes entered** | Best Agents (Rovo) and Atlassian MCP |
| **Rovo agent** | [`rovo:agent`](manifest.yml) with three actions: get a batch, submit calls, read the record |
| **Atlassian MCP** | [`rovo:mcp`](manifest.yml), read-only: an AI coding tool can check whether a bug is already reported, or ask what Tally has earned ([tools and setup](docs/mcp.md)), plus a [skill file](skills/check-before-filing/SKILL.md) |
| **Jira** | `jira:projectPage`, `jira:issuePanel`, an issue-updated `trigger` and a daily `scheduledTrigger` |
| **Jira Automation** | `automation:actionProvider`: a step that seals the agent's call on each new issue ([test run](evidence/automation-team-146.txt)) |
| **Forge storage** | Every call and result, in a hash chain ([`src/lib/chain.js`](src/lib/chain.js)) |
| **Permissions asked** | `read:jira-work`, `write:jira-work`, `storage:app`. No calls outside Atlassian. No Forge LLM. |

## Who it's for

Jira team leads who want AI triage to act without asking, but only where it has proved itself on their own issues.

**Why not Atlassian's own agent?** The [Jira Triage Agent][jta] covers more fields, and admins choose how much it does
alone. In its launch post and the support pages we read, we found no figure for how often it is right, and nothing that
ties its freedom to its results. That is the part Tally adds.

| | Who decides what it may do alone | What happens when it gets worse |
| --- | --- | --- |
| Jira Triage Agent (as documented) | An admin | An admin has to notice |
| Tally | Its record on your issues | It loses permission by itself |

## Verify it yourself

**One minute, no Rovo needed**

1. [Install Tally][install] on a Jira Cloud site you administer.
2. In a **company-managed** space, select **+** in the tab row, then **Tally**.
3. Press **See a recorded run**. It replays 97 real records from our demo space: tested, acted alone, undone, permission
   lost. The scores you see are worked out from those records by the [same code](src/lib/recordedRun.js) that runs live.

**The full loop needs Rovo.** Jira must show an **Ask Rovo** button at the top right. If it doesn't, an
organization admin can [check Rovo's access][rovo-access], or anyone with the Forge CLI can get a free Atlassian demo
site with `forge site provision`.

1. In an empty company-managed space, open Tally and press **Load a demo team**: 140 closed Apache Kafka issues and 5
   open ones we wrote. It takes about three minutes. Skip this if your space already has closed issues.
2. Press **Test Tally in Rovo**. Each run tests 10 closed issues and changes nothing in Jira. A field needs 30 results,
   so run it at least three times, then press **Refresh**.
3. Each field now says **May act alone** or **Must ask**, and why. Results vary: if Duplicates says **Must ask**, Tally will
   only suggest links, and the recorded run shows permission being earned and lost.
4. Press **Triage open issues in Rovo**. Rovo asks you to confirm before the calls go to Tally. Where Tally has
   permission it links duplicates itself. Everywhere else it suggests.
5. Open a linked issue, select the apps button under its title, then **Tally call**, and press **Undo duplicate**. Back
   on the Tally tab, see what that did to its permission.

**Triage new issues as they arrive (optional).** In **Space settings > Automation**, build a flow with three steps: **Work item
created**, then **Use agent** with Tally triage and [this prompt](docs/automation.md), then **Tally - seal and act on the
agent's call**. Its two fields fill themselves in.

Jira hides app panels until you open them once. A Jira admin can use the panel's **•••** menu and **Show for all work items**.

**From the code:** `npm install && npm test` runs the tests, with no Atlassian account.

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

| Step | What happens | Where to check |
| --- | --- | --- |
| **1. Blind test** | The agent gets only the text and similar earlier issues, under made-up keys. The issue's own priority, status, resolution, links and real key are hidden, and remarks such as "duplicate of" are removed. | [`replay.js`](src/lib/replay.js), [`privacy.test.js`](test/privacy.test.js) |
| **2. Sealed first** | Each call goes into an append-only hash chain. Only then is it compared with what your team decided. | [`submitCalls.js`](src/actions/submitCalls.js), [`chain.js`](src/lib/chain.js) |
| **3. Scored** | Against your team's decision, and against two simple rivals: always picking the most common priority, and plain text matching. | [`score.js`](src/lib/score.js) |
| **4. Permission** | Set by code, per field. It needs 30 results and must beat both rivals: on duplicates, find more and be at least as precise; on priority, catch more urgent issues. Duplicates also need 5 flags with 85% right. Priority also needs 5 urgent issues, must catch 80% of them, and 60% of its urgent calls must be right. | [`autonomy.js`](src/lib/autonomy.js), [`permissions.test.js`](test/permissions.test.js) |
| **5. Losing it** | Accepting, rejecting, undoing or editing the issue in Jira counts as a result. Silence doesn't. If any check fails, including 3 misses in the last 10, the field goes back to asking. Checked again before every call. | [`outcome.js`](src/lib/outcome.js), [lost in KT](evidence/demo-team-kt-lost.txt) |

**Safety.** A duplicate must be one of the issues Tally showed the agent. Acting alone, Tally only links it; closing it
takes a person. It never lowers a priority a person set. If an entry is changed, or removed from the middle, nothing acts alone
([`guards.js`](src/lib/guards.js)).

## Results

Two blind tests in two spaces on 22 December 2026, each on the **same 40 closed Kafka issues**, 13 of them duplicates.
They show how much results vary from run to run. They are not two different data sets.

| | Tally in KT | Tally in TEAM | Text match | Always "Medium" |
| --- | --- | --- | --- | --- |
| Duplicate flags that were wrong | **1 of 8** | **0 of 7** | 1 of 3 | none flagged |
| Real duplicates found | **7 of 13** | **7 of 13** | 2 of 13 | 0 of 13 |
| **Duplicates: may it act alone?** | **Yes**, after 30 results | **Yes**, after 30 results | | |
| Priority exactly right | 25 of 40 | 23 of 40 | 23 of 40 | 23 of 40 |
| Urgent issues caught | 1 of 3 | 1 of 3 | 0 of 3 | 0 of 3 |
| Urgent calls that were right | 1 of 6 | 1 of 7 | | |
| **Priority: may it act alone?** | **No** | **No** | | |
| New issues it then linked alone | 3 | 3 | | |
| Undos until it lost permission | 1 | 2 | | |
| Full record | [before](evidence/demo-team-kt-earned.txt), [after](evidence/demo-team-kt-lost.txt) | [after](evidence/demo-team-permission-lost.txt) | | |

**What went wrong, and what this doesn't prove**

- **Kafka's issues are public,** so the AI model may have seen them in training. Your own issues wouldn't have that problem.
- **A third of the test issues are duplicates,** far more than usual. That makes wrong flags less likely than on normal issues.
- **It misses almost half the duplicates.** 6 of 13 in each run. A missed one stays open for a person.
- **Priority failed, and couldn't have passed.** The bar needs 5 urgent issues and this test has 3. It also missed both
  urgent bars, and in TEAM it only tied with always saying "Medium".
- **The priority test leaked.** In TEAM, 19 of the 40 test issues had already appeared as evidence for another issue, with
  their priority, by the time they were tested. Duplicate links were never shown.
- **The undos were staged.** We undid correct links on purpose. That shows Tally reacts to your team's disagreement, not that
  it catches its own mistakes.
- **We wrote the issues it linked alone,** to resemble older ones.
- **Seven or eight flags is a small sample.** It passes our bar but doesn't prove the true rate is above 85%.
- **No real team has used it yet,** so we haven't measured wrong flags on live issues.

<img src="docs/images/lost.png" alt="Tally in KT after one undo. Duplicates: must ask, 2 of 9 flags wrong. Permission lost at record 93." width="760" />

An earlier [practice run](docs/practice-run.md) on 60 other Kafka issues earned duplicates, lost it and earned it back.
On priority it scored 48%, below the 52% of always saying "Medium".

Tally's page shows whole percentages, so 23 of 40 (57.5%) appears there as 57%, and 25 of 40 as 63%.

## What's real and what's simplified

| Part | Real | Simplified, and why |
| --- | --- | --- |
| The issues | Public Apache Kafka issues and what its maintainers decided | A demo team is Kafka's history, not yours. 13 of its newest 40 issues are duplicates, far more than usual, so the test has enough to score. The 5 open issues labelled `tally-staged` are ours. |
| The agent's calls | Made by Rovo, scored by code. Nothing is hardcoded. | Two fields only. Priority needs Jira's five standard names; Tally leaves other names alone. |
| The blind test | The agent isn't given the tested issue's own answer, and is scored only after its call is sealed | It can leak. Evidence shows today's priority of older issues, and some of those are test issues too. Rovo is told not to search for a tested issue, but we can't make that impossible. |
| The record | Checked every time it is used | Tamper-evident, not tamper-proof. Nothing outside the app anchors it, so cutting off the newest entries would go unnoticed. TEAM's raw records are in this repo; for KT we have only the text of Tally's page. |
| "By itself" | No person approves the individual link | In chat, Rovo still asks you to confirm each batch. |
| New issues as they arrive | A Jira Automation flow ran Tally on a new issue with nobody in chat, and left a suggestion ([log](evidence/automation-team-146.txt)) | Tested once, in a space that had lost its permission. We haven't seen a flow link an issue by itself yet. |
| MCP | All four tools answered a client outside Atlassian ([log](evidence/mcp-four-tools.txt)) | Read-only on purpose, and off until a site admin turns it on. Tried with one client, Claude Code, on our own test site ([setup](docs/mcp.md)). |

## Repository layout

| Path | What is in it |
| --- | --- |
| [`manifest.yml`](manifest.yml) | Every Forge module, action and permission |
| [`prompts/agent.txt`](prompts/agent.txt) | The agent's full instructions |
| [`src/actions/`](src/actions) | What the agent can call |
| [`src/lib/`](src/lib) | Blind test, seal, scoring, permission and guards |
| [`src/frontend/`](src/frontend) | The Tally page and issue panel (UI Kit) |
| [`src/data/`](src/data) | Kafka issues, the answer key and the recorded run |
| [`skills/`](skills) | A skill file for AI clients that use Tally's MCP server |
| [`scripts/`](scripts) | How the Kafka data was fetched and cleaned |
| [`evidence/`](evidence) | Records and logs copied from real runs |
| [`test/`](test) | The tests |

## Run it locally

```
npm install
npm test
forge register
forge deploy -e development
forge install -e development
```

`forge register` gives you your own app ID. You need Node 22 or newer and the [Forge CLI][forge-cli].

## License

[MIT](LICENSE) for Tally's code. The Kafka issues come from the [Apache Kafka project's public Jira][kafka-jira] and
belong to their authors; see [NOTICE.md](NOTICE.md). Apache Kafka is a trademark of The Apache Software Foundation.
Tally is not affiliated with or endorsed by Apache or Atlassian.

[install]: https://developer.atlassian.com/console/install/2d507bac-1604-4a41-b0bb-27d8ec5c1a71?signature=AYABeGgbkJH7GGEL4m7pyFmzPlIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBar9IN%2BIoTpHEDQZ66KcZZAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDL2WMWWr7RyDeJ%2BkkAIBEIA73WduRQ7qczqypsXlU%2FXe1w%2BsWXx%2BcrVPKtaeshDB%2FIiM%2BcfQmpG7hjC%2FQZVmLKHL2xWapQTzeu%2F%2FiyUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFXJ1cWDi2LV02Koq5EkvsMAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMIy58d9lSUNrnC%2BVDAgEQgDun1ZbhegfKxLI2SQMUXIG5oU5swZd%2B9DwBHnuuS1jBRUS%2BY%2Ff17U%2BMPYOigTcSdDpFJB%2BD14KuviVLYgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARRtOO4ElymIjkQs%2FoumbwYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwKLqcEFTZvRGIAsIcCARCAO0UNBZ4x8PHMO44NJXHxtV1E045diSbgXYNU%2FyiHTAw8yOCP2TJFuHdbg8HBw7hJtR1hTya0pW%2FCG5yaAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIB0K5%2Bl71b2WO3cN7ysLQX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJm6QA9WDkLc%2FPUsFYY%2BSjPRqYU%2B1mIN6ty3XnsGQR4HrbpN7tqVz94aDxmDNEgrHnETYAgRvDk0IMrYQ1EFrhwX%2Bs%3D&product=jira
[vsc]: https://code.visualstudio.com/blogs/2026/12/10/vscode-sweeper
[jta]: https://www.atlassian.com/blog/Jira/introducing-jira-triage-agent
[rovo-access]: https://support.atlassian.com/organization-administration/docs/manage-rovo-access/
[forge-cli]: https://developer.atlassian.com/platform/forge/getting-started/
[kafka-jira]: https://issues.apache.org/jira/projects/KAFKA
