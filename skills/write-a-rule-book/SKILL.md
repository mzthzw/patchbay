---
name: write-a-rule-book
description: Turn a company's policy into a Patchbay rule book (rules/<name>.yaml) that is held to by code, and check it. Use when somebody gives a policy, a list of dos and don'ts, approval limits or a sign-off table for an agent, or asks to change, test or explain rules that are already there.
---

# Write a rule book

A rule book is a file, `rules/<name>.yaml`. Each rule says what it watches, when it applies and what then happens. Code holds an agent to it on every call and every answer, whatever the model decides. A rule that cannot be worked out stops the call and says why.

The example to copy from is `skills/write-a-rule-book/example/rules/payables.yaml`, taken from `skills/write-a-rule-book/example/rules/policies/supplier-payments.md`. What you write goes in `rules/`, which is the person's own.

## With a document

1. `patchbay rules draft <policy file> --book <name>` shows the first clause and what is already in the book.
2. Answer that clause and no other:
   - with rules: `--give '<a JSON list of rules>'`. Each needs `from.quote`, the words of the clause it comes from, copied and not reworded. A quote that is not in that clause is refused.
   - with none: `--none "<why this clause makes no rule>"`, for a clause that only explains or is about people.
3. The next clause is shown. Go on until it says it is done. Run it again after the document changes and only the clauses that changed come back.
4. `patchbay rules check <book>`, and put right everything it says is wrong.
5. Show the person the rules in words (`patchbay rules show <book>`), the clauses that made none, and every place where you had to choose what the policy meant.

Do not fill a gap in the policy yourself. If it says "large payments" with no figure, ask for the figure.

Without a document, ask what must never happen, who must agree to what and up to how much, and what has to be looked up first. Then write the file and start at step 4.

## One rule

```yaml
- id: AP-29                       # kept for good; never given to another rule
  says: Only an approved bill is paid.
  from: { file: policies/supplier-payments.md, at: "6.1", quote: "Only a bill that has been approved in Xero is paid" }
  on: xero.accounting.payments.create
  when: bill.is != "AUTHORISED"   # when the rule bites, not when all is well
  then: { do: stop, tell: "This bill has not been approved in Xero yet." }
```

`on` is a call id with `*` for any part, an effect (`read`, `create`, `change`, `send`, `money`, `delete`), `write` for any effect but read, a kind of record (`xero.Invoice`), `answer` for what is said to a person, or `start`. Several go in a list. Find call ids with `patchbay find`; never guess one. Name every call that can do the same thing: a rule on `invoices.create` alone does not see `invoices.upsert`, and the check says so.

`then` is one of:

| do | What it is for |
|---|---|
| `stop` | It may not happen. `tell` is what the person hears, and should say what to do instead. |
| `ask` | Somebody must agree. `who` is `{ group: ... }`, `{ table: approvers.who }` or a list, asked in that order. `within: 3 working days`, `late`, and `not` for people whose yes does not count. |
| `need` | Another call must have been made first, with `that` holding over its answer. |
| `limit` | At most so many, or so much, in a conversation or for a person, day or month. |
| `set` | Puts a value in a field, `= ` first if it is worked out. |
| `hide` | Fields that neither the model nor the log may see. |
| `only` | Of a list that was read, only the rows this holds for. |
| `look` | A table decides. |
| `say` | Something told to the model with the result. |
| `allow` | Goes ahead without the asking the agent would do. |

If two rules can both apply and do different things, say which wins with `beats`, or `also` where both are meant to ask. If you do not know which should win, that is a question for the person.

## Conditions

```text
amount > 5000 GBP and supplier.new
status in ["DRAFT", "SUBMITTED"]
any(lines, AccountCode is empty)
sum(lines, LineAmount) + tax != Total
pay_on < today + 2 working days
bill.due <= today + 1 month or person.email == bill.owner
count(earlier("xero.accounting.invoices.list").Invoices) == 0
```

They read and compare, and do nothing else. A rule with no `when` always applies. Text goes in quotes, dates are written `2026-12-31`, and a bare number beside money is in the book's `currency`.

Give what the rules speak of a plain name under `facts`, so the rules read as the company would say them and hold still when the platform changes:

- `at` takes it from the call's own fields: `money(Invoices[0].Total, Invoices[0].CurrencyCode)`.
- `read` looks it up, only when a rule needs it: `{ call: ..., with: { InvoiceID: "= InvoiceID" }, give: "Invoices[0].Status" }`. `give` sees only what that call answered. In `with`, `= ` first gives a value as it is, and `{…}` puts one inside a text, as in a tool: `where: "Contact.ContactID == Guid(\"{client.id}\")"`. Where the value is not there, nothing is looked up and the call stops. Text with braces of its own goes in quotes after `= `.
- `else` stands in when it is not there. Leave it out unless being absent has a plain meaning: with no `else`, the call stops, and that is the safe side.
- A fact cannot use another fact in `at` or `give`. Put what is worked out from facts under `words`: `the payment: money(Amount, bill.currency)`, then write `the payment > 10000` with no brackets.

## Tables

Use one when the answer turns on a figure or on two or more things together, such as who approves what. Write cells as `up to 1000`, `over 1000 up to 10000`, `over 50000`, `not GB`, `any`. `pick: only` when one row may fit, `first` when order matters. The check finds gaps, overlaps and rows never reached, each with a case that shows it.

## Rules that are only sentences

"Be courteous about late payment" has no condition. Leave `when` out and set `on: answer`: the model is told it, and a second reader checks each answer against it. Use this only for what cannot be worked out. "Never quote a price over the list price" can be worked out, so write the condition.

## A rule that changes on a day

Do not edit it. End the old one (`ends: 2026-12-31`) and start a new one with its own id (`starts: 2027-01-01`). If a case goes by the rules of the day it began, set the book's `day` to the fact that holds that date.

## Before you say it is done

- `patchbay rules check <book>` has nothing marked wrong. It also says what it could not tell; look at those yourself.
- Try the ordinary case and one on each side of every limit: `patchbay rules try <book> --call <id> --given '<json>'`. A book that stops everything passes the check and is useless. It says who has to agree and by when. `--facts '{"refund":"25.01 GBP"}'` sets a fact by hand, and `--before '<json>'` gives the calls made earlier, for a rule that counts or needs one.
- Give the rules that matter most `tests`, so a later change that breaks one is caught.
- For a book in use, `patchbay rules whatif <book> --past <file> --to <changed book>` shows which past calls would have come out differently.
- Tell the person which rules are held by code and which only by the second reader.
