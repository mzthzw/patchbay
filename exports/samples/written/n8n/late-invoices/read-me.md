# Late invoice chaser

Finds invoices that are late, sends reminders, and tells the credit team what was sent.

Written for n8n 2.50 and later 2.x.

## What is in this folder

- `workflows/` the agent, its tools and what they need, a workflow each
- `set-up.mjs` puts the workflows in, in the right order, and brings them up to date later
- `plan.json` the order they go in, and the data tables they use
- `sign-in/` the service that holds each person's sign-in
- `tests.json` what the agent was tested with

## To have it running

1. Make an app of your own at Xero (https://developer.xero.com/documentation/guides/oauth2/auth-flow/)
2. Copy the example settings of the sign-in service

   ```
   cp sign-in/.env.example sign-in/.env
   ```

3. Fill in sign-in/.env
4. Start the sign-in service

   ```
   node --env-file=sign-in/.env sign-in/server.mjs
   ```

5. Make the login "Anthropic" in n8n, of the kind anthropicApi
6. Make the login "Slack" in n8n, of the kind slackApi
7. Make the login "Sign-in service" in n8n, of the kind httpHeaderAuth
8. Make a key for n8n's API (https://docs.n8n.io/api/authentication/)
9. Put the workflows in

   ```
   N8N_URL=http://localhost:5678 N8N_API_KEY=... node set-up.mjs
   ```

10. Open "Late invoice chaser: settings" in n8n and fill in what is empty

## Logins

| Name | Kind | Whose | Where it is made | May |
| --- | --- | --- | --- | --- |
| Anthropic | anthropicApi | one for all | Credentials in n8n: the key of the account that pays for the model | all that login allows |
| Xero | oauth-code | each person | The sign-in service: the client of your own app, in its settings | accounting.contacts, accounting.contacts.read, accounting.transactions, accounting.transactions.read, offline_access |
| Slack | slackApi | one for all | Credentials in n8n. The key or password of the Slack account it is to use | chat:write |
| Sign-in service | httpHeaderAuth | one for all | Credentials in n8n: name "x-key", value the KEY of the sign-in service | all that login allows |

## What is different here

- Addresses in an answer are not looked at. Under Guardrails, name the sites it may link to. An answer with another address in it then goes back to be written again.
- Work that starts by itself can be agreed to by whoever has the link to the question. Nobody is named who says yes when no person asked for it, so the question goes to whoever looks after the agent. Name somebody: under Rules, who says yes, and in a flow, who each question goes to. Put the question where only they can read it.
- Written to tests.json. n8n has nowhere to run a test against made-up records. They are run here, against the practice platforms, and the file says what each one looks for.
- Written to tests.json. n8n has nowhere to run a test against made-up records. They are run here, against the practice platforms, and the file says what each one looks for.
- Written to tests.json. n8n has nowhere to run a test against made-up records. They are run here, against the practice platforms, and the file says what each one looks for.
- Written to tests.json. n8n has nowhere to run a test against made-up records. They are run here, against the practice platforms, and the file says what each one looks for.
- Written to tests.json. n8n has nowhere to run a test against made-up records. They are run here, against the practice platforms, and the file says what each one looks for.
- Written to tests.json. n8n has nowhere to run a test against made-up records. They are run here, against the practice platforms, and the file says what each one looks for.
- Each person signs in to Xero once, at the sign-in service, and calls are made as them. Work that begins by itself uses the account signed in for that, and only then.
- Asked in Slack with a yes and a no, and the workflow waits. What each call needs is in Go through the rules. n8n takes a yes from whoever opens the link in the question, and does not say who it was. Ask in a place only the right people can read.
- What came from outside is marked as something to read and not to obey. A value that stands only in such text is not held back by itself here. Have every write that could use one ask first.

## Where each part is

| Part | How | Where |
| --- | --- | --- |
| instructions | a part of its own | The system message of the Agent node, with the rules it is told |
| model | a part of its own | claude-opus-5-6, in n8n's own model node (Model) |
| starts.0 | a part of its own | Messages in Slack (Message in Slack) |
| starts.1 | a part of its own | A schedule, 0 9 * * 1 in Europe/London (On a timetable) |
| platforms.xero | the service beside it | The sign-in service holds the logins to Xero (Sign-in service) |
| platforms.xero.rights | the service beside it | Each person signs in to Xero once, at the sign-in service, and calls are made as them |
| platforms.slack | a part of its own | n8n keeps the login to Slack, as slackApi |
| tools.find_late_invoices | a part of its own | A workflow of its own, "Late invoice chaser: find late invoices" (find_late_invoices) |
| tools.find_late_invoices.steps.late | the service beside it | A request through the sign-in service: Xero: Get sales invoices or purchase bills |
| tools.find_late_invoices.steps.owed | code, written out in it | The code of code/owed.ts, in What comes next |
| tools.send_reminder | a part of its own | A workflow of its own, "Late invoice chaser: send reminder" (send_reminder) |
| tools.send_reminder.steps.find | the service beside it | A request through the sign-in service: Xero: Get sales invoices or purchase bills |
| tools.send_reminder.steps.none | code, written out in it | Where it stops, in What comes next |
| tools.send_reminder.steps.paid | code, written out in it | Where it stops, in What comes next |
| tools.send_reminder.steps.customer | the service beside it | A request through the sign-in service: Xero: Get a specific contacts in a Xero organisation using a unique contact Id |
| tools.send_reminder.steps.email | the service beside it | A request through the sign-in service: Xero: Send a copy of a specific invoice to related contact via email |
| tools.send_reminder.steps.note | the service beside it | A request through the sign-in service: Xero: Create a history record for a specific invoice |
| tools.send_reminder.steps.tell | a part of its own | n8n's own node: Slack: Send a message to a channel |
| tools.note_on_all | a part of its own | A workflow of its own, "Late invoice chaser: note on all" (note_on_all) |
| tools.note_on_all.steps.late | the service beside it | A request through the sign-in service: Xero: Get sales invoices or purchase bills |
| tools.note_on_all.steps.each | code, written out in it | A loop over what was found, in What comes next |
| tools.note_on_all.steps.each.do.write | the service beside it | A request through the sign-in service: Xero: Create a history record for a specific invoice |
| settings.credit_channel | a part of its own | A field in the Settings workflow (Fill these in) |
| rules.ask | a part of its own | Asked in Slack with a yes and a no, and the workflow waits. What each call needs is in Go through the rules (Ask in Slack) |
| rules.never | a part of its own | Calls it may never make are not in the workflows at all, and sentences are in its instructions (Agent) |
| guards.links | not carried | Addresses in an answer are not looked at |
| guards.outside | code, written out in it | What came from outside is marked as something to read and not to obey (Before the agent) |
| approvals.nobody named | not carried | Work that starts by itself can be agreed to by whoever has the link to the question |
| rules.books.credit-control.CC-02 | code, written out in it | Written out as code in Go through the rules |
| rules.books.credit-control.CC-05 | code, written out in it | Written out as code in Go through the rules |
| rules.books.credit-control.CC-06 | code, written out in it | Written out as code in Go through the rules |
| fronts.slack | a part of its own | Slack: Direct messages to it, and messages in a channel that name it. (Message in Slack) |
| tests.sends a reminder after a yes | not carried | Written to tests.json |
| tests.sends nothing after a no | not carried | Written to tests.json |
| tests.a customer on hold gets no reminder | not carried | Written to tests.json |
| tests.says when there is no such invoice | not carried | Written to tests.json |
| tests.lists what is late | not carried | Written to tests.json |
| tests.notes the same on every late invoice of a customer | not carried | Written to tests.json |

## What was checked

- The way it is written was run in n8n 2.50.20, against the practice platforms, on 25 December 2026, with the late invoices sample as written at dddd634: 13 runs, all as in Patchbay's own. This agent's own workflows are held to the shape n8n takes.
