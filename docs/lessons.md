# Lessons from other agent builders

All pages were read on 2026-12-24. Pages were read through a tool that returns a summary of each page, so check the
page itself before repeating a figure.

How to read it:

- **Vendor** means the maker says so about its own product. It is not proof that it works. **Users** means people using
  it said so in public.
- *(search only)* means the point was seen in a web search summary and the page itself was not opened. Treat it as a lead.
- "Why it works" is this note's judgement, not the vendor's.
- **Has / part / lacks** is against `docs/design.md`. Some things the design does not say already have a shape in
  `src/server/api.ts` or `src/blueprint/types.ts` (marked "shape in code"). Shapes were read; whether they work was not
  checked, and other people were changing the code at the time.

OpenAI's Agent Builder and Evals: confirmed wound down. OpenAI's [deprecations page](https://developers.openai.com/api/docs/deprecations)
gives notice on 3 June 2026 and shutdown on 30 November 2026, with the Agents SDK, ChatGPT Workspace Agents and
Promptfoo named as places to go. One [forum post](https://community.openai.com/t/deprecation-notice-agent-builder/1382650/1.md)
from a user says moving their clients to a self-run back end would not pay.

## 1. Practices worth taking

### Testing and grading

| # | Practice | Who (vendor pages) | Page | Why it works | Patchbay |
|---|---|---|---|---|---|
| 1 | Write a first set of test cases from the agent's own description, instructions and knowledge. | Copilot Studio, Sierra | [Copilot](https://learn.microsoft.com/en-us/microsoft-copilot-studio/analytics-agent-evaluation-create), [Sierra](https://sierra.ai/blog/simulations-the-secret-behind-every-great-agent) | Nobody starts from an empty list. | Part (From documents and calls; "tests that show it works"). Missing: tests made from the blueprint itself, listed for a person to keep or drop. |
| 2 | Turn a conversation that happened into a test with one press. | ElevenLabs, Intercom, Copilot Studio | [ElevenLabs](https://elevenlabs.io/docs/agents-platform/customization/agent-testing), [Intercom](https://www.intercom.com/help/en/articles/15899411-fin-evals-explained) | The failures that matter are the ones already seen. | Part (Agents that work things out: a test from a real run when a tool is offered). Missing: any run, good or bad, into a test. |
| 3 | Let a simulated person with a character and a goal hold the whole conversation. | Retell, Sierra, Google | [Retell](https://docs.retellai.com/test/simulation-testing.md), [Google](https://developers.googleblog.com/en/agent-and-model-evaluations-in-gemini-enterprise-agent-platform-are-now-ga/) | Finds turns that fixed scripts never say. | Part (Guardrails attacks it). Missing: ordinary people in tests; the test shape in code has fixed lines. |
| 4 | Run each test several times and show a pass rate, not one tick. | ElevenLabs, Retell | [ElevenLabs](https://elevenlabs.io/docs/agents-platform/customization/agent-testing), [Retell](https://docs.retellai.com/test/simulation-testing.md) | A model that passes once may fail one time in five. | Lacks. |
| 5 | Let a test make a platform fail or answer slowly. | Google | [Google](https://developers.googleblog.com/en/agent-and-model-evaluations-in-gemini-enterprise-agent-platform-are-now-ga/) | Failure handling is untested otherwise. | Part (Practice platforms refuse as the real one does). Missing: asked-for failures and delay in a test. |
| 6 | Judge what it did: which call, with what values, how many times, or never. | ElevenLabs, Intercom, Rasa | [Intercom](https://www.intercom.com/help/en/articles/12599517-run-simulations-for-fin-procedures), [Rasa](https://rasa.com/docs/reference/testing/e2e/assertions.md) | Words can sound right while the record is wrong. | Has (Guardrails: counted on the calls; `Expect` in code). |
| 7 | Use exact checks where possible and a model judge only for wording, with its reason shown. | Retell, Retool | [Retell](https://docs.retellai.com/test/simulation-testing.md), [Retool](https://docs.retool.com/agents/concepts/evals) | Exact checks are free and steady. | Part (exact answer and record checks in code). Missing: a judged check with a reason. |
| 8 | Judge with a model from another maker than the one being judged. | Rasa | [Rasa](https://rasa.com/docs/reference/testing/e2e/assertions.md) | Its docs report that judges favour or disfavour their own kind. | Lacks. |
| 9 | Compare two test runs and mark each case that changed from pass to fail. | Copilot Studio | [Copilot](https://learn.microsoft.com/en-us/microsoft-copilot-studio/analytics-agent-evaluation-results) | The change in results is what a person needs to read. | Lacks. |
| 10 | Say that tests are out of date when the model or the agent has changed since they ran. | Copilot Studio, Intercom | [Copilot](https://learn.microsoft.com/en-us/microsoft-copilot-studio/analytics-agent-evaluation-results), [Intercom](https://www.intercom.com/help/en/articles/15899411-fin-evals-explained) | An old pass is not mistaken for a current one. | Lacks. Versions in code hold a test count only. |
| 11 | Find tests that a change has made wrong and offer to update or remove them. | Decagon | [Decagon](https://decagon.ai/blog/the-next-generation-of-simulations) | A suite full of stale failures gets ignored. | Lacks. |
| 12 | Make the test set a gate that a release must pass. | Sierra, ElevenLabs | [Sierra](https://sierra.ai/blog/simulations-the-secret-behind-every-great-agent), [ElevenLabs](https://elevenlabs.io/docs/agents-platform/customization/agent-testing) | Testing that can be skipped is skipped. | Part (`patchbay test`). Missing: `write` and going live held back by a failure. |
| 13 | Keep tests away from real records, and say so where they cannot. | Salesforce, Retell | [Salesforce](https://trailhead.salesforce.com/content/learn/modules/agentforce-agent-testing/trust-your-agents), [Retell](https://docs.retellai.com/test/simulation-testing.md) | Both warn their tests can write real data. | Has (Practice platforms; Live rules). Stronger than either. |
| 14 | Run a test as a named user with that user's rights. | Copilot Studio | [Copilot](https://learn.microsoft.com/en-us/microsoft-copilot-studio/analytics-agent-evaluation-create) | Catches "works for me, not for them". | Has (Signing in: whose rights; `Actor` in code). |
| 15 | Show, for each result, the steps, knowledge and tools behind the answer. | Copilot Studio | [Copilot](https://learn.microsoft.com/en-us/microsoft-copilot-studio/analytics-agent-evaluation-results) | A failure can be traced without guessing. | Has (`/runs/:id`; knowledge shows its source). |
| 16 | Let a subject expert view and run tests without being able to change the agent. | Copilot Studio | [Copilot](https://learn.microsoft.com/en-us/microsoft-copilot-studio/admin-share-bots) | The person who knows the right answer is often not the builder. | Lacks (Settings has people and groups; no such right is described). |

### Versions, release, working together

| # | Practice | Who (vendor pages) | Page | Why it works | Patchbay |
|---|---|---|---|---|---|
| 17 | Keep a version for every change, with who made it and what changed, and go back to any. | Decagon, Sierra, n8n, Dify | [Decagon](https://decagon.ai/blog/decagon-agent-versioning), [n8n](https://docs.n8n.io/build/manage-workflows/view-change-history.md) | Going back is the first thing wanted after a bad change. | Part ("versions" named on `/a/:agent`; shape in code). Missing from the design: what a version holds and how to go back. |
| 18 | Before going back, save what is there now, and keep named versions for good. | n8n | [n8n](https://docs.n8n.io/build/manage-workflows/view-change-history.md) | Undo cannot destroy work. | Part (shape in code shows what going back would change). |
| 19 | Stamp every run with the version it used. | Decagon, ServiceNow | [ServiceNow](https://www.servicenow.com/docs/r/intelligent-experiences/enable-ai-experiences/version-control.html) | A complaint can be tied to a change. | Has in code (`RunRow.version`); design says it for rules only. |
| 20 | Send a few percent to a new version, keep each person on the same one, and compare. | ElevenLabs, Retell | [ElevenLabs](https://elevenlabs.io/docs/eleven-agents/operate/experiments.md), [Retell](https://docs.retellai.com/deploy/ab-testing.md) | Harm from a bad change stays small. | Lacks. |
| 21 | Version everything the agent depends on together. | Counter-example: ElevenLabs | [ElevenLabs](https://elevenlabs.io/docs/eleven-agents/operate/versioning.md) | Its docs say tool edits reach every version, so going back does not undo them. | Part (one `agent.yaml`). Missing: rule books, knowledge and company settings pinned in a version. |
| 22 | Give each editor a private copy, then merge and show clashes. | Sierra, ElevenLabs | [Sierra](https://sierra.ai/blog/workspaces) | Nobody overwrites anybody. | Lacks. Files and git cover this for developers, not for the bench. |
| 23 | Refuse to save over someone else's newer change. | Copilot Studio | [Copilot](https://learn.microsoft.com/en-us/microsoft-copilot-studio/admin-share-bots) | The cheapest guard against lost work. | Part (changes are seen by each side; `revision` in code). The design does not say a stale save is refused. |
| 24 | Keep the agent as a folder of plain files that any coding agent can edit. | Sierra Unity (December 2026, early access) | [Sierra](https://sierra.ai/blog/unity) | Review, history and tools already exist for files. | Has (Blueprint; made to be driven by a coding agent). |
| 25 | Leave secrets out of anything exported. | Dify | [Dify](https://docs.dify.ai/en/use-dify/build/version-control.md) | A shared agent does not leak a key. | Has (Rules it holds to). |

### Watching, learning, knowledge

| # | Practice | Who | Page | Why it works | Patchbay |
|---|---|---|---|---|---|
| 26 | Treat "it ran" and "it did the job" as different, and check the record that should have changed. | Zapier's own study (vendor) | [Zapier](https://zapier.com/ai/workflow-index/after-the-build) | Its testers saw "completed" runs that had done nothing useful. | Has in code (`empty` run state); design silent. |
| 27 | Notice a start that should have come and did not, from outside the thing that starts. | Advice from n8n users | [n8n forum](https://community.n8n.io/t/schedule-trigger-silently-stops-firing-after-several-days-kubernetes-queue-mode/303072) | A run that never begins raises no error. | Part (`Missed` in code). The design has no watcher in the written-out project, which is where the agent runs. |
| 28 | Score a sample of live conversations with the same judges used in tests. | AWS, Salesforce | [Salesforce](https://www.salesforce.com/blog/agentforce-observability/), [AWS](https://aws.amazon.com/blogs/machine-learning/build-reliable-ai-agents-with-amazon-bedrock-agentcore-evaluations) *(page cut off)* | Quality drifts without a code change. | Lacks. |
| 29 | Rules that pick out some runs and put them in a review list or a test set. | LangSmith | [LangSmith](https://docs.langchain.com/langsmith/rules) | People read the few worth reading. | Lacks. |
| 30 | Let a reviewer answer set questions on a run, fix the output, and save it as the expected one. | LangSmith | [LangSmith](https://docs.langchain.com/langsmith/annotation-queues.md) | A correction is made once and used for good. | Lacks. |
| 31 | List the questions it could not answer and the reasons people took over, grouped by subject. | Zendesk, Google, Copilot Studio | [Zendesk](https://support.zendesk.com/hc/en-us/articles/6847708774554), [Google](https://developers.googleblog.com/en/agent-and-model-evaluations-in-gemini-enterprise-agent-platform-are-now-ga/) | Says what to write next. | Lacks. The knowledge build finds unreadable and disagreeing sources, not questions asked in use. |
| 32 | When unsure, ask a teammate, send their answer, and record what was missing. | Intercom (beta) | [Intercom](https://www.intercom.com/help/en/articles/16198358) | The customer is served now and the gap is closed later. | Lacks. |
| 33 | Propose a fix from failures, try it offline, have a person approve it, then give it a slice of live traffic. | Decagon | [Decagon](https://decagon.ai/blog/autopilot-experiments) | Self-improvement without unreviewed changes. | Part (suggestions applied only on a yes). Missing: from failures, and proof against the tests first. |

### Control, handover, approvals, cost, voice

| # | Practice | Who (vendor pages) | Page | Why it works | Patchbay |
|---|---|---|---|---|---|
| 34 | If a decision can be written as code, write it as code; keep the model for judgement. | Salesforce Agent Script | [Salesforce](https://architect.salesforce.com/docs/architect/fundamentals/guide/hybrid-reasoning-agentforce-builder-agent-script) | Same result every time, and no model cost. | Has (Rule books; Down to the call; Flows). |
| 35 | Give handover firm rules on known facts, apart from worded guidance, and admit that guidance can be ignored. | Intercom | [Intercom](https://www.intercom.com/help/en/articles/12396892-manage-fin-ai-agent-s-escalation-guidance-and-rules) | "Always hand over a complaint" holds. | Lacks. No handover in the design; the settings group `handover` exists in code with nothing in it. |
| 36 | Check access rules for ones that allow too much, too little, or can never apply. | AWS AgentCore | [AWS](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy.html) | A wrong rule is found before it matters. | Part (decision tables checked; wide sign-in rights reported in code). Missing for access settings. |
| 37 | Let a new rule only record what it would have stopped, before it stops anything. | AWS AgentCore *(search only)* | [AWS news](https://aws.amazon.com/blogs/aws/amazon-bedrock-agentcore-adds-quality-evaluations-and-policy-controls-for-deploying-trusted-ai-agents) | Tightening does not break working agents. | Lacks. |
| 38 | Let the approver correct the values before saying yes. | Dify, Zapier, Intercom | [Dify](https://docs.dify.ai/en/use-dify/nodes/human-input), [Zapier](https://help.zapier.com/hc/en-us/articles/38731463206029/) | Small errors do not send the whole job round again. | Part (`Waiting.form` in code). The design speaks of a yes only. |
| 39 | Say what happens when nobody answers: remind, then stop, carry on or hand over. | Dify, Zapier, Intercom | [Dify](https://docs.dify.ai/en/use-dify/nodes/human-input) | Nothing waits for ever unnoticed. | Part (Flows: waits of days, reminders). Missing: the end choice. |
| 40 | Hold the approval in the platform, not in the instructions. | Counter-example: Zapier Agents | [Zapier](https://help.zapier.com/hc/en-us/articles/41776074420493) | Its help page shows approval added as a sentence in the prompt. | Has (Down to the call: code holds it). |
| 41 | A spending limit that stops the agent, for each agent. | Gumloop (per agent on its top plan) | [Gumloop](https://docs.gumloop.com/core-concepts/credits.md) | A loop costs a known most. | Part (Settings: spend; `spend.perDay` in code). The design does not say it stops. |
| 42 | Show what each test check and run cost. | Relevance AI | [Relevance](https://relevanceai.com/changelog/test-and-validate-ai-agents-with-evals-enterprise-) | Cost is seen while it can still be changed. | Part (tokens per run in code). Missing for tests. |
| 43 | Test voice with a spoken caller and background noise, and check that required words were heard. | Retell | [Retell](https://docs.retellai.com/test/simulation-testing.md) | Typed tests cannot find mishearing or talking over. | Lacks. |

## 2. Known failures

"How often" counts what was seen in this reading only. It is not a measure of how common a thing is.

| Failure | Evidence (users unless marked) | How often | What prevents it in our design |
|---|---|---|---|
| No way back after a bad or unexplained change. | A Microsoft moderator told a user Copilot Studio had [no version restore](https://learn.microsoft.com/en-us/answers/questions/5894938/agent-no-longer-visible-in-ms-365-copilot) (May 2026). Botpress's [own docs](https://docs.botpress.com/studio/concepts/versions/) say reverting overwrites unsaved work and lost versions cannot be recovered. | 1 user case, 1 vendor warning | Files can be kept in git. The design does not promise it. |
| Work lost or reverted, mostly with several tabs or people. | [Retell forum](https://community.retellai.com/t/my-work-keeps-being-reverted/3155): two people, June 2026. Botpress Discord: [lost changes](https://discord.botpress.com/t/18857947/lost-bot-changes) and overwriting each other *(search only)*. | 2 products, about 4 people | Both sides see each other's changes. A stale save being refused is not stated. |
| Works in the test window, not where it is published. | [Copilot Studio Q&A](https://learn.microsoft.com/en-us/answers/questions/5922249/copilot-studio-agent-works-in-test-but-not-after-p) (June 2026, cleared after some days, cause unconfirmed). Vapi web against phone *(search only)*. | 1 opened, 2 seen | Partly: proof levels say what was tried where. No test runs through the real front end. |
| A scheduled or event start stops silently. | [n8n forum](https://community.n8n.io/t/schedule-trigger-silently-stops-firing-after-several-days-kubernetes-queue-mode/303072) (July 2026). More n8n and ServiceNow threads *(search only; ServiceNow refused the page)*. | Many thread titles, 1 opened | Not prevented once written out. |
| A run looks finished and did the wrong thing or nothing. | [Zapier's study](https://zapier.com/ai/workflow-index/after-the-build) (vendor, 60 workflows, 3 products, its own design): every product had such a failure. | 1 study | Partly: `empty` state in code; record checks in tests, not in live runs. |
| The builder adds rules nobody asked for and does not say so. | Same [study](https://zapier.com/ai/workflow-index/after-the-build): five ChatGPT agents failed their first check this way. | 1 study | Not prevented. Our builder is a coding agent. |
| A source changes shape and the agent carries on without saying. | Same study: the Claude and ChatGPT agents told nobody; most Zaps stopped. | 1 study | Partly: differences from the description are kept when tested. Not stated for live running. |
| The model skips a tool and makes up the result. | [n8n forum](https://community.n8n.io/t/third-run-of-ai-agent-skips-tool-and-returns-made-up-response/98493): two users, no fix recorded. More threads *(search only)*. | About 8 thread titles, 1 opened | Partly: tests and logs show calls. Nothing checks a live answer against the calls made. |
| The AI helper says it fixed something that is still broken. | [n8n forum](https://community.n8n.io/t/my-ai-workflow-builder-keeps-saying-it-fixed-my-workflow-but-its-still-not-working/) (June 2026). | 1 thread | Partly: tests exist. A fix should be shown with the test that failed and now passes. |
| "Resolved" is counted, and billed, when the person was not helped. | [Intercom community](https://community.intercom.com/ask-the-intercom-team-about-fin-54/fin-s-flawed-assumed-resolved-pricing-design-8929) (2025, about 4 people agreeing). Intercom's [definition](https://www.intercom.com/help/en/articles/8205718-fin-ai-agent-resolutions) counts a customer who leaves without asking more. | 1 long thread, more seen *(search only)* | No billing. We should not count silence as success either. |
| Handover makes the person say it all again, or comes too late. | [Zendesk](https://www.zendesk.com/blog/ai/workflow-automation/why-ai-customer-service-automation-fails/) (vendor, about such tools in general). | 1 vendor article | Nothing: handover is not designed. |
| Answers not found in the knowledge, or invented. | Botpress Discord, e.g. [one thread](https://discord.botpress.com/t/13545149/bot-pulling-information-that-does-not-even-exist-in-knowledg) *(search only, older)*. | Several titles | Partly: sources shown, knowledge tests. |
| Cost is high and hard to predict. | [G2 article](https://learn.g2.com/what-buyers-really-think-about-ai-agent-builders?hsLang=en): pricing complaints in 33% of 685+ reviews over three months to March 2026, unpredictability in 30% of those. [Trustpilot, Lindy](https://www.trustpilot.com/review/lindy.ai): 2 recent reviews. | The most repeated | Partly: own model, own host. No stated stop. |
| Hard first hours. | Same G2 article: learning curve in 27% of reviews. [One writer](https://every.to/also-true-for-humans/the-best-ai-agent-builder-is-trapped-inside-microsoft) spent hours on Microsoft licences and sign-up (August 2026). | Second most repeated in G2 | Good: no login needed, guide, "you decide". Needing a coding agent and a terminal is our own version of this barrier. |
| A template does not work as sold. | [n8n forum](https://community.n8n.io/t/templates-worthy-do-they-even-work-as-stated-by-their-creators/172954): a paid template, no reply. | 1 thread | The range is scored. Library jobs are words, not finished agents; say which have been built and passed. |
| Work depends on one person's sign-in. | [n8n forum](https://community.n8n.io/t/feedback-feature-requests-for-better-team-development-in-n8n/297495). | 1 thread | Partly: each signs in as themselves; scheduled work uses one account. What happens when its owner leaves is not said. |
| The vendor withdraws the product. | [OpenAI deprecations](https://developers.openai.com/api/docs/deprecations) (vendor). | 1 | Prevented: the written project depends on nothing of ours. |

Voice: latency, interrupting and numbers read back wrongly came up for Vapi *(search only; its forum pages now redirect
and were not read)*. Nothing in the design tests for them.

## 3. The ten most valuable things we lack

Best first. Sizes are rough.

| # | What a person would see and do | Part of the design | Size |
|---|---|---|---|
| 1 | **Handover.** Say when it must hand over and to whom. The person gets a summary, what was already done and the conversation, can take over or answer for it to send, and sees what happens if nobody replies. (32, 35) | Runtime, Front ends, new Handover part | Large |
| 2 | **Any run into a test.** On `/runs/:id`, press "Make a test", say what should have happened, and it joins the set, with personal details replaced. (2) | The application; Blueprint tests | Small |
| 3 | **What was added without being asked.** After the coding agent builds, a list of rules, limits and defaults that came from no sentence or file of yours, each to keep or drop. (Zapier study) | The guide; From documents and calls | Small |
| 4 | **A watcher that goes with the agent.** The written-out project tells a named person when a run failed, did nothing, asked and was never answered, or never started, and says how it knows. (26, 27) | Runtime, Hosts | Middle |
| 5 | **Versions, going back, a few first.** See each change in words, go back with rules and knowledge included, or give a new version to some people and compare before all get it. (17, 20, 21) | The application, Runtime | Large |
| 6 | **Tests you can trust after a change.** Pass rates over several runs, newly failing cases marked, a note when the model changed or a test is stale, and release held while one fails. A fix to a failing test is shown as a change to approve, never made quietly. (4, 9 to 12) | Practice platforms, Commands | Middle |
| 7 | **Practice people.** Pick "a caller in a hurry" or "a stranger asking about another customer", give a goal, watch the conversations, and have platforms fail or stall. (3, 5) | Practice platforms, Guardrails | Middle |
| 8 | **What it could not do.** A weekly list on the agent's page of unanswered questions, takeovers and corrections, grouped, each with a proposed fix that is run against the tests before it is offered. (30, 31, 33) | The application, Knowledge bases | Large |
| 9 | **A limit that stops it.** Set a most per day and per run; at the limit it stops, says so, and tells someone. Each run and test shows its tokens. (41, 42) | Settings, Runtime | Small |
| 10 | **Two people at once.** A save over a newer change is refused, both changes are shown, and a tester can run tests without edit rights. (16, 23) | The application, Settings | Middle |

Close behind: voice tests with a spoken caller (43), and record-only mode for new rules (37).

## 4. What none of them does well that a small open tool could

"None" means no page read here showed it. It does not prove that no product has it.

- **Build and test with no login and no licence.** The others that simulate mostly need mocks set up tool by tool inside
  a paid account. We have a stand-in for each platform from its description.
- **Say what changed outside, and take it back.** Going back a version restores settings, not records. A list per
  version of what it wrote, with the undo call where one exists, is already shaped in our code.
- **Watching that stays with the agent.** Hosted watching ends when you leave the host. Ours could be files in the
  written-out project.
- **Own the whole thing.** Sierra lets files be edited anywhere but the agent still runs on Sierra. Ours runs where the
  person puts it.
- **Honest counting.** Count work done and checked, not conversations that went quiet.
- **Show what the builder made up.** List every rule or default with where it came from.
- **One proof level for each call.** Say plainly whether a call was only described, practised, or tried on the account.

## Not read

ServiceNow community pages (refused), Botpress Discord (too many requests), Salesforce Help's Testing Center article
(did not load), Vapi forum threads (redirect). Little or nothing was learned here about Ada, Glean, StackAI, Vellum,
Flowise, Make, or Workday's builder; they are left out rather than filled from memory.
