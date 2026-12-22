# Ask Tally from another AI tool (Atlassian MCP)

Tally's MCP server lets an AI client outside Atlassian, such as a coding assistant, use what Tally knows. Every tool is
read-only on purpose: an outside client can't use up the blind test, add to the record or change Jira.

| Tool | The question it answers | Code |
| --- | --- | --- |
| `find-similar-issues` | "Is this bug already reported?" Before filing, get up to five existing issues with the words they share. | [`findSimilar.js`](../src/actions/findSimilar.js) |
| `explain-call` | "Why did Tally link this?" What it said, the evidence it cited, what people did next. | [`explainCall.js`](../src/actions/explainCall.js) |
| `check-permission` | "May Tally act alone here?" For one field, with the numbers behind the answer. | [`checkPermission.js`](../src/actions/checkPermission.js) |
| `get-record` | "How is Tally doing in this project?" The whole track record, losses included. | [`getRecord.js`](../src/actions/getRecord.js) |

**How good is the search?** In the recorded blind test in TEAM, 13 closed issues were real duplicates. The original was
in the top five for 11 of them, and first for 9. That is one test on public issues, using the text of real reports, not
a developer's rough draft. It is recomputed from the sealed records by [a test](../test/mcp.test.js), and the tool
returns the same count for your own project.

**What it may see.** Both lookup tools search or open issues as the person asking, so Jira's own permissions apply.
Drafts are not stored or logged. The triage agent can't use those two tools, so it can't look up a blind-test answer that way.

## Turn it on

1. A site admin opens **Atlassian Administration > Apps > Sites > (your site) > Connected apps > Tally > Tools** and turns
   on access for MCP-compatible apps. It is off by default.
2. Add the server to your client. In Claude Code:
   ```
   claude mcp add --transport http tally https://mcp.atlassian.com/forge/2d507bac-1604-4a41-b0bb-27d8ec5c1a71
   ```
3. Sign in and choose the site when asked (in Claude Code, `/mcp`).
4. Ask, with your own project key: "Has anyone reported this in project DEMO: our JUnit settings are overridden after adding the Kafka test jar?" The demo team has a match.

## The skill file

[`skills/check-before-filing/SKILL.md`](../skills/check-before-filing/SKILL.md) teaches an AI client the routine: search,
read the closest matches, compare the failure and not the wording, show the person, and ask before creating anything.
For Claude Code, copy the `check-before-filing` folder into `.claude/skills/` in your project.

## Tested

On 22 December 2026 all four tools answered Claude Code, a client outside Atlassian, on our own test site
([log](../evidence/mcp-four-tools.txt)). An unknown project, an unknown issue and a wrong field each got a clear error.
With the skill loaded, the client was asked to file a bug that already existed: it searched first, named the existing
issue and asked before creating anything. That client had no tool for creating issues, so the test shows what it said,
not that it held back. We haven't tried other clients.
