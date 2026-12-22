# The practice run

Tally can also practise on 60 seeded Apache Kafka issues. Practice never unlocks anything on your own issues. This page keeps the full results and history of that run.

## Results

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

The full record is in [`evidence/tl2-v3-track-record.txt`](../evidence/tl2-v3-track-record.txt).

## How it was made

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
