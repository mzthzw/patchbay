---
name: design-a-flow
description: Turn a process that takes days or several people into a Patchbay flow (flows/<id>.yaml, or `flows` in an agent), check it and try it with a clock that jumps. Use when work has approvals, waiting, reminders, deadlines, steps that must be undone if a later one fails, or is shared between several agents.
---

# Design a flow

Use a flow when the work outlives one conversation: somebody must answer, a day must come, or several writes belong together. Never build that by hand from a schedule and tags on records. If an agent can do it in one go, write a tool instead.

Copy from `flows/supplier-bill.yaml` (approvals by amount, chasing, paying, undoing) or `flows/new-starter.yaml` (three weeks, four platforms, a first day that may move).

## Steps

1. Ask what the person has not said. What starts it, and what is it about, so that two starts for the same thing join? Who answers each question, and what happens when they do not? What must be taken back if a later step fails? Who hears when it is stuck? Do not invent an amount, a deadline or an approver.
2. Find every call with `patchbay find`, and read it with `patchbay show <id>`. Never guess an id or a field.
3. Write the file. One step does one thing, and each write has a step of its own.
4. `patchbay flow check <id>` until nothing is wrong. Read the notes too: each is a place where a run could stop.
5. Try it: `patchbay flow run <id> --with <file>`, where the file holds `input`, `from`, `answers` by step and `records` by call, as in `flows/tries/`. Try each way through it: every no, every late answer (`--until <day>` lets time pass with nobody answering), and each thing that can fail.
6. Show the person the flow in words (`patchbay flow show <id>`), and what you had to choose for them.

## In an agent

`patchbay flow run` plays a flow alone, on records you give it. An agent plays the flows written in its own `flows`, on practice platforms, with its rules, its approvals and its people:

- The model has each flow as a tool, named by its `id`. It starts the flow when `about` fits what was asked, so write there when to start it.
- The flow's own `starts` begin it with no model: `{ on: event, platform: jira, event: "jira:issue_created", do: ..., input: { ticket: = event.issue.key } }`. Without `input`, where the flow needs some, the model reads what came first.
- `patchbay try <name> --start <flow>.0 --event '<json>' --approve yes --after "3 weeks"` tries it, and `--form '<json>'` fills in what is asked.
- A test starts it with `use: <flow>` in `script`, or by its `event`, and lets time pass and people answer with `later`. The yes for taking a step back is answered under the name of the call in `undo`. See `patchbay show blueprint tests.later`.

## The steps there are

| Step | What it does | What it gives |
|---|---|---|
| `do` | Makes calls. | `steps.<step>.<call>` |
| `think` | A model does this part and gives back the fields in `gives`. | those fields |
| `ask` | Asks `who`. A list means one yes from each, in order, from different people. | `yes`, `who`, `email`, `at` and the form |
| `wait` | `for` a time, `until` a day, or for an `event`, with `that` to say which one. | |
| `choose` | The first `when` that holds goes to its `go`; else `else`. | |
| `together` | Lines side by side. `need`: `all`, `any` or a number. | what its steps give |
| `each` | The same steps for every item, `most` at the most. | a list |
| `run` | Starts another flow; `ends: true` waits for it. | `run`; with `ends`, also `state` and `steps` |
| `hand` | A thing passes to somebody, who says they have it. | the form |
| `clock` | Starts, pauses or stops a clock of the flow. | |
| `stop` | Ends it, with the reason. | |

Any step may have `when` (passed over unless it holds), `then` (the next step, if it is not the one below, or `end`), `again` (tries again when a call fails in a way that may pass), `undo`, and `moved`.

## What to get right

- **Late.** Every `ask`, and every `wait` for an event, needs `within` and `late`, or the flow needs `most.days`. On an `ask`, `late` goes to a step, asks another person as well, or stops; on a `wait` it can only go to a step.
- **A no.** Give `no` a step to go to or a reason to stop. With neither, and no later step that looks at `yes`, a no fails the run and undoes it.
- **Undo.** It runs when a later step fails for good, last one first. A `stop` undoes nothing. Two writes in one step cannot be half undone, so give them a step each.
- **Values that may be missing.** After a choice or a `when`, a step may not have been done: write `or(steps.order.found.Total, 0)`. A condition that cannot be worked out stops the run; it is never taken for a no.
- **One run for each thing.** `one: input.bill` joins a second start to the first.
- **Working days.** `calendar` names the zone, the days off and the hours. `3 working days` goes by it; `3 days` does not.
- **A day that may move.** Put it under `dates`, wait on `dates.start`, and give each step that arranged something for it a `moved`.
- **A legal time limit.** Use `clocks`, with `pauses` on the questions during which it stands still.

Conditions (`when`, `that`, `until`, `each`, `one`) are in the language of the rule books. Text holds values in single braces: `"Pay {input.amount}?"`. In `with`, a value is `"= steps.read.bill.Total"`.

A run is safe to stop at any moment and goes on where it was. A write whose answer never came is looked for before anything is sent again; if that cannot tell, `stuck` is asked. A changed flow does not touch the runs under way.

## Several agents

One agent is enough until its parts need different tools or rules, or one part must not see what another does. Then give the agent a `team`; the example is `flows/teams/people-desk.yaml`.

- `lead`: one agent talks to the person and hands out parts. Begin here.
- `pass`: the conversation moves to whoever fits. It does not go back to one that had it until something new was found, and changes hands `passes` times at most.
- `side`: all work at once, and one puts it together. One that fails is named and the rest count.

For each member write `when` so that no two are for the same work, `gives` for what comes back, and `most` for its calls and minutes. Under `shares` name what all may see; the rest stays with whoever found it. A member's rules add to the lead's and cannot loosen them.
