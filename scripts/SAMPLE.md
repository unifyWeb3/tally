# Tally sample: KAFKA from Apache Software Foundation Jira

Fetched 2026-12-20T23:24:09+00:00 from https://issues.apache.org/jira by `scripts/build_sample.py`. Bundle size 238 KB.

- Test set: 60 issues. 45 created 2026-07-01 to 2026-10-15 with a final maintainer priority; 15 created 2025-10-01 to 2026-10-15, resolved Duplicate with a Duplicate link to an earlier issue (window widened: only 6 such issues exist in 2026-07-01..2026-10-15).
- History set: 212 earlier issues (from 2025-01-01), including all 13 duplicate targets, with real priority, status and resolution.
- Priority mapping: Blocker→Highest, Critical→High, Major→Medium, Minor→Low, Trivial→Lowest.
- Test priorities: {'Low': 20, 'Medium': 31, 'Highest': 2, 'High': 5, 'Lowest': 2}. Base rate: always 'Medium' is exact on 31/60 (52%) and within one level on 56/60 (93%).
- Duplicate base rate: 15/60 (25%) of test issues are duplicates.
- Imported text: issue keys and URLs replaced, code and log blocks collapsed, descriptions cut to 1,500 characters. Original keys appear only in `src/data/answer-key.json`, which the app reads only after a call is sealed.

## Duplicates in the test set (maintainers' decisions)

- [KAFKA-20053](https://issues.apache.org/jira/browse/KAFKA-20053) duplicates [KAFKA-15143](https://issues.apache.org/jira/browse/KAFKA-15143)
- [KAFKA-20250](https://issues.apache.org/jira/browse/KAFKA-20250) duplicates [KAFKA-19752](https://issues.apache.org/jira/browse/KAFKA-19752)
- [KAFKA-20274](https://issues.apache.org/jira/browse/KAFKA-20274) duplicates [KAFKA-19881](https://issues.apache.org/jira/browse/KAFKA-19881)
- [KAFKA-20358](https://issues.apache.org/jira/browse/KAFKA-20358) duplicates [KAFKA-6686](https://issues.apache.org/jira/browse/KAFKA-6686)
- [KAFKA-20414](https://issues.apache.org/jira/browse/KAFKA-20414) duplicates [KAFKA-20197](https://issues.apache.org/jira/browse/KAFKA-20197)
- [KAFKA-20509](https://issues.apache.org/jira/browse/KAFKA-20509) duplicates [KAFKA-20369](https://issues.apache.org/jira/browse/KAFKA-20369)
- [KAFKA-20510](https://issues.apache.org/jira/browse/KAFKA-20510) duplicates [KAFKA-20369](https://issues.apache.org/jira/browse/KAFKA-20369)
- [KAFKA-20547](https://issues.apache.org/jira/browse/KAFKA-20547) duplicates [KAFKA-17754](https://issues.apache.org/jira/browse/KAFKA-17754)
- [KAFKA-20600](https://issues.apache.org/jira/browse/KAFKA-20600) duplicates [KAFKA-18998](https://issues.apache.org/jira/browse/KAFKA-18998)
- [KAFKA-20935](https://issues.apache.org/jira/browse/KAFKA-20935) duplicates [KAFKA-20842](https://issues.apache.org/jira/browse/KAFKA-20842)
- [KAFKA-20937](https://issues.apache.org/jira/browse/KAFKA-20937) duplicates [KAFKA-20936](https://issues.apache.org/jira/browse/KAFKA-20936)
- [KAFKA-20957](https://issues.apache.org/jira/browse/KAFKA-20957) duplicates [KAFKA-20791](https://issues.apache.org/jira/browse/KAFKA-20791)
- [KAFKA-21032](https://issues.apache.org/jira/browse/KAFKA-21032) duplicates [KAFKA-20936](https://issues.apache.org/jira/browse/KAFKA-20936)
- [KAFKA-21079](https://issues.apache.org/jira/browse/KAFKA-21079) duplicates [KAFKA-20721](https://issues.apache.org/jira/browse/KAFKA-20721)
- [KAFKA-21080](https://issues.apache.org/jira/browse/KAFKA-21080) duplicates [KAFKA-19960](https://issues.apache.org/jira/browse/KAFKA-19960)

## Source query

`project=KAFKA AND created>='2026-07-01' AND created<='2026-10-15'` and `project=KAFKA AND created>='2025-01-01' AND created<'2026-07-01'`
