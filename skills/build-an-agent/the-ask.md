# Nothing in the ask is lost

Read this before you build, and again when you think you are done. You read the ask. `patchbay guide plan` is your checklist beside it and not your plan: it works by plain rules, takes only what is said clearly, and names what it left.

## Before you build

1. Cut the ask into parts. A part is one thing that is wanted, known, forbidden or feared: a trigger, a system, an amount, a deadline, who has to agree, what to do when that person is silent, what must never happen, what has to be shown afterwards. "Two hours, or their manager" is two parts. Keep the person's words for each.
2. Run `patchbay guide plan "<the ask, word for word>"` and hold it against your parts.
   - "Not laid out" lists what it found no place for. Each line there is a part of yours.
   - "It asks which" names a kind of system the words only touch on. It lays nothing on those, so settle each: the person said it elsewhere, or you ask.
   - A line marked "a guess" may be wrong. Take it out or find what supports it.
   - It may have missed a part, or read one wrongly. Your list counts, not its list.
3. Give each part one of these, and write it down as you go:

| The part has | You note |
|---|---|
| A place | The name of the part of the agent that will hold it: `starts.event`, `rules.ask.send`, `flows.credits` |
| A question | The question, to the person, with the answer you would pick |
| A stand-in | What is done instead where a platform cannot do it: a task for somebody, a mail to a mailbox, a person asked by name. Say so to the person |
| No way | What cannot be done, told to the person now |

   "It is in the instructions" is a place only for manner and judgement. An amount, a deadline, an approval or a "never" that stands only in the instructions is not held by anything.
4. Ask these even when the ask is silent on them, where they apply:
   - It reads what people outside write, and sends things on: what must never leave?
   - Somebody has to agree to money: who, up to which amount, and who after that?
   - Something is due by a time: which record holds the clock, and who hears when it is missed?
   - It talks to people: who takes over when it cannot go on?
   - It runs by itself: who is told when it stops?
5. Put your findings in with `--thoughts` (`Thoughts` in `src/guide/types.ts`), show the person the plan in a few lines, and with their yes run it again with `--make`.

## While you build

- `patchbay guide next <agent>` gives the question that settles most. Put it in its own words, one at a time.
- `patchbay guide answer <agent> <question> <value> --said "<their words>"` where the person answered. Where it follows from something they told you before, give `--why` instead.
- "You decide" is `patchbay guide decide <agent> <question>`, or a step, or nothing for all that is left.
- Some questions refuse your answer. They are the person's: ask, and pass their words on in `--said`.
- A part you write into the file by hand gets a mark under `guide`, by its name: `{ by: agent, why: "<the reason, in a few words>" }`. Without it nobody can tell your work from theirs.

## When you think you are done

1. Read the made agent, not your memory of it: `patchbay agent read <agent>` and `patchbay path <agent>`.
2. Go through your parts from the first to the last. For each, point at the line that holds it, and ask what would happen if the model ignored its instructions. Where the answer is "it would go wrong", the part has no place yet.
3. Go through the agent the other way. Whatever no part asked for is listed by `patchbay guide added <agent>`: show it to the person, and take out with `--out` what they do not want.
4. Tell the person, in this order: what is not done or done by a stand-in, what they still have to answer, then what it does. A part with neither a place nor a question is said out loud. It is never left out in silence.
