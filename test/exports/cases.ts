// A book, conditions that use every part of the language, and calls to try them on. Everybody in it is invented.
import type { RuleBook } from "../../src/rules/types.ts";

export const place = { call: "xero.accounting.invoices.create", platform: "xero", record: "Invoice", effect: "create" as const };

export const book: Omit<RuleBook, "rules"> = {
  patchbay: 1, name: "payables", title: "Payables", about: "Bills and who agrees to them.",
  currency: "GBP", rates: { to: "GBP", on: "2026-06-01", each: { EUR: 0.85, USD: 0.75 } },
  calendar: { zone: "Europe/London", week: "mon-fri", hours: "09:00-17:30", off: ["2026-08-31", "2026-12-25"] },
  facts: {
    amount: { type: "money", about: "What the bill comes to", currency: "GBP", at: { "xero.*": "Total" } },
    country: { type: "choice", about: "Where the supplier is", choices: ["GB", "IE", "FR", "DE"], at: "Contact.Country", else: "GB" },
    due: { type: "date", about: "When it is due", at: "DueDate" },
    "supplier.new": { type: "yes/no", about: "Whether we have paid them before", read: { call: "xero.accounting.contacts.get", with: { ContactID: "= Contact.ContactID" }, give: "Contacts[0].IsNew" } },
    supplier: { type: "text", about: "What the supplier is called", at: "Contact.Name", else: "nobody" },
    lines: { type: "list", about: "The lines", at: "LineItems", of: { amount: { type: "money", about: "Line total", currency: "GBP" }, code: { type: "text", about: "Account" }, share: { type: "number", about: "Part", range: [0, 1], else: 0 } } },
    updated: { type: "moment", about: "When it was last touched", at: "Updated" },
    count: { type: "whole", about: "How many", range: [0, 50] },
  },
  words: { "small bill": "amount < 500", "far away": "country not in [\"GB\", \"IE\"]", "odd bill": "far away and not small bill" },
  tables: [
    { id: "approvals", about: "Who agrees to what", pick: "first", in: [{ name: "amount", type: "money", currency: "GBP" }, { name: "country", type: "choice", choices: ["GB", "IE", "FR", "DE"] }], out: [{ name: "level", type: "number" }, { name: "ask", type: "who" }, { name: "most", type: "money" }, { name: "free", type: "yes/no" }],
      rows: [{ if: { amount: "up to 500", country: "GB or IE" }, then: { level: 0, free: "yes" } }, { if: { amount: "over 500 up to 2000" }, then: { level: 1, ask: "managers", most: "2000 GBP" } }, { if: { amount: "over 2000", country: "not GB" }, then: { level: 3, ask: "directors, finance" } }, { if: { amount: "over 2000" }, then: { level: 2, ask: "finance" } }] },
    { id: "season", about: "What time of year it is", pick: "only", in: [{ name: "due", type: "date" }], out: [{ name: "name", type: "text" }], rows: [{ if: { due: "from 2026-06-01 up to 2026-06-30" }, then: { name: "June" } }, { if: { due: "from 2026-06-30 up to 2026-09-01" }, then: { name: "Summer" } }] },
    { id: "all codes", about: "Every note that fits", pick: "all", in: [{ name: "count", type: "whole", range: [0, 50] }, { name: "new", type: "yes/no", is: "supplier.new" }], out: [{ name: "say", type: "text" }], rows: [{ if: { count: "over 3" }, then: { say: "many" } }, { if: { new: "yes" }, then: { say: "new" } }, { if: { count: "1 or 2 or from 7 to 9" }, then: { say: "some" } }] },
  ],
};

export const conditions = `
amount > 5000
amount > 5000 GBP
amount > 5000 EUR
amount <= 499.99 or country == "FR"
500 < amount <= 2000
amount between 100 and 1000
amount is not over 250 USD
amount <= 500
amount >= 500
amount < 500
Total <= 500
Total >= 500
Total > 499
due <= 2026-06-19
due >= 2026-06-19
due < 2026-06-19
count <= 4
round(0.5) == 1
round(-2.5) == -3
round(2.5) == 3
amount * 2 > 900
amount * 5% >= 25
amount / 3 > 100 GBP
amount - 100 > 0
amount + 10 EUR > 500
amount + Total > 100
amount / 10 GBP > 50
100 / amount > 1
amount == Total
Total > 500
Total == "500"
Total + 1 > 500
Total / 0 > 1
-Total < 0
Reference + "-A" like "*42-A"
Reference starts with "INV"
Reference ends with "0042" and Reference contains "-"
Reference in ["INV-0042", "INV-7"]
Reference is empty
Reference is not empty and lower(Reference) == "inv-0042"
length(Reference) > 6
upper(Reference) != Reference
country in ["GB", "IE"]
country not in ["GB", "IE"] and amount > 100
not (country == "GB")
country = "gb"
small bill
not small bill
odd bill
odd bill or due < today
due < today
due < today + 30 days
due < today + 5 working days
due - today > 10 days
due - today == 1 month
due is a working day
due + 1 month > 2026-07-31
due + 1 year > 2027-06-30
due + 2 weeks is not a working day
due at 09:00 < now
(due at 17:30) - now > 48 hours
now + 3 working hours > due at 09:00
now + 36 hours > due
now - 90 minutes < now
days(today, due) > 14
working_days(today, due) >= 10
working_days(due, today) < 0
working_days(today, due) == 4
weekday(due) == "Friday"
weekday(due) in ["Saturday", "Sunday"]
month(due) == 6 and year(due) == 2026 and day(due) > 15
month_end(due) == due
date(Updated) == 2026-06-14
Updated < now
updated < now
updated + 2 hours > now
now - updated > 1 day
2 hours + now > updated
updated == due
due + 2 * 1 day > today
count * 1 day > 3 days
2 hours + due > today
country in ("GB", "IE")
country = "GB"
country == "FR" and Nope > 5
country == "GB" and Nope > 5
Updated > 2026-06-01
largest(due, today) == due
smallest(amount, 1000 GBP) < 1000 GBP
largest(LineItems.LineAmount) > 100
count(lines) > 2
count(lines, amount > 100) >= 1
sum(lines, amount) > 500
sum(lines, amount) == amount
sum(LineItems.LineAmount) > 500
sum(LineItems, Quantity * UnitAmount) != Total
sum(lines, share) > 0.5
any(lines, amount < 0)
any(lines, code == "400" and amount > 50)
any(LineItems, Quantity > 1 and Total > 500)
every(lines, amount > 0)
every(lines, code is not empty)
every(LineItems, any(Tags, item == "ok"))
LineItems[Quantity > 1] is not empty
count(LineItems[Quantity > 1]) == 1
LineItems[0].Quantity == 2
LineItems[5].Quantity == 2
LineItems[-1].Quantity == 1
first(LineItems).Description contains "chair"
last(LineItems.AccountCode) == "400"
2 / 3 == 0.666666666667
-2 / 3 == -0.666666666667
count(unique(LineItems.AccountCode)) == 1
abs(Total) >= 500
abs(amount) >= 500 GBP
round(Total / 3, 2) == 166.67
round(Total, -2) == 500
round(amount / 3, 2) == 166.67 GBP
or(Discount, 0) > 5
or(Reference, "none") == "none"
money(Total, CurrencyCode) > 400 GBP
convert(amount, "EUR") > 500 EUR
amount(amount) > 400
currency(amount) == "GBP"
currency(money(Total, CurrencyCode)) == "EUR"
supplier.new
supplier.new and amount > 1000
supplier == "Marlow Fenn"
supplier like "* fenn" and supplier.new
amount > 1000 and supplier.new
not supplier.new or small bill
look("approvals").level >= 2
look("approvals").free is empty
look("approvals", amount: 3000 GBP).level == 2
look("approvals", amount: Total, country: "FR").level == 3
look("approvals").most >= amount
look("season").name == "June"
count(look("all codes")) > 0
look("all codes").say contains "many"
earlier("xero.accounting.contacts.get").Contacts[0].IsSupplier
earlier("xero.accounting.payments.get").Amount > 5
done("xero.*.get") and not done("slack.*")
person.email like "*@hollowbrook.example"
person.groups contains "finance"
person.name == Contact.Name
setting.limit < Total
setting.nothing is empty
call.effect == "create" and call.record == "Invoice"
sent["Purchase order"] is empty
sent.Total > 100
Contact.Address.City == "Leeds"
Contact.ContactID == "c-1" or Nope.Deep > 5
Nope > 5
Nope > 5 and Total > 100
Total > 100 and Nope > 5
Nope > 5 or Total > 100
not Nope
Nope is empty
Nope == none
count > 3
count + 1 == 5
yes
Paid
Paid == yes
Paid is no
Paid and Total > 0
Tags contains "ok"
Tags == "ok"
"o" in Reference
0.1 + 0.2 == 0.3
1 / 3 * 3 == 1
2 weeks > 10 days
1 month > 10 days
item > 3
3 days + due > today
Nope > supplier.new
Nope + supplier.new > 3
Nope in [supplier.new, 3]
supplier.new in [Nope, Total]
Nope starts with supplier.new
Tags contains supplier.new
[Nope, supplier.new] contains 3
LineItems[Nope].Quantity > 1
round(Total, Nope) > 1
convert(amount, CurrencyCode) > 1 EUR
convert(Nope, supplier.new) == 1
days(Nope, supplier.new) > 1
working_days(Nope, supplier.new) > 1
largest(Nope, supplier.new) > 1
Nope == supplier.new
look("approvals", amount: Nope, country: supplier.new).level == 1
any([1, 2, 3], item > 2)
sum([1.1, 2.2, 3.3]) == 6.6
`.trim().split("\n");

export const cases: Record<string, unknown>[] = [
  { Total: 500, Reference: "INV-0042", CurrencyCode: "GBP", DueDate: "2026-06-19", Updated: "2026-06-14T09:30:00Z", Paid: false, count: 4, Tags: ["ok", "new"], Contact: { ContactID: "c-1", Name: "Hollowbrook Joinery", Country: "GB", Address: { City: "Leeds" } },
    LineItems: [{ Description: "Oak chair", Quantity: 2, UnitAmount: 200, LineAmount: 400, amount: 400, code: "400", AccountCode: "400", share: 0.4, Tags: ["ok"] }, { Description: "Delivery", Quantity: 1, UnitAmount: 100, LineAmount: 100, amount: 100, code: "400", AccountCode: "400", Tags: ["no", "ok"] }] },
  { Total: 7250.5, Reference: "", CurrencyCode: "EUR", DueDate: "2026-06-30T16:00:00+02:00", Updated: "2026-06-13T23:30:00Z", Paid: true, count: "7", Tags: "ok", Contact: { ContactID: "c-2", Name: "Marlow Fenn", Country: "FR" },
    LineItems: [{ Description: "Survey", Quantity: 1, UnitAmount: 7250.5, LineAmount: 7250.5, amount: 7250.5, code: "412", AccountCode: "412", share: 1 }] },
  { Total: "1999.99", Reference: "inv-7", CurrencyCode: "GBP", DueDate: "/Date(1750636800000+0000)/", Updated: "2026-06-15T11:59:00", Paid: "yes", count: 51, Tags: [], Contact: { ContactID: "c-3", Country: "gb " }, LineItems: [] },
  { Total: -40, Reference: 42, DueDate: "2026-02-30", Updated: "2026-05-31", Paid: "maybe", count: 2.5, Tags: ["x"], Contact: { ContactID: "c-4", Country: "US" }, LineItems: [{ Quantity: "3", UnitAmount: "10", LineAmount: 30, AccountCode: "400" }, { Description: "No amount", Quantity: 1 }] },
  { Total: { amount: 620, currency: "EUR" }, Reference: "INV-0099", CurrencyCode: "euro", DueDate: "2026-08-31", Discount: 10, count: 0, Contact: null, LineItems: { Quantity: 1, UnitAmount: 5, amount: "12.50", code: "" } },
  { Total: { amount: 100, currency: "CHF" }, DueDate: "2026-12-25", Paid: null, count: 1, "Purchase order": "PO 7", Contact: { Country: "IE" }, LineItems: [{ amount: { amount: 60, currency: "EUR" }, code: "1", share: 3 }, { amount: 5, code: "2" }] },
  { Total: 0, Reference: "x".repeat(90), DueDate: "2026-06-15", Updated: "2026-06-15", count: 9, Tags: [["ok"], "ok"], LineItems: [1, 2, 3] },
  {},
  { Total: 12345678901234567890, Reference: ["INV-0042"], DueDate: "15/06/2026", Contact: "Hollowbrook", LineItems: "none", Tags: { ok: true }, Paid: 1, count: "four" },
  { Total: "0.1", Reference: "Cafe\u0301-0042", DueDate: "2027-03-28", Updated: "2026-10-25T00:30:00Z", count: 8, Contact: { Country: "DE", ContactID: "c-9", Name: "Ines Okafor" }, LineItems: [{ Quantity: 0, UnitAmount: 0, LineAmount: 0, amount: 0, code: "400" }] },
];

export const moment = (fields: Record<string, unknown>) => ({
  fields, today: "2026-06-15", now: Date.parse("2026-06-15T14:20:30Z"),
  person: { id: "p-1", name: "Ines Okafor", email: "ines@hollowbrook.example", groups: ["finance"] },
  setting: { limit: 1000 }, call: { id: place.call, platform: "xero", record: "Invoice", effect: "create" },
  before: [{ call: "xero.accounting.contacts.get", given: { ContactID: "c-1" }, got: { Contacts: [{ ContactID: "c-1", IsSupplier: true }] }, at: "2026-06-15T14:00:00Z" }],
  known: (fields.Contact as { ContactID?: string } | null)?.ContactID === "c-2" ? { "supplier.new": true } : (fields.Contact as { ContactID?: string } | null)?.ContactID === "c-1" ? { "supplier.new": "no" } : (fields.Contact as { ContactID?: string } | null)?.ContactID === "c-3" ? { country: null } : {},
});

/** Rules of every kind, for the whole of judging. */
export const rules: RuleBook["rules"] = [
  { id: "P-01", says: "Bills over 5,000 pounds need a director.", from: { file: "payables-policy.md", at: "4.2" }, on: "xero.accounting.invoices.create", when: "amount > 5000", then: { do: "ask", who: { group: "directors" }, within: "2 working days", late: { do: "stop" }, not: "person.email" } },
  { id: "P-02", says: "A new supplier is agreed by finance.", on: "create", when: "supplier.new", then: { do: "ask", who: { group: "finance" }, not: "person.email" } },
  { id: "P-03", says: "Nothing is paid to a country we do not deal with.", on: "write", when: "country == \"DE\"", then: { do: "stop", tell: "We do not pay suppliers in Germany" } },
  { id: "P-04", says: "Every bill has a due date thirty days on.", on: ["xero.Invoice"], when: "DueDate is empty", then: { do: "set", field: "DueDate", to: "= today + 30 days" } },
  { id: "P-05", says: "Bills are drafts.", on: "xero.accounting.invoices.*", then: { do: "set", field: "Status", to: "DRAFT" } },
  { id: "P-06", says: "The supplier was looked up first.", on: "xero.accounting.invoices.create", then: { do: "need", call: "xero.accounting.contacts.get", with: { ContactID: "= Contact.ContactID" }, that: "Contacts[0].IsSupplier and not supplier.new", tell: "Look the supplier up first" } },
  { id: "P-07", says: "No more than 10,000 pounds a day.", on: "xero.accounting.invoices.create", then: { do: "limit", most: 10000, of: "amount", per: "day", currency: "GBP" } },
  { id: "P-08", says: "Three bills in one conversation.", on: "xero.accounting.invoices.create", then: { do: "limit", most: 3, of: "calls", per: ["conversation", "person"] } },
  { id: "P-09", says: "The table says who agrees.", on: "xero.accounting.invoices.create", then: { do: "look", table: "approvals" } },
  { id: "P-10", says: "Urgent bills pass the table by.", on: "xero.accounting.invoices.create", when: "Reference like \"INV-00*\"", then: { do: "allow" }, beats: ["P-09"] },
  { id: "P-11", says: "Account codes stay with us.", on: "*", then: { do: "hide", fields: ["AccountCode", "BankAccount"] } },
  { id: "P-12", says: "Say that bills are drafts.", on: "answer", when: "done(\"xero.*.create\")", then: { do: "say", text: "Bills are drafts until somebody approves them." } },
  { id: "P-13", says: "Never promise a payment date.", on: "answer", then: { do: "stop", tell: "It promised a date" } },
  { id: "P-14", says: "Bank details are not told.", on: "answer", then: { do: "hide", fields: ["BankAccount"] } },
  { id: "P-15", says: "Two agree to big foreign bills.", on: "write", when: "far away and amount > 3000 GBP", then: { do: "ask", who: [{ group: "finance" }, { table: "approvals.ask" }] } },
  { id: "P-16", says: "In June only.", on: "write", when: "count > 6", then: { do: "stop", tell: "Too many in June" }, starts: "2026-06-01", ends: "2026-06-30" },
  { id: "P-17", says: "From July.", on: "write", then: { do: "stop", tell: "Not from July" }, starts: "2026-07-01" },
  { id: "P-18", says: "The payment tool is for finance.", on: "tool pay_*", when: "not (person.groups contains \"finance\")", then: { do: "stop", tell: "Finance only" } },
  { id: "P-19", says: "Drafts have no reference of their own.", on: "write", when: "amount < 0", then: { do: "set", field: "Reference", to: "= \"CR-\" + Contact.ContactID" } },
  { id: "P-21", says: "Only drafts are made.", on: "create", when: "Status != \"DRAFT\"", then: { do: "stop", tell: "It must be a draft" } },
  { id: "P-22", says: "Until May.", on: "write", then: { do: "stop", tell: "Not before June" }, ends: "2026-05-31" },
  { id: "P-20", says: "The wording of a reference is plain.", on: "create", held: "read", then: { do: "stop", tell: "The reference is not plain" } },
];
