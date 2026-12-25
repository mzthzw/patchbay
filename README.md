# Patchbay

Patchbay makes agents for companies: you say in a sentence what one should do, and it lays out the platforms, the calls, the rules, who has to say yes, and the tests. Every call is held against what the vendor publishes, and what comes out is a folder of files that you own and can write out for the place where it will run; Patchbay itself runs and hosts nothing for anybody.

![A sentence is typed, its words are read, and it becomes a plan](docs/pictures/sentence-to-plan.webp)

633 platforms and 297,081 of their calls are in it, from Salesforce, SAP and ServiceNow to Slack, Xero and Stripe. It runs on your own machine, on a page or in the terminal.

## Start

You need [Node](https://nodejs.org) 22.18 or newer, and git.

```sh
git clone --depth 1 https://github.com/mzthzw/patchbay.git
cd patchbay
npm install
./patchbay
```

On Windows the last line is `node patchbay`. The download is about 60 MB, and with its packages it takes some 290 MB on disk.

The first start builds the page, which takes a few seconds. Then the application opens in a window of its own where Chrome, Edge, Brave or Chromium is installed, and otherwise in your browser. It answers on this machine only, and the address it opens holds a key that is new at every start. `./patchbay serve` does the same with no window and prints the address. Ctrl and C stops it.

You need no account to begin. Agents are tried on practice platforms with invented records until you sign in to something, and laying one out needs no model. For an agent to think while it is tried, give a key under Settings, Models.

## What it does

**From a sentence to a plan.** Each part of the plan says which of your words it came from and how sure it is. Parts it only guessed at are left unticked, so read it through before you use it.

**The whole way through.** Every way from what sets the agent going to each end, with what is held at each step: rules, limits, questions to a person, and what happens when a platform is down.

![The way through the customer incident desk, with its rules and what happens when a step fails](docs/pictures/path.png)

**Written out.** Where it can go, and which parts of the agent the other place cannot carry.

![An agent written out for n8n, with the parts that need reading](docs/pictures/outputs.png)

**From what you already have.** Bring papers, call transcripts and logs, and it proposes the rules the company works by, each with the lines it came from, how many cases agree, and where what people do differs from what is written. You keep or leave each one.

**Two to look at.** Library, Examples has a customer incident desk and a product recall desk, each with its rules, documents and tests. Make a copy and change it.

![The customer incident desk on its board, with seven platforms, Slack and Docker plugged in](docs/pictures/try.png)

An agent is `agents/<name>/agent.yaml` and whatever stands beside it. You can change it on the page, in the terminal or in an editor, and all three show the same thing.

## With a coding agent

Claude Code and Codex can do this work from the terminal. Open one in this folder and ask for the agent you want: `AGENTS.md` tells it the order of work, what counts as finished and what it must never do. To give it the commands as tools:

```sh
claude mcp add patchbay -- ./patchbay mcp
```

`./patchbay help` lists the commands, and every one takes `--json`. No secret is ever typed in the chat or shown to the coding agent: you sign in yourself, on the page or with `./patchbay connect <platform>`.

## What is proved, and what is not

`./patchbay proof <name>` says how far each call of an agent is proved. There are six steps, and it never claims a later one than it has seen: fits the description, keeps the vendor's known rules, ran on practice, the real address answers, read from a real account, written to a real account.

- **The catalogue** is read from descriptions the vendors publish, or that others keep of them. It holds 633 platforms and 297,081 calls (`catalogue/index.json`). A call that is in it fits its description; that is not proof that a real account answers the same.
- **Rules read from documents**: on two invented companies nobody had seen before, 10 of 16 rules were found, 5 more with a wrong condition, 1 was missed, and 7 were proposed that match no rule there (`learn/scores`). Read each one before you keep it.
- **Search in documents** goes by words only. On 60 questions nobody had tuned it on, 28 of the 48 with an answer had it in the first three pieces. Of the 16 asked in other words than the document's it found none, and said "not here"; of the other 32 it found 28 (`test/knowledge/score/numbers.txt`). Put the words people use into the document, and try your own questions with `./patchbay kb test`.
- **Tests** play an agent's tools, rules and approvals from scripts, on practice platforms made from the same descriptions. They do not show that a model picks the right tool.
- **Written out**: two agents have been run in a real n8n (2.50.20) on a test machine, on 25 December 2026, against the practice platforms and not against real accounts. The late invoices sample ran 13 of 13. The product recall desk ran 31 of 31, refunds and approvals included; 6 of its tests need a clock or a mailbox that cannot be moved there and were not run, and questions were asked in Slack and not in Teams. For Make, what is written fits what Make's own pages describe, and it has not been opened there; the program written beside it ran both examples' own tests, 83 of 83 and 34 of 34, on practice platforms. Read "How it is carried" before you rely on one.
- **Real accounts**: no agent has been run on a real account yet. Start with a sandbox.
- **Personal details** are taken out on your machine before a model reads your documents, and some are missed: in the last scoring, on 300 invented passages, 87 in 100 details were hidden, and 258 pieces of text that are not personal were hidden too (`learn/scores/hide.json`). Look through what is sent.
- **Not tried**: Windows and Linux.

## Where things are kept

| Place | What |
|---|---|
| `agents/`, `rules/`, `knowledge/`, `flows/` | What you make. Plain files, to keep in git |
| `catalogue/` | What the platforms can do. `docs/catalogue.md` says how it is made |
| `~/.patchbay` | Your sign-ins, sealed. The key to them is in the Mac's keychain, a Linux keyring or Windows' own store; where there is none, in a file only you can read |

`npm test` runs the tests, and `npm run check` checks the types. To work on the page itself, read `docs/design.md`; `npm run build` builds it.

## Licence

The code is under the [MIT licence](LICENSE). What it does not cover is listed in [NOTICE.md](NOTICE.md). The catalogue is made from descriptions the vendors publish, each on its own terms: [catalogue/NOTICE.md](catalogue/NOTICE.md). Logos are trade marks of their owners and are used only to show which platform is meant: [catalogue/logos/NOTICE.md](catalogue/logos/NOTICE.md). No company named here has a part in this project.
