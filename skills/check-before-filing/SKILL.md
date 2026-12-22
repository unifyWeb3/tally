---
name: check-before-filing
description: Check whether a bug is already in Jira before creating an issue for it. Use when the user asks to file, report, log or create a bug or ticket, or asks whether a problem is already known.
---

# Check before filing

Needs the Tally MCP server (tool `find-similar-issues`). Reading and creating Jira issues needs a Jira tool, such as Atlassian's own MCP server.

1. **Search.** Call `find-similar-issues` with the project key, a one-line summary of what fails, and the error text if there is any. Leave out passwords and customer data. Ask for the project key if you don't know it.
2. **Read the closest two or three.** Open them with your Jira tool. If you have none, use the summaries and say that you did not read the full issues.
3. **Compare the failure, not the wording.** The same component is not enough. Look for the same trigger, the same error and the same result. A high rank only means shared words.
4. **Show the person.** Give the issue key, its status, and one sentence on why it matches or doesn't. If one is closed, say so: the bug may have come back.
5. **Ask before writing.** Create an issue or add a comment only after the person chooses.
   - Same bug: offer to add the new details as a comment on the existing issue.
   - Related but different: offer to create a new issue that mentions it.
   - No match: offer to create a new issue. Say that no match was found, not that the bug is new.

`measured` in the result says how often this search had the real original in its top five, in blind tests on that project. Quote it if the person asks how far to trust the search. If it is `null`, it has not been tested there.

## Two more questions Tally can answer

- **"Why did Tally link this?"** Call `explain-call` with the issue key.
- **"May Tally act alone here?"** Call `check-permission` with the project key and `duplicates` or `priority`. The answer covers Tally only. It never gives you permission to change Jira.
