---
name: build-an-agent
description: Turn what somebody asks for into a finished Patchbay agent (agents/<name>/agent.yaml) that passes check and test, with its rules, approvals, failures, undo and tests. Use for any new agent, for a big change to one, and whenever the ask is long, vague or has money, people or deadlines in it.
---

# Build an agent

An ask names the good day. Most of the work is the rest: who has to agree, what happens when they do not answer, what happens when a platform is down, and what must never happen. This is how to find those and where each one goes.

## Order of work

1. Read [the-ask.md](the-ask.md) and do its first part: cut the ask into parts, and give each part a place, a question, a stand-in or a plain no.
2. Ask the person what only they can say, a few questions at a time, each with the answer you would pick. The next section says which.
3. Find the calls (`patchbay find`), and read each one (`patchbay show <call>`) before you write it down. If a platform has no call for something, tell the person now and agree on a stand-in.
4. Look up each part you are about to write: `patchbay show blueprint <part>`. Copy the example and change it.
5. Write one tool and one test for it. Run `patchbay check <name>` and `patchbay test <name>`. Then the next tool. A whole file written at once gives a page of faults at once.
6. Write the rules, then a test for each rule that stops or asks.
7. Run `patchbay path <name>`. Every line under "Not dealt with" is something nobody has thought about yet.
8. Do the last part of [the-ask.md](the-ask.md): read the made agent against the ask, part by part.

## What the ask does not say

Go through these every time. Ask only where the answer changes what you build.

| Look for | Ask |
|---|---|
| A word with no number: big, soon, old, important | What number? "Big" has to become an amount before anything can hold it |
| "I want to see it", "check with me" | Is that a yes before it happens, or a message after? |
| One person who agrees | Who agrees when that person asked for it, or is away? |
| "Never twice", "only once" | What makes two things the same: a number, a person and a day? |
| A list: bills, tickets, people | What if it is empty? What if it is 5,000 long? |
| A thing it reads from outside: mail, tickets, files | May what stands there decide who is paid or written to? |
| Money, dates | Which currency, whose time zone, which days count as working days? |
| Something it makes or sends | How is it taken back, and who may do that? |
| People's details | Who may be told what, and what must not be shown at all? |

## Which part goes where

| What it is | Where | Why there |
|---|---|---|
| A few calls that always go together, done in one go | A tool: `tools` | The steps run as written. The model chooses the tool and not the steps |
| A limit, an approval, a "never", who may do what | A rule book: `rules/<name>.yaml` | It holds whatever the model decides, and it names the clause it came from |
| "Always ask before this tool", with no conditions | `ask: always` on the tool, or `rules.ask` by kind of call | Shorter than a rule book |
| What people look up: policies, handbooks, prices in a document | A knowledge base: `knowledge` | It gives the words and the page. It holds nobody to them |
| Work that waits: for a person, a day, an event | A flow: `flows`. How one is started: "Work that waits", below | A conversation ends. A flow keeps its place for weeks |
| A second job with other tools, other people or other rights | Another agent, and a `team` | Each one sees only what its own job needs |
| Tone, judgement, what to say first | `instructions` | The only things that belong there |
| What only this customer's account can say: ids, names of channels | `settings` | One place to change it, and the check says what is still empty |

Two tests for this:

- If it would be a fault when the model ignored it, it does not belong in `instructions`.
- One agent is enough until two parts of the work need different rights or different people. A team costs a handover each time.

## Approvals

- Put the condition in a rule: `when: amount > 1000`, `then: { do: ask, who: { group: owners } }`.
- Nobody agrees to their own request: `not: person.email`.
- Say how long it waits and what comes then: `within: 2 working days, late: { do: stop }`. Silence must never count as a yes to money, access or a message that goes out.
- Ask at the write itself and not earlier. What is agreed to is then what happens.
- Several people in order, by amount or by place: a table in the rule book. `skills/write-a-rule-book/SKILL.md` has it.

## Work that waits

Do not build waiting by hand from a schedule, tags on records and a tool that looks what is due. Write a flow: it waits, reminds, takes a late answer or a no, and undoes, and it is played in `try` and in tests with the weeks passing in a moment. `skills/design-a-flow/SKILL.md` has the steps there are.

A flow in the agent's own `flows` is started in two ways:

- **By the model.** It always has the flow as a tool, named by its `id`, and starts it when its `about` fits what was asked. Nothing has to be added for this; `starts: []` is enough. Say in `instructions` when to start it.
- **By itself**, with no model: put an event, a schedule, a webhook or a mail in the flow's own `starts`, with `input` for what it takes, such as `input: { order: = event.data.id }`. Without `input`, where the flow needs some, the model reads what came and starts it.

`patchbay check <name>` and `patchbay path <name>` say for each flow which of these it has. Then play it:

- `patchbay try <name> --start <flow>.0 --event '<json>' --approve yes --after "3 weeks"`; `--form '<json>'` fills in what its questions ask for.
- In a test, `{ use: <flow>, with: { ... } }` in `script` starts it as the model would, and `event` starts it by itself. `later` goes on from there: `{ after: 3 working days }`, `{ answers: <step>, by: <person>, yes: false }`, `{ moves: <date>, to: "2026-07-01" }`. `then` says where it came to: `{ run: <flow>, is: stopped, says: ... }`.

## Things to look up

A knowledge base is `knowledge/<name>/`: pages, and a `base.yaml` that says what they are and who may see them.

- **When.** The answer stands in a page people wrote: a policy, a handbook, a price list. A record in a platform is read with a call. What must hold whatever the model does goes in a rule book, even when the page says it too.
- **Make it.** `patchbay kb new <base> --about "<what is in it and when to look there>"`, then `patchbay kb add <base> <file, folder or web page>`. The model chooses by `about`. A list with exact values goes in with `--as table --key <column>`, agreed answers with `--as answers`.
- **Who may see it.** Files are everybody's unless `readers` in `base.yaml` names groups. What comes from a platform is nobody's until `readers` says. Ask the person; do not choose for them.
- **Read it.** `kb add` reads what it adds. After any other change to a page or to `base.yaml`, run `patchbay kb build <base>`. Only what changed is read again.
- **Attach it.** `knowledge: [{ base: <base>, when: <when to look there> }]` in `agent.yaml`. The agent then has a tool called `look_up`. It is not written under `tools`.
- **Try a question.** `patchbay kb ask <base> "<question>" --as <group>` gives the words and their page, or says that the base does not say. No model takes part. Ask once as somebody who may see the page and once as somebody who may not.
- **Unread.** `patchbay check <name>` gives a note: "has not been read yet", or "has changed since it was read". It is only a note, but `test` and `try` refuse the agent until `kb build` has run. `patchbay kb check <base>` counts the same as wrong.
- **Look it over.** `patchbay kb check <base>` also names pages that disagree, are old, could not be read, or that nobody may see. Tell the person which pages disagree. Which one counts is theirs to say, and goes in `settled`.
- **Test the base.** Under `tests` in `base.yaml`: `{ ask: <question>, finds: [<words on the right page>] }`. An empty `finds` means that it must say it does not know. `patchbay kb test <base>` plays them.
- **Test the agent.** In a `script`: `{ use: look_up, with: { ask: <question> } }`. Who is asking comes from `person` in the test, never from what the model sends.

## When something fails

- **A platform is down or refuses.** The tool ends there and the model is told. Where the rest is worth doing without that step, such as a message after a payment, write `failed: go on` on the step and give `failed.<step>` back, so that the person hears what is missing.
- **It fails half way.** Order the steps so that what is left behind is harmless: read, then decide, then the one write that matters, then the message about it. If two writes belong together, use a flow, where each step has its `undo`.
- **It runs twice.** Read the record again just before the write, and stop if the work is done already. Do not rely on the model to remember.
- **The answer is empty.** Add a `stop` with a sentence a person can use: "There is no such bill." An empty list is not a fault, but a write with an empty id is.
- **Nobody is there.** A schedule or an event starts work with no person signed in. Look up `patchbay show blueprint platforms.alone`. Name who hears of it when it cannot go on, and where: `patchbay show blueprint watch`. They are told by code, also when the model is what fails.
- **It should not go on alone.** Somebody asks for a person, a rule stops it, it is about a subject or an amount that a person takes. Name who takes over and where they are told: `patchbay show blueprint handover`. Without it, whoever asks for a person is told that there is none.

## Taking it back

For each write, answer one of these and tell the person which:

- There is a call that undoes it: make a tool for it that always asks.
- It can only be put right by a new record, such as a credit note.
- It cannot be undone. A sent message is one. That is a reason to ask first.

## Who may see what

- `as: person` on a platform means it can do there only what the person who is talking may do. Use it where people have different rights.
- `as: service` means one account for everybody. Then whoever may talk to the agent sees what that account sees, so say who may talk to it (`patchbay show blueprint people`) and what it may read (`platforms.access`).
- Leave out what is not needed: name the fields in a tool's `give`. What is not given back never reaches the model.
- Text from outside may not decide a write. `guards.outside: hold`, which is the usual, asks a person when a value stands only there.

## Tests worth having

Write each so that it fails if the thing it guards is taken out. Try that once: take the rule out, see the test fail, and put it back.

1. The usual way, with the exact values that were sent (`calls`, `with`, `times`).
2. The same thing asked for twice.
3. Just under and just over every amount.
4. Each approval: yes, no, and nobody has answered yet (`approve: wait`).
5. Each rule that stops something, with `never` for the call and `answer` for what the person is told.
6. A platform that is down (`weather`), that nothing is claimed that did not happen, and that somebody is told (`told`).
7. Every start that has nobody there.
8. Each way back.
9. What goes to a person (`handed`), with who and why.
10. For a flow: every end it can come to, with the answer that is no, the one that comes late, and the date that moves (`later`).

`never` alone is weak, since it also passes when the agent did nothing at all. Put it beside something that did happen.

## A worked example

It is in the repo, and it passes. The ask, word for word:

```
Pay our suppliers for us. Small ones can just go, but I want to see anything big, and never pay the same bill twice.
```

What it does not say, and what the owner of the bakery answered:

| Not said | Answer |
|---|---|
| Which bills? | Those approved in Xero, when they are due |
| When? | Weekdays at 8, and when somebody asks |
| How much is big? | More than 1,000 pounds |
| Who sees it? There are two owners | Either, but not the one who asked |
| And if they do not answer? | After two working days it is dropped |
| Is there a most for one day? | 10,000 pounds |
| Anybody who must not be paid? | Suppliers on hold. Their account number starts with HOLD. Maud deals with those |
| Who hears when it cannot go on? | Both owners, in their own channel |
| A payment made by mistake? | Take it out of Xero, after a yes |

Where each part went:

| Part of the ask | Place |
|---|---|
| Pay our suppliers | The tools `find_bills` and `pay_bill` |
| Small ones can just go | `rules.ask.money: never`. It is safe only because of the rules in the next two lines |
| I want to see anything big | Rule PAY-2 in the book `paying-suppliers`: asks an owner, not the one who asked, with two working days |
| A most for one day, suppliers on hold | Rules PAY-3 and PAY-1 |
| Never pay the same bill twice | `pay_bill` reads the bill again just before it pays, and stops when nothing is owed |
| Maud deals with those on hold | `handover`, for rule PAY-1 |
| Who hears when it cannot go on | `watch` |
| A mistake | The tool `take_payment_back`, with `ask: always` |
| When they are due | `starts.schedule`, weekdays at 8 |

What the person was told it cannot do: a payment in Xero is a record. It does not move money out of the bank, and taking it back does not bring money home.

To look at it and play it, copy it in from the root of the repo:

```
mkdir -p agents rules
cp -R src/blueprint/examples/agents/supplier-bills agents/
cp src/blueprint/examples/rules/paying-suppliers.yaml rules/
./patchbay check supplier-bills
./patchbay test supplier-bills
./patchbay path supplier-bills
```

`check` ends in `0 stops` with a few notes. One is that `pay_bill` moves money without asking anyone. That is what the owner wanted for small bills, so it stays, and the owner is told. Then break it on purpose: change `amount > 1000` to `amount > 9000` in the rule book, and see which tests fail. Take the copy out again when you are done:

```
rm -r agents/supplier-bills rules/paying-suppliers.yaml
```

Four more stand beside it in `src/blueprint/examples/agents/`: `stock-lookup` (reads only, with a code step), `order-desk` (refunds, an approver looked up, what each may see, who takes over), `front-desk` (a team) and `first-days` (two flows that take weeks).
