import assert from "node:assert/strict";
import { test } from "node:test";
import { absentText, Catalogue, ownField } from "../../src/catalogue/index.ts";

const c = new Catalogue(undefined, { local: false });
const named = (s: string) => c.absent(s).map((a) => a.name);

test("a platform whose calls are not here is said, with what to do instead", () => {
  for (const [asked, name] of [["post a journal in Sage", "Sage Accounting"], ["sage intacct bill", "Sage Intacct"], ["read a policy from Guidewire PolicyCenter", "Guidewire"], ["acturis", "Acturis"], ["Birdie care visits", "Birdie"], ["Jobber clients", "Jobber"], ["SAP Business One orders", "SAP Business One"], ["SuccessFactors worker", "SAP SuccessFactors"]] as const) assert.deepEqual(named(asked), [name], asked);
  const said = absentText(c.absent("Guidewire claims"));
  assert.match(said, /^Guidewire is not in the catalogue\./);
  assert.match(said, /node tools\/own\.ts --id guidewire/);
});

test("SAP has some of its calls here, and that is said", () => {
  assert.deepEqual(named("create a purchase order in SAP"), ["SAP S/4HANA"]);
  assert.match(absentText(c.absent("SAP S/4HANA invoice")), /only partly in the catalogue\. Only its business partners are here/);
});

test("a platform that is here, and an ordinary word, are not said to be absent", () => {
  for (const asked of ["create a contact in HubSpot", "Sage Expense Management report", "send a message in Slack", "add a gem to the buffer", "check the wave of orders", "find the mode of delivery", "pay a supplier in Xero", "the vertex of a triangle"]) assert.deepEqual(named(asked), [], asked);
});

test("a field a customer added is known by its name", () => {
  const field = (platform: string, name: string) => ownField({ own: c.ownFields(platform) }, name);
  assert.match(field("salesforce", "Region__c")!, /^"Region__c" ends as the fields you add to Salesforce do/);
  assert.match(field("sap-s4hana", "YY1_Colour")!, /YY1_/);
  assert.match(field("bullhorn", "customText12")!, /numbered/);
  assert.equal(field("salesforce", "Regoin"), undefined);
  assert.equal(field("bullhorn", "customer"), undefined);
  assert.equal(field("slack", "anything"), undefined);
});

test("every rule for such names is one that can be read, with the page it comes from", () => {
  for (const p of c.platforms()) for (const o of c.ownFields(p.id)) { assert.doesNotThrow(() => new RegExp(o.like)); assert.match(o.page, /^https:\/\//); assert.ok(o.says); }
});
