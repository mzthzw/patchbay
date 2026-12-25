# The chat

One conversation about the agents in a repo, shared by the page and a coding agent in the terminal. The code is in
`src/talk/`, its checks in `test/talk/`, the column on the page in `bench/src/talk/`.

It is a list that only grows, `.patchbay/talk/log.jsonl`, which keeps itself out of git. The server and a session in the
terminal are two processes that add to the same file, one write for each line. A line's place is its number.

## Who answers

Four carriers behind one interface (`src/talk/types.ts`, `Carrier`), tried in this order until a person chooses.

| Carrier | What it is | On whose account |
| --- | --- | --- |
| joined | The session a person has open | Their own, as they signed in |
| started | A coding agent that Patchbay starts, with only Patchbay's tools | Claude Code: a key. Codex: a key or its own sign-in |
| model | Straight to a model | A key from the keychain |
| none | Nobody. The guide answers | None |

### Joining from the terminal

In the session, once: `/patchbay:chat`. The session then calls `chat_wait`, which gives back what is typed on the page. It
answers with `chat_say` and waits again.

What was looked at for this, read 2026-12-24:

- **Claude Code, a tool that waits.** A call that lasts over two minutes goes on in the background and the session wakes
  when it returns (code.claude.com/docs/en/mcp, "Automatic backgrounding of long tool calls"). It works in a session that is
  open already, with no flag and no change to settings. This is what is used.
  Tried with 2.1.358, in a session held open without a window, with a stand-in for our server: a message after 24 seconds
  and one after 190 seconds, by then in the background, were both answered. **Not tried in a normal window.**
- **Claude Code, channels** (…/channels, …/channels-reference): a research preview. One of our own needs a flag at the start
  of the session that warns each time.
- **Claude Code, MCP events** (…/mcp): a beta behind a variable set at the start, which stops after 20 answers.
- **Claude Code, messages between sessions** (…/cross-session-messaging): the format is not published, so nothing is built on it.
- **Codex.** A tool is given 60 seconds unless the person changes that (developers.openai.com/codex/mcp), so waiting serves
  badly. `codex queue --thread <id>` puts a message in an existing session (developers.openai.com/codex/cli/reference). It is
  built and **not tried against a real session**, nor is it known whether Codex tells our server the session's id. Without
  the id it falls back to waiting 50 seconds at a time.
- **Others** wait the same way, as long as they let a tool run. Not tried.

### One that Patchbay starts

What the vendors allow a program to start, read 2026-12-24:

- **Anthropic** (code.claude.com/docs/en/legal-and-compliance): other developers may not offer a claude.ai sign-in in their
  own application, nor send requests on Free, Pro, Max or Ultra credentials for their users. So Claude Code is started here
  with an API key only, with `--bare`, which does not read a claude.ai sign-in. To use a plan, a person joins from their own
  terminal, in their own copy, signed in by themselves.
- **OpenAI** (developers.openai.com/codex/auth): Codex may use either a ChatGPT sign-in or a key, with a key recommended for
  automation. Both are offered.

It gets no shell, web, files, settings, hooks, or other servers of the person's. No mode that skips permission checks is
used. The key goes in the program's own environment and nowhere else. Each message is one process, so stopping ends it. The
same conversation opens in a terminal with `claude --resume <id>` or `codex resume <id>`; while it is open there the page does
not write to it. The arguments are tested against a stand-in, **not against the real programs**.

## What it may do

`src/talk/tools.ts` lists the commands the chat may use, by name. A new command is not on it until somebody adds it. Signing in,
saying yes, trying on a real account, raising a limit, changing what the company has fixed and removing are not there, and are
refused if asked for. This list holds for `started` and `model`. A joined session is the person's own coding agent, with
whatever they let it do; from Patchbay it gets the commands any coding agent gets, which leave out those marked `person`.

- **A change** goes through `patchAgent`, one write that is whole or not at all. The list gets a row for each value, found from
  the copies the blueprint keeps. All rows of one message are undone together, or none where a person has since changed one of
  the same places.
- **A secret** is caught in the page, again by the server before anything is written, and in what comes back. Known shapes, a
  word such as "password" beside a value, and text too random to be language. It can miss one: a short password with nothing
  said about it looks like a word.
- **What is read** in files, records and pages goes in between marks with a key that cannot be guessed. The marks only help a
  model tell the two apart. What holds is that nothing it could be talked into is among its tools.
- **Money.** Each answer's cost is kept where the carrier gives it or the price is known. $5 a day unless a person changes it.
  The limit holds for `started` and `model`, is looked at between turns, and one turn can pass it. Codex gives tokens and no
  price, so the limit does not hold it. A joined session is not counted.
- **Who may call** is the server's door (`src/server/`), not this folder's: `talkRoutes` must be mounted behind it.

## Many tabs

A browser keeps at most six connections to one address, for all its tabs together. So one tab holds the two streams, of the
agents and of the chat, and passes on what it hears (`bench/src/lib/stream.ts`): a lock says which tab, and when it closes the
next one goes on from its own last number. The server therefore counts browsers with a page open, not tabs. Over plain http
under another name than `localhost` a browser gives no locks; there each tab has its own streams while it is on show, so more
than two windows side by side would still be too many. `bench/test/tabs.test.ts` opens seven tabs in a real browser.
