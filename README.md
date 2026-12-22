# Tally

**A Rovo triage agent for Jira that has to earn its autonomy.** Tally sets priorities and finds duplicates. It seals every call in a hash chain before the answer is known, then scores it against what the real maintainers decided and against two simple baselines. A field acts on its own only after its record clears the bar. Until then it asks first.

**Who it helps:** Jira team leads who want to know whether they can let the AI set priority or close duplicates without asking, and for which field.

**One real result:** Tally triaged 60 real Apache Kafka issues (agent v3, space TL2).
- **Duplicates earned autonomy.** Tally flagged 7 duplicates and **0 of the 7 were wrong** (text match: 57% right). It found 7 of the 15 real ones: 6 of the 9 dated before July 2026, which are easier, but only 1 of the 6 later ones.
- **Why that was enough.** Acting alone depends on not being wrong, not on finding everything: a missed duplicate stays open for a person, while a wrong flag disturbs a real issue. Tally passed every check in its rule: at least 30 scored calls, at least 85% of flags right, more duplicates found than either baseline, and fewer than 3 misses in the last 10 calls. Seven flags is still a small sample, so it doesn't prove the true rate is above 85%. We haven't measured wrong flags on a real team's live issues.
- **Priority was kept back.** It didn't beat "always Medium" (48% exactly right against 52%), so Tally still asks before setting a priority, and says so on its own page.

- **Install link (Jira):** [Install Tally](https://developer.atlassian.com/console/install/2d507bac-1604-4a41-b0bb-27d8ec5c1a71?signature=AYABeGgbkJH7GGEL4m7pyFmzPlIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBar9IN%2BIoTpHEDQZ66KcZZAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDL2WMWWr7RyDeJ%2BkkAIBEIA73WduRQ7qczqypsXlU%2FXe1w%2BsWXx%2BcrVPKtaeshDB%2FIiM%2BcfQmpG7hjC%2FQZVmLKHL2xWapQTzeu%2F%2FiyUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFXJ1cWDi2LV02Koq5EkvsMAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMIy58d9lSUNrnC%2BVDAgEQgDun1ZbhegfKxLI2SQMUXIG5oU5swZd%2B9DwBHnuuS1jBRUS%2BY%2Ff17U%2BMPYOigTcSdDpFJB%2BD14KuviVLYgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARRtOO4ElymIjkQs%2FoumbwYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwKLqcEFTZvRGIAsIcCARCAO0UNBZ4x8PHMO44NJXHxtV1E045diSbgXYNU%2FyiHTAw8yOCP2TJFuHdbg8HBw7hJtR1hTya0pW%2FCG5yaAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIB0K5%2Bl71b2WO3cN7ysLQX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJm6QA9WDkLc%2FPUsFYY%2BSjPRqYU%2B1mIN6ty3XnsGQR4HrbpN7tqVz94aDxmDNEgrHnETYAgRvDk0IMrYQ1EFrhwX%2Bs%3D&product=jira)
- **Demo video (under 3 minutes):** TODO
- **Acting on its own, live:** after duplicates earned autonomy, Tally linked a new issue, TL2-273, as a duplicate of TL2-5 and closed it, with nobody pressing Accept. It left that issue's priority as a suggestion, because priority hasn't earned autonomy. (TL2-273 is an issue we wrote for the demo. The demo site is private; the log is in `evidence/live-autoapply-TL2-273.txt`.)

## Try it

In our own run, loading the sample took about 2 minutes, and all six batches took about 10 minutes more. You see scored calls after the first batch.

You need a Jira Cloud site with Rovo enabled (a developer, demo or paid site), and you need to be a site admin. Tally loads its Apache Kafka sample into a fresh company-managed space that you create, so nothing in your existing spaces changes.

1. Open the [install link](https://developer.atlassian.com/console/install/2d507bac-1604-4a41-b0bb-27d8ec5c1a71?signature=AYABeGgbkJH7GGEL4m7pyFmzPlIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBar9IN%2BIoTpHEDQZ66KcZZAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDL2WMWWr7RyDeJ%2BkkAIBEIA73WduRQ7qczqypsXlU%2FXe1w%2BsWXx%2BcrVPKtaeshDB%2FIiM%2BcfQmpG7hjC%2FQZVmLKHL2xWapQTzeu%2F%2FiyUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFXJ1cWDi2LV02Koq5EkvsMAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMIy58d9lSUNrnC%2BVDAgEQgDun1ZbhegfKxLI2SQMUXIG5oU5swZd%2B9DwBHnuuS1jBRUS%2BY%2Ff17U%2BMPYOigTcSdDpFJB%2BD14KuviVLYgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARRtOO4ElymIjkQs%2FoumbwYAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwKLqcEFTZvRGIAsIcCARCAO0UNBZ4x8PHMO44NJXHxtV1E045diSbgXYNU%2FyiHTAw8yOCP2TJFuHdbg8HBw7hJtR1hTya0pW%2FCG5yaAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIB0K5%2Bl71b2WO3cN7ysLQX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJm6QA9WDkLc%2FPUsFYY%2BSjPRqYU%2B1mIN6ty3XnsGQR4HrbpN7tqVz94aDxmDNEgrHnETYAgRvDk0IMrYQ1EFrhwX%2Bs%3D&product=jira), choose your site, and install Tally for Jira.
2. Create a **company-managed** space, for example with the key `DEMO`.
3. In the space, select **+** in the tab row and choose **Tally**. The page is at `/jira/software/c/projects/DEMO/apps/...`.
4. Press **Load real sample** once. It creates 272 real Apache Kafka issues: 212 history issues and 60 to triage. Wait until it says the sample is ready.
5. Open Rovo chat, choose the **Tally triage** agent, and send `Triage the next 10 issues in project DEMO`.
6. Go back to the Tally page. Every call is sealed and scored, and the page shows each field's record against the two baselines and how far it is from the bar.
7. Run step 5 six times in all to cover the 60 issues. Open any issue to see Tally's call, the evidence it used, the sealed hash and what the maintainers decided.

## How it works

- **Sealed before revealed.** `submit-calls` appends each call to an append-only chain in Forge storage (SHA-256, write-once keys). Only then does it read the maintainers' decision from the answer key. The page checks the chain on every load. If the chain breaks, all autonomy is frozen.
- **Scored against real decisions and two baselines.** The baselines are "always the most common priority, never a duplicate" and a text-match guess built from the same evidence the agent saw.
- **Earned autonomy, per field.** A field needs at least 30 scored calls, has to beat both baselines, and has to clear precision and recall bars (duplicate precision of at least 85%; urgent recall of at least 80% and urgent precision of at least 60%). Three misses in the last 10 calls drop it back to asking first. An admin can force a field back to asking first at any time.
- **Guards.** Tally never lowers a priority a person set, including one chosen when the issue was created, and leaves alone any level it can't rank, such as a custom "Critical". A duplicate target must be older than the issue and in the same project. A blocked call is still sealed and scored. Every applied change stores what it replaced, so **Undo** restores it exactly.
- **No account IDs stored.** Records say "a person" or "Tally", never who. (Calls sealed in our own demo spaces before this change still hold them.)
- **Works from other AI clients.** We read the TL2 record from Claude Code through Tally's MCP server (`evidence/mcp-external-client.txt`). To reproduce: a site admin turns on Tally's tools under Atlassian Administration > Connected apps > Tally > Tools, then run `claude mcp add --transport http tally https://mcp.atlassian.com/forge/2d507bac-1604-4a41-b0bb-27d8ec5c1a71`, sign in with `/mcp`, and ask for your space's track record.
- **Built on:** a Forge Rovo agent with three actions (`get-batch`, `submit-calls`, `get-record`), the same actions exposed as a Rovo MCP server (`rovo:mcp`), a UI Kit project page and issue panel, an issue-updated trigger that records when a person reverts an auto-applied change, and a daily scheduled sweep. Scopes: `read:jira-work`, `write:jira-work`, `storage:app`. It makes no external calls and uses no Forge LLM.

## Method and honest history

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

## Limits

- Priority has not earned autonomy on this data: "always Medium" is a strong baseline for Kafka.
- Duplicate recall on later-dated issues is low (1 of 6), and with 15 real duplicates in all, a single call moves the percentages a lot.
- Tally only links duplicates to issues already in the same Jira space.
- Scoring on live issues comes from what the team later does (keeps, accepts or reverts the change), which takes days to show.
- It needs Rovo. The project page works without Rovo, but nothing gets triaged.

## Next

- **Score other agents too,** such as Atlassian's own triage agent or another app's edits, on the same record. Already in place: the sealed chain, the scoring against baselines, and an issue-updated trigger that receives edits made by people and other apps. Still to build: working out which agent made an edit, and sealing it as that agent's call.
- **Let teams set their own bar** for each field.

## Develop

```
npm install
npm test
forge deploy -e development && forge install -e development
```
