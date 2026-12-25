# Patchbay

Patchbay makes agents for companies: you say in a sentence what one should do, and it lays out the platforms, the calls, the rules, who has to say yes, and the tests. Every call is held against what the vendor publishes, and what comes out is a folder of files that you own and can write out for the place where it will run; Patchbay itself runs and hosts nothing for anybody.

## Start

You need [Node](https://nodejs.org) 22.18 or newer, and git.

```sh
git clone <address> patchbay
cd patchbay
npm install
./patchbay
```

On Windows the last line is `node patchbay`. The clone is about 52 MB and the packages about 42 MB; together they take some 270 MB on disk.

The first start builds the page, which takes a few seconds. Then the application opens in a window of its own where Chrome, Edge, Brave or Chromium is installed, and otherwise in your browser. It answers on this machine only, and the address it opens holds a key that is new at every start. `./patchbay serve` does the same with no window and prints the address. Ctrl and C stops it.

You need no account to begin. Agents are tried on practice platforms with invented records until you sign in to something, and laying one out needs no model. For an agent to think while it is tried, give a key under Settings, Models.

## What it does

**From a sentence to a plan.** Each part of the plan says which of your words it came from and how sure it is. Parts it only guessed at are left unticked, so read it through before you use it.

![The plan for an agent, each part with the words it came from](docs/pictures/plan.png)

**The whole way through.** Every way from what sets the agent going to each end, with what is held at each step: rules, limits, questions to a person, and what happens when a platform is down.

![The way through one agent, with a step open](docs/pictures/path.png)

**Written out.** Where it can go, and which parts of the agent the other place cannot carry.

![An agent written out for n8n, with the parts that need reading](docs/pictures/outputs.png)

An agent is `agents/<name>/agent.yaml` and whatever stands beside it. You can change it on the page, in the terminal or in an editor, and all three show the same thing.

## With a coding agent

Claude Code and Codex can do this work from the terminal. Open one in this folder and ask for the agent you want: `AGENTS.md` tells it the order of work, what counts as finished and what it must never do. To give it the commands as tools:

```sh
claude mcp add patchbay -- ./patchbay mcp
```

`./patchbay help` lists the commands, and every one takes `--json`. No secret is ever typed in the chat or shown to the coding agent: you sign in yourself, on the page or with `./patchbay connect <platform>`.

## What is proved, and what is not

`./patchbay proof <name>` says how far each call of an agent is proved. There are six steps, and it never claims a later one than it has seen: fits the description, keeps the vendor's known rules, ran on practice, the real address answers, read from a real account, written to a real account.

- **The catalogue** is read from descriptions the vendors publish, or that others keep of them. It holds 619 platforms and 292,625 calls (`catalogue/index.json`). A call that is in it fits its description; that is not proof that a real account answers the same.
- **Tests** play an agent's tools, rules and approvals from scripts, on practice platforms made from the same descriptions. They do not show that a model picks the right tool.
- **Written out**: n8n only. What is written is run in a real n8n on a test machine, against the practice platforms and not against real accounts.
- **Personal details** are taken out on your machine before a model reads your documents, and some are missed: in the last scoring, on 300 invented passages, 87 in 100 details were hidden, and 258 pieces of text that are not personal were hidden too (`learn/scores/hide.json`). Look through what is sent.
- **Not tried**: Windows and Linux.

## Where things are kept

| Place | What |
|---|---|
| `agents/`, `rules/`, `knowledge/`, `flows/` | What you make. Plain files, to keep in git |
| `catalogue/` | What the platforms can do. `docs/catalogue.md` says how it is made |
| `~/.patchbay` | Your sign-ins, sealed. The key to them is in the Mac's keychain, a Linux keyring or Windows' own store; where there is none, in a file only you can read |

`npm test` runs the tests, and `npm run check` checks the types. To work on the page itself, read `docs/design.md`; `npm run build` builds it.
