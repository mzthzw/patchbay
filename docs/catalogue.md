# Catalogue

Every platform and every call, in one shape, made by rule from the descriptions vendors publish. How many there are, and how
sure each part is, stands in `catalogue/index.json`; it is written by the compile step and not by hand.

## Use it

```ts
import { find, get, text, related, facts, named } from "./src/catalogue/index.ts";

find("create a supplier invoice in Workday", { effects: ["create"], limit: 5 }); // ranked hits
get("xero.accounting.invoices.create");                 // one call, with its fields
get("xero.accounting.invoices.create", "body.Invoices.LineItems"); // one part of it, opened further
text("xero.accounting.invoices.create");                // the same as plain text, for a model to read
related("xero.accounting.invoices.create");             // the calls that give the ids it needs
facts("xero");                                          // rules the description leaves out
named("post in Teams when an Outlook email comes in");  // Microsoft Teams and Outlook, both part of microsoft-graph
```

`text` keeps a call short: what must be sent first, the rest named, and anything folded away opened by its path. A platform's
calls are loaded when first asked for; the search loads one small table. That table is made by `npm run compile` and never while
somebody waits: when the one on your machine was made beside older shared data, the shared one answers, and yours is asked only
about platforms that are nowhere else, until you compile again.

`events("shopify")` gives what a platform tells you of by itself, with the vendor's own name for each event: `{ id, says, record }`.
An empty list means none was found in its descriptions, not that there are none.

`catalogue/names.json` holds the names people use for a platform or a part of one, and which calls belong to that part. Every
platform's own name and id work without being listed there. `named` gives the products a sentence names, each by its own name.

`absent("post a journal in SAP S/4HANA")` gives the platforms a sentence names that are not in the catalogue, or only partly, each
with why and with what to do instead: bring the vendor's own file (see below). `absentText` puts it in words. The list is
`catalogue/missing.json`.

## Ids

An id is `<platform>.<api>.<record>.<action>`: `xero.accounting.invoices.create`, `github.issues.comments.list`. The platform is
its name in `catalogue/platforms.json`. The api is there only where a platform has more than one. The record is the fixed
words of the path, in small letters with dashes, without versions and without the start that says nothing (`/crm/objects`).
The action is `list` or `get` for GET, `create` for POST, `replace` or `update` for PUT and PATCH, `delete` for DELETE, unless
the last word of the path or the vendor's own name for the call says what is done: `cancel`, `send`, `search`. Where two calls
come out the same, the words that tell them apart are added (`list-by-project`), and only then a number. An id depends on the
vendor's paths alone, so it stays the same when the catalogue is made again. The vendor's own name for a call is kept as
`alias`, and `get("github.issues/create")` works too.

## What each call says

- **effect**: `read`, `create`, `change`, `delete`, `send`, `money` or `access`, by the rules in `tools/effect.ts`. In doubt it is
  not a read. A GET is a read unless the address and the vendor's words both say it does something (`GET /invoices/{n}/email`).
  `npm run effects` gives the score against calls marked by hand in `test/effects.json`. Its second sample was drawn and marked
  before anyone saw what the catalogue said; `first` keeps what it said then.
- **record**: the kind of record, one name for all calls on it, in the vendor's words. The path gives the word; the names of
  the vendor's shapes, headings and calls say how it is written out, so `/pulls` is a "Pull request". `stated` in
  `index.json` counts how many come from a shape or heading (`kinds`), from the vendor's name for the call (`words`), and
  the rest only from the path.
- **scopes**: the rights it needs, as the vendor states them. Any one of the list is enough, the least first. Rights needed
  together are one entry, joined by ` + `: `read:packages + write:packages`. `src/catalogue/scopes.ts` has `enough` to check
  them and `scopesFor` for the fewest that cover a set of calls. Rights a vendor has split since its description was written
  stand in `catalogue/rights.json`, with the page that says so; the new ones come first. No `scopes` means the vendor states none, not that none are
  needed.
- **params**: with `list` where a list is written in one go: `","` for commas, `"[]"` for `name[]=`. Without it the name is
  repeated.
- **body**: what can be sent. An id the platform sets itself is left out of the record that is sent, and kept where a part of it
  points at another record: `service: { id, type }`.
  Three marks say where the shape is not the whole truth. `or: true`: another kind of value is taken too, such as a name in
  place of a number. `seen: true`: the names come from an example, so others may exist. `own` on a call: customers add fields
  of their own to this record, with the pattern their names follow and the page that says so (`catalogue/own-fields.json`);
  `ownField(call, "Region__c")` tells such a name from a mistyped one. None of the three is a reason to refuse a plan, only to say so.
- **deprecated**: the vendor says it is retired. It is still found, below the others.
- **pages**: how a long list is walked: what to send, and where the next one is said.

## Make it again

```sh
npm run pull -- --only xero,slack     # fetch those descriptions; --all for every one, after saying how large they are
npm run compile                       # every platform whose files are here
npm run compile -- --only xero
npm run notices                       # catalogue/NOTICE.md, left-out.md and missing.md
```

`catalogue/sources.json` lists every description, where it is, its licence and the hash of the copy that was read. The pull
asks each site's robots.txt first and keeps files in `catalogue/raw/`, which git leaves out. They are read as data only.
The same files give the same bytes in `catalogue/data/`.

Some vendors publish a definition on each reference page and no whole file. For those the kind is `pages` and the address is the
site's own list for programs (`llms.txt`), or the one page that holds everything; only the definitions are taken from them.
Where a vendor has nothing but pages written for people, the kind is `reference`, and the calls are read from the headings and
tables of those pages. A GraphQL source also has `base`, the address its calls go to, and `basePage`, the page that says so.

A file that cannot be read, or a call in it that cannot, is listed in `catalogue/skipped.json` with the reason. The compile step
ends with checks and fails on any of these: an address that is made up (`your-domain`), a blank nobody is asked for, Markdown
escapes in names, a path with a space in it, a required field that is not there, a list written in an unknown way, and the calls in
`catalogue/must.json` without what they must have. Rules in `catalogue/facts/` that name no record, field or call are listed with the
nearest name.

## How the search is measured

`npm run golden` asks the marked questions in `test/golden.json` and `test/plain.json`, and says how many have the right call among
the first five. The search was tuned on both. `test/plain-2.json` was written before its results were seen and is never tuned
on (`npm run golden -- --second`): that figure is the honest one.

## Words and facts

Where a description is under an open licence, short notes from it are kept, and its notice is in `catalogue/NOTICE.md`. Everywhere
else only facts are shipped, with titles written by rule. When you compile on your own machine, `catalogue/local/` holds the
vendors' words as well, for your use; the index prefers it. Git leaves it out. `redistribute` in `index.json` says for each
description which of the two it is, and `catalogue/left-out.md` lists the platforms whose text is left out, with the command that
fetches it.

A few descriptions are not the vendor's but old copies others keep, because the vendor has none in the open. They have `copied`
with the day they were last changed, and `text` says so above the call.

## Your own files

Put a description you have in `own/<platform>/` and compile. It is read by what is in it, kept in `catalogue/local/` only, and its
calls stand beside the shared ones. `catalogue/missing.md` says for each platform which file helps and where to get it.

For a platform that is not in the catalogue at all, put the file in a folder of its own and say what it is called:

```
node tools/own.ts --id oak-ledger --name "Oak Ledger" --file own/oak-ledger/description.yaml
```

The address and the ways to sign in are read from the file; add `--host https://…` where it does not say. The entry is kept in
`own/platforms.json`, which git ignores and the catalogue reads beside its own list. It ends with an error, and a last line that
says why, where the file cannot be used.

## Add a platform

Add it to `catalogue/platforms.json` and its descriptions to `catalogue/sources.json` (`src/catalogue/types.ts` has the fields),
or hand in a group file and run `npm run merge -- <folder>`, which checks every entry, its robots rules and its licence, and
lists what it refuses. Then pull and compile. A new kind of file needs a reader in `tools/read/` that turns it into drafts;
naming, effects, records and rights are the same for all.
