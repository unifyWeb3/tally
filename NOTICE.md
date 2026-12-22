# Credits and licences

**Tally's own code and text** are under the [MIT License](LICENSE).

**Apache Kafka issues.** `src/data/` holds public issues from the Apache Kafka project's Jira
(<https://issues.apache.org/jira/projects/KAFKA>), written by Kafka's contributors. They are not ours and the MIT
License doesn't cover them.

- **What is included:** summary, description, type, priority, resolution, dates and duplicate links, plus each
  issue's original key. No reporter or assignee names.
- **What we changed:** issue keys and links in the text are replaced, code and log blocks are collapsed, long
  descriptions are cut, and Kafka's priorities are mapped to Jira's five standard names.
- **Where each one came from:** the original keys are in `src/data/answer-key.json` and `src/data/demo-backlog.json`.
  Put a key after `https://issues.apache.org/jira/browse/` to open the original.
- **Terms:** the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) says contributions submitted to
  Apache, including through its issue tracker, are under that licence. We read that as covering these issues. The
  Apache Software Foundation has not confirmed it to us.

Apache Kafka and Kafka are trademarks of The Apache Software Foundation. Jira and Rovo are trademarks of Atlassian.
Tally is not affiliated with or endorsed by either.

**Atlassian's `@forge/*` packages** are installed from npm, not copied here, and are under the
[Atlassian Developer Terms](https://developer.atlassian.com/platform/marketplace/atlassian-developer-terms/).
