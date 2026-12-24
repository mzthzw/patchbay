---
name: guide
description: Take somebody from one sentence to a finished Patchbay agent, a question at a time, with the same guide the browser and the terminal use. Use when a person says what they want an agent to do ("chase late invoices in Xero every morning"), wants to go on with one that is half made, or asks what is left to settle.
---

# Lead somebody to an agent

The guide holds the order of the questions, the choices and the reasons. You do the thinking it cannot do, and you put its questions to the person. Every command below is also an MCP tool with an underscore for the space: `guide plan` is `guide_plan`.

## Steps

1. `patchbay guide plan "<what they said, word for word>"`. Do not tidy their words: they are kept in the agent, and the reasons quote them.
2. Read what comes back against what they said.
   - "Not laid out" names the parts of the wish that nothing came of. Deal with each: find a call for it, make it a rule, or ask the person what they meant.
   - A line marked "a guess" is one. A platform nobody named is a guess even where it is a good one.
   - "It cannot" is told to the person now, not at the end.
3. Put your own findings in with `--thoughts`, as JSON (`Thoughts` in `src/guide/types.ts`): platforms, actions with the exact call, rules, flow steps, members of a team, and `drop` for what is wrong. Find calls with `patchbay find` and read them with `patchbay show <id>`. One that does not exist is refused.
4. Show the person the plan in a few lines. When they agree, run it again with `--make`.
5. `patchbay guide next <agent>` gives the question that settles most. Ask it in its own words, with its choices and the one it would pick. One question at a time.
6. `patchbay guide answer <agent> <question> <value> --said "<their words>"`. Where you answered from something they had already told you, give `--why` instead. "You decide" is `patchbay guide decide <agent> <question>`, a step, or nothing for all that is left.
7. Go on until `guide next` has nothing that must be settled. Then `patchbay guide added <agent>` lists what went in that nobody asked for. Show it, and take out what they do not want with `--out`.
8. `patchbay check <agent>`, then `patchbay test <agent>`. Put right what fails before you say it is done.

## What is the person's to do

- Signing in, saying yes to what the agent asks, trying it on a real account, raising a limit, and changing what the company has fixed. Tell them which page or command does it, and wait.
- Some questions refuse your answer. Ask the person, and pass their words on in `--said`.
- Never ask for a key or a password, and never pass one on. If one is typed to you, say that it does not belong in a chat and where it is asked for.

## What you write yourself

If you edit the agent's file by hand, each part you put in gets a mark under `guide`, by its name: `{ by: agent, why: "<the reason, in a few words>" }`. Without it nobody can tell your work from theirs. `patchbay guide added` reads those marks.
