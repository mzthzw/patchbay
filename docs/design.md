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

## Commands

    patchbay find "approve a supplier invoice" --in workday
    patchbay show workday.supplier-invoices.approve
    patchbay new invoice-chaser
    patchbay check invoice-chaser
    patchbay try invoice-chaser
    patchbay test invoice-chaser
    patchbay write invoice-chaser --front slack --host aws-lambda
    patchbay bench

## Rules it holds to

- Reads run on their own. Everything else asks first unless the blueprint says otherwise.
- Nothing is made up: a call is in the catalogue or it is an error.
- What is written out is a plain project: readable, tested, no hidden service.
- Secrets are named, never stored. `write` lists each one and where to get it.
- Adding a platform, a front end or a host is one file or one folder, and no change anywhere else.
