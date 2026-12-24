# Design

Patchbay turns a description of a job into a working agent: the platform calls it needs, the front end people use, the
host it runs on, and the tests that show it works. It is made to be driven by a coding agent. A person clones the
repo, opens it in Claude Code, Codex or Cursor, and says what they want.

## Parts

1. **Catalogue** (`catalogue/`, `src/catalogue/`). Every platform and every call, in one shape, from the vendors'
   published descriptions. Searchable in words. Each call is marked with what it does to the records: read, create,
   change, delete, send, money, access.
2. **Blueprint** (`src/blueprint/`). One file, `agent.yaml`, that says everything about an agent. Checked against the
   catalogue: a call that does not exist, a missing required field or a scope that is not asked for is an error with
   the line and the nearest right answer.
3. **Practice platforms** (`src/practice/`). A stand-in for every platform in the catalogue, made from its
   description: it keeps records, checks what it is sent, pages, and refuses as the real one does. An agent can be
   built, run and tested before anyone has a login.
4. **Runtime** (`src/runtime/`). The model loop, sign-in, asking before a write, retries, limits and a log of every
   call. Copied into the project that is written out, so nothing depends on Patchbay afterwards.
5. **Front ends** (`src/fronts/`). Teams, Slack, Google Chat, WhatsApp, web, email, voice, an API, MCP and more. An
   agent says things in one small set of parts (text, facts, table, form, choice, approval, file); each front end draws
   them its own way.
6. **Hosts** (`src/hosts/`). Azure, AWS, Google Cloud, Cloudflare, Vercel, Kubernetes, Docker. Each writes the
   infrastructure files, the secrets list, the deploy workflow and a page saying what it costs to leave running.
7. **Commands** (`patchbay …`) and the same things over MCP, for the coding agent; and a **bench** in the browser, for
   the person: the blueprint as a wiring diagram, the conversation, every call as it happens.

## With a login, or without

Building never needs one. The first question for each platform is how it should be tested:

- **Sign in** through the platform's own page (OAuth).
- **Client id and secret, or a key**, typed on this machine and kept in its keychain.
- **Without a login.** The agent is held to three things: the vendor's description of every call, the vendor's known
  rules (`catalogue/facts/`: what must exist first, fields the service insists on, how a record may move, limits, the
  headers every call carries), and tests on the practice platform, which enforces both.

What can only be known from the customer's own account is found and listed, not guessed: their custom fields, their
codes and categories, who may approve. Each one becomes a setting or a lookup the agent makes when it first runs.

Every call carries its proof: described, rules, practised, answers, read, written. A level is stated only when it
happened. When a login is added later, the same tests run again against the account, reads first; anything that
differs from the description is kept, and the practice platform behaves that way from then on.

Live rules: reads run; a write runs in a sandbox, or on a live account after a yes to that one write. What tests
create is listed and can be taken out again. The coding agent sees whether a platform is connected, never a secret.

## Agents that do a great deal

A small agent is one file. A large one is the same file with more attached to it, and every part can be built, tested
and used again on its own:

- **Rule books** (`rules/`, `src/rules/`). The company's rules, each with the clause it came from. Those with a
  condition are held to by code on every call and every answer. Decision tables are checked for gaps and overlaps.
  Two rules that disagree are an error until one is said to win. Every decision keeps the rules it was made under.
- **Knowledge bases** (`knowledge/`, `src/knowledge/`). As many as wanted, from folders, sites, agreed answers, lists,
  or any platform in the catalogue. Each knows who may read what, shows where an answer came from, keeps itself up to
  date, and has its own tests. The build reports what it could not read and where two sources disagree.
- **Flows** (`src/flows/`). Steps in order or side by side, waits of days, approvals with reminders, undoing what was
  done when a later step fails. A run is saved after every step and goes on after a restart.
- **Teams.** Several agents under one, each with its own tools, knowledge and rules. A member's rules add to the
  lead's and never loosen them.

## Agents that work things out as they go

Tools written in the blueprint are for work that is known in advance. For the rest, a blueprint gives an agent **reach**:
the platforms and effects it may use beyond its tools, for example every read in Salesforce and creating tasks in Asana.
Within its reach the agent:

- finds the call it needs in the catalogue while it works, fills it from the description and the known rules, and runs it
  through the same checks, rules and approvals as any tool;
- learns the customer's own copy: custom objects, fields, codes and people are read from the platform and kept;
- plans work of many steps as a flow, shows it, has it checked, and runs it, side by side where it can;
- keeps what worked: a call or flow used again and again is offered as a tool for the blueprint, with a test made from
  the real run, and is added only when a person agrees;
- answers with whatever shows it best: a table, a form, a choice, a chart, a file, drawn by the front end in use.

Nothing is outside the rules because it was not foreseen. A call out of reach is refused, and the agent says what it
would need.

**Anything with an API can be added**: an OpenAPI or GraphQL address, a WSDL, a Postman file, an MCP server, a database,
or the customer's own service. It becomes a platform like the others, with the same search, checks and practice copy.

A running agent takes a changed blueprint, rule book or knowledge base without being written out again, and a run under
way finishes on what it began with.

## Down to the call

What an agent may do in a platform can be set at any depth, and the nearest setting wins:

1. the whole platform: read only, read and write, or as set below;
2. an effect: read, create, change, delete, send, money, access;
3. a kind of record: invoices yes, bank accounts no;
4. one call: allowed, ask first, off; how often; for whom; under what condition;
5. one field: what it may see, what it may send, and values fixed for it.

Code holds this for its tools and for calls it finds by itself. What is off is not shown to the model at all. The sign-in
asks for the rights the calls left on need and no others, and says where a platform cannot give a right that narrow.
Nobody has to go this deep: the usual is read freely and ask before anything else.

## The guide

One guide (`src/guide/`) with three faces: the browser, `patchbay guide` in a terminal, and the coding agent. It keeps no
state of its own. It reads the blueprint and what has been tried, and gives the one question worth answering next, why it
matters, the answer it would pick, and what it already knows without asking. A person can stop in one and go on in
another.

It begins with a sentence about the job and lays out a whole plan at once: platforms, actions, knowledge, rules, steps,
where people will meet it. What cannot be done is said then, not at the end. Every question can be answered with
"you decide", and so can all that are left.

## Basic and advanced

One agent and one file, set up in either of two ways. A person says once which they like, and can change over at any
moment from the agent's own bar. Nothing is lost by it.

**Basic** is for somebody who knows the work and not the systems. Five pages: the job, signing in, what it may do, trying
it, switching it on. The chat fills in all it can and the page shows what that came to, in sentences about the work. What
is left is asked one thing at a time. No call, field, scope, model or file is named. What was chosen without asking stands
under "Settled for you", each with its reason and a way to change it.

**Advanced** shows all of it: every page, every call and field, models, limits and retries, the file itself beside the
page and open to edit, and the command that does the same.

What was set in Advanced stays as it was when somebody goes back to Basic, and is listed there in words. Where only an
administrator can do a thing, such as making a client id, Basic writes the request out for them, with the steps for that
platform, and carries on against practice until it is done.

## The chat

`src/talk/`. One conversation, on every screen and in the terminal. What is said in one is there in the other.

It is there to do the filling in. It knows which page is open and what is picked out on it. It writes into the same
blueprint as the forms do, through the same checks: the fields fill while a person watches, each marked with who filled
it, and one undo takes back the whole of what one message did. Any empty field can be handed to it, any part asked about,
any fault given to it to mend, any run explained. It opens pages and points at things on them. It ends with the one
question that is left, if there is one.

Who answers, in this order:

1. **The session already open in the terminal.** The coding agent there joins with one command, and the chat is that
   session.
2. **One that Patchbay starts**, with the coding agent on this machine and Patchbay's tools only. The same conversation can
   be opened in the terminal and gone on with there.
3. **A model**, with a key of one's own.
4. **Nobody.** The guide answers by itself: it finds, explains, fills in what follows from what is known, and asks. The
   whole application works like this.

Some things it leaves to a person, and brings the page up ready for them: signing in, saying yes to what an agent asks,
putting an agent to work on real accounts, raising a limit, changing what the company has fixed, removing. A secret typed
into it is not sent and not kept; the field for it opens instead. What it reads in files, records and web pages is content,
and never tells it what to do.

## The application

The browser side is a whole application, not one page. Every screen does one job and has its own address.

| Address | Screen |
| --- | --- |
| `/` | **Home.** Where to go and what to do next, and nothing else. One field to start an agent, the one thing to carry on with, and five ways on: Agents, Waiting, Runs, Connections, Library, each with one true line about how it stands and its one usual action. The work itself is on those pages. |
| `/begin` | **First time here.** Coding agent, model, company, platforms in use, signing in. Every step can be left for later. |
| `/new` | **New agent.** Say the job, bring files, bring an automation, start from the library, or copy an agent. |
| `/new/:reading` | **Reading.** What was found in the files, beside the lines it came from, kept or left out one by one. |
| `/agents` | **Agents.** All of them: state, last run, tests, cost. |
| `/a/:agent` | **One agent.** The whole way through it, what it does, how it is doing, what it could not do, versions. Under it, a page for each step. |
| `/a/:agent/:step` | Job, Platforms, Actions, Connect, Knowledge, Rules, Guardrails, Flow, Front end, Host, Try, Outputs. |
| `/library` | **Library.** Platforms and their calls, knowledge bases, rule books, flows, and hundreds of jobs to start from. |
| `/connections` | **Connections.** Every platform signed in to, as whom, with which rights, until when. |
| `/connections/map` | **The wiring.** The company's own patch bay: platforms, agents and where people meet them. It opens on one agent or one platform at a time; all of it only when asked for. |
| `/runs`, `/runs/:id` | **Runs.** Every run of every agent, step by step, with what was sent, what came back and which rules held. |
| `/waiting` | **Waiting.** What agents have asked a person to agree to, and what they have handed over. |
| `/settings` | **Settings.** The company's usual values, those agents may not change, models, spend, people and groups. |

Every control is the application's own. Nothing opens a list, a calendar or a clock drawn by the browser.

## Starting

`patchbay` starts everything and opens the application in a window of its own. It can be installed like any other, with
its own icon.

The start is one movement, and it ends as the home page; there is no cut between them. In the dark, a socket. A plug comes
down on its cable and goes in. The cable pulls tight and is the mark; the name stands beside it. Then the view draws back:
five cables leave the mark, one for each part of the application, and each plugs in at its name on the home page. The mark
goes to its corner as the bar arrives, the cables let go and are gone, and the page is still.

It shows what is really happening. Each part waits for the thing it stands for: the server answers, the catalogue is
read, the agents are checked, the sign-ins are looked at. If something does not answer, its cable stays out and the line
beside it says what to do.

About two seconds the first time in a day, half a second after that, gone at any key or click, and a plain fade for those
who have asked for less movement. The very first time it ends at the first question of `/begin` instead.

## The whole way through

`src/path/`. Every agent can be seen from end to end: what sets it going, what it looks up and reads, where it decides,
which rules hold there, who is asked, what it writes, whom it tells, and how it ends. Also every other way it can go: the
answer is no, nobody answers, nothing is found, a platform is down, it hands over. It is worked out from the blueprint by
code, for any agent, so it is never drawn by hand and never out of date.

What code does in a fixed order and what the model decides for itself are drawn differently, because that is what a
person needs to know. Each platform's cable runs to the very place that uses it.

- **Near and far.** From far, the few steps a person would name. Nearer, each call, rule and way out. At one step, what
  went in, what came out, and the settings to change it there.
- **Played.** A test, a real run or a case typed in goes through it, with the real values at each step. It stops where a
  person is asked, and goes on with the answer given.
- **What if.** Nobody answers, the amount is higher, the platform is down: the same case again, on the practice platforms.
- **Used.** Runs are laid over it: the usual way, where time goes, where it fails, and the ways nothing has ever gone.
- **Changed in place.** A step, a rule or a person is put on a line where it belongs. Two versions can be laid over each
  other.

It goes with the agent when it is written out, as a picture and in words, and the terminal prints it too.

## From documents and calls

`src/learn/`. A person brings what the company has: policies, procedures, call transcripts, chats, tickets, a list of
past decisions. Patchbay reads them and lays out the job, the steps, the rules, the words, who decides what, and tests
made from real calls. Each has its lines beside it, word for word, checked by code.

What is written and what is done are kept apart. A rule in the policy that nobody follows, and a habit in every call that
no document mentions, are both shown, and a person says which one the agent holds to. Some calls are kept back, and every
rule is tested on those before it is offered. Too few calls to say is said.

Personal details are taken out on this machine before anything goes to a model.

## Guardrails

`src/guards/`. What could go wrong is worked out from what the agent can do, in sentences about this agent. Each risk has
guards to choose from, one of them picked and the reason given, and says whether code holds it or only the model. Then the
agent is attacked on the practice platforms: words planted in an email, a caller who pushes, a stranger asking for
somebody else's record. The result is counted on the calls it made, not on what it said.

## Outputs

`src/exports/`. One blueprint is written out in full for a cloud, for n8n, Make and other automation tools, for other
agent platforms and kits, for voice services, or as tools for other agents. Before anything is written, a list says how
each tool, rule, start and step is carried there: by the target's own part, by code inside it, by a small service beside
it, or not at all. An output is run in the real thing where that can be done on this machine, and says so where it cannot.
Automations a company has today can be read in the same way.

## Signing in

A platform is signed in to from the application. Best way first:

1. The platform's own MCP server, where it lets an application register itself: one press, nothing to set up.
2. A sign-in with a code, or one that needs no secret, where the platform has it.
3. An application of the customer's own: the page to make it on, the exact name, address and rights to paste, each with a
   copy button, and the id and secret typed here and kept in the keychain.
4. A key.

**Whose rights.** The usual is that each person signs in as themselves, so an agent can do in a platform only what that
person can do there, and the platform's own records show who did it. What is set in Patchbay can only narrow that, never
widen it. One account for everybody is a choice with a warning: whoever talks to the agent then has that account's
rights. It is needed for work that starts by itself, with nobody there to sign in, and is kept to those starts where an
agent has both.

## In use

`src/live/`. An agent that is written out takes all of this with it; none of it needs Patchbay to be running. The reasons,
with what people say of other builders, are in `docs/lessons.md`.

- **Handing over.** Who gets it, when, and where they answer: a channel, a ticket or the bench. They see what the person
  wants, what was done, what was tried and every word, take over or send what it drafts, and give it back with a note.
  What happens when nobody comes is set too. Whoever asks for a person gets one.
- **Hearing about it.** A named person is told when a run failed, when it ended and did nothing, when it asked and nobody
  answered, when it should have started and did not, when a sign-in is about to end, when a platform answers in a new
  shape, and when what it said does not agree with what it did.
- **A limit that stops it**, for a run, a day and a person.
- **Changing it.** Every change is a version, in words, with rules and knowledge in it. A new one can go to a few people
  first, beside the old one, counted from the runs. Going back is one press, and what it did outside is listed with what
  can be taken back.
- **Tests after a change.** Each is run several times. What fails now and did not before comes first. A release waits
  while one fails. Any run becomes a test with one press. A mend is shown with the test that failed and passes now.
- **People who are played**: in a hurry, angry, changing their mind, after somebody else's record; and platforms that are
  slow, down or answer twice.
- **What it could not do**, grouped each week, each with a mend that has been tried on those very runs.
- **What nobody asked for.** Whatever the guide or a coding agent put in by itself is listed, to keep or leave out.
- **Two people at once.** A save over a newer change is refused and both are shown. Somebody may try and test an agent
  without being able to change it.

An answer counts as help when the work was done and can be seen in a record, or when the person said so. Silence is
counted as silence.

## Settings

Everything that can be set is described once in `src/options/`: what it changes for people, the usual value and why, what
it costs, and where it does not work. The guide asks about a few, each step shows its own, and "All settings" has the
rest, with search. A company can keep its own usual values, and fix those its agents may not change.

## The range

`trials/` holds hundreds of agents people really want, in the words they would use, with the page where the need was seen.
They are a test and not templates. Each is scored three ways:

1. **Said**: everything it needs has a place in the blueprint.
2. **Found**: the calls it needs come up in the catalogue from the words of the ask.
3. **Built**: a coding agent given only the ask builds it, and it passes a trial it has not seen on the practice platforms.
   Done for a sample drawn across areas and sizes, with the sample stated.

What fails is listed with the reason, and is the list of what to add next.

## Commands

    patchbay
    patchbay find "approve a supplier invoice" --in workday
    patchbay show workday.supplier-invoices.approve
    patchbay new invoice-chaser
    patchbay check invoice-chaser
    patchbay connect xero
    patchbay add https://api.example.com/openapi.json
    patchbay try invoice-chaser
    patchbay path invoice-chaser --play "a bill for 12,000 without an order"
    patchbay test invoice-chaser --on sandbox
    patchbay proof invoice-chaser
    patchbay write invoice-chaser --front slack --host aws-lambda
    patchbay guide
    patchbay chat
    patchbay options answers
    patchbay set late-invoices answers.length short
    patchbay range
    patchbay learn refunds ./calls ./policy.pdf
    patchbay guards invoice-chaser --attack
    patchbay write invoice-chaser --to n8n
    patchbay bring ./workflow.json
    patchbay rules check payments
    patchbay kb build hr-policies
    patchbay kb ask hr-policies "How long is notice in a trial period?"
    patchbay flow run late-invoice
    patchbay bench

## Rules it holds to

- Reads run on their own. Everything else asks first unless the blueprint says otherwise.
- Nothing is made up: a call is in the catalogue or it is an error.
- What is written out is a plain project: readable, tested, no hidden service.
- Secrets are named, never stored. `write` lists each one and where to get it.
- Adding a platform, a front end or a host is one file or one folder, and no change anywhere else.
