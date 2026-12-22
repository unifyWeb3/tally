# Triage new issues as they arrive

Jira Automation can run Tally's agent on each new issue. An agent started by a flow may only read, so a second step,
which you add on purpose, seals its call and acts on it. That step uses the same code as chat: seal, check permission,
then link or suggest.

1. In your space, open **Space settings > Automation** and create a flow with the trigger **Work item created**.
2. Add **Use agent**, choose **Tally triage**, leave **Let this agent take actions** off, and paste the prompt below.
3. Add **Tally - seal and act on the agent's call**. Its two fields should read `{{issue.key}}` and `{{agentResponse}}`.
4. Enable the flow, then create an issue. The result is in the issue's **Tally call** panel, and the flow's audit log
   shows the three steps.

```
Triage only the new issue {{issue.key}} in this project. Do not wait for a reply: nobody is in this chat.
1. Call get-batch with the project key, which is the letters before the dash in {{issue.key}}. Find {{issue.key}} in the result and use only the evidence listed for it.
2. Decide its priority and whether it duplicates one of its evidence issues, by your usual rules.
3. Do not call submit-calls. The next step of this flow submits your call.
4. Reply with one JSON array and nothing else, in this form: [{"issueKey":"{{issue.key}}","priority":"Medium","duplicateOf":null,"confidence":0.5,"evidenceIds":["E1"],"reason":"One or two sentences citing evidence ids."}]
If {{issue.key}} is not in the batch, reply with [] only.
```

**Tested once,** on 22 December 2026, in a space where Tally had lost its duplicate permission. It left a suggestion, as
it should ([log](../evidence/automation-team-146.txt)). We haven't yet seen a flow link an issue by itself.
