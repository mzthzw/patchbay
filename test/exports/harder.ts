// Days that do not go well, made from the first test of the late invoices: what is written out must do then what the engine does.
import type { Test } from "../../src/blueprint/types.ts";

export function harder(tests: Test[]): Test[] {
  const change = (more: Partial<Test>, edit: (t: any) => void = () => {}): Test => { const t = { ...structuredClone(tests[0]!), ...more }; edit(t); return t; };
  const all: [string, Test][] = [
    ["a reminder over 5,000 pounds is asked of a credit manager", change({}, (t) => { t.given["xero.Invoice"][0].AmountDue = 9000; t.people = { tom: { id: "U0TOM", name: "Tom Reed", email: "tom@bramwell.example" } }; })],
    ["Xero is down for the read", change({ weather: [{ platform: "xero", does: "is down" }] })],
    ["Xero is down once the email is sent", change({ weather: [{ platform: "xero", does: "is down", call: "xero.accounting.invoices.history.create" }] })],
    ["Slack says no", change({}, (t) => { delete t.given["slack.Channel"]; })],
    ["Xero limits calls and then takes them", change({ weather: [{ platform: "xero", does: "limits", times: 2 }] })],
    ["the person has no right to email invoices", change({}, (t) => { t.person.rights = { xero: { calls: { "xero.accounting.invoices.email": "no" } } }; })],
    ["it is paid already", change({}, (t) => { t.given["xero.Invoice"][0].AmountDue = 0; })],
  ];
  return all.map(([name, t]) => ({ ...t, name }));
}
