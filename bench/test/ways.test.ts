import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentRow } from "../../src/server/api.ts";
import type { Connection } from "../../src/server/connect.ts";
import { unfinished, ways } from "../src/app/ways.ts";

const agent = (name: string, changed: string, written?: string): AgentRow => ({ name, title: name, job: "", platforms: [], fronts: [], host: "local", changed, state: { step: "job", problems: 0, ...(written ? { written: [{ to: "project", path: written, at: changed, revision: "1", changed: false }] } : {}) } });
const joined = (platform: string, state: Connection["state"], whose: Connection["whose"] = "person"): Connection => ({ platform, state, whose, agents: [], needs: [], ways: [] });
const nameOf = (id: string) => ({ docusign: "DocuSign", xero: "Xero" })[id] ?? id, none = { agents: null, library: null, connections: null, nameOf };
const said = (k: Partial<Parameters<typeof ways>[0]>) => ways({ ...none, ...k }).map((w) => w.says);

test("three ways on, and nothing said of what is not known", () => { assert.deepEqual(ways(none).map((w) => w.name), ["Agents", "Library", "Connections"]); assert.deepEqual(said({}), [undefined, undefined, undefined]); });
test("the one worked on last is the one to carry on with", () => { assert.deepEqual(unfinished([agent("a", "2026-12-01"), agent("b", "2026-12-03", "out/b"), agent("c", "2026-12-02")]).map((a) => a.name), ["c", "a"]); });
test("how each stands", () => {
  assert.equal(said({ agents: [agent("a", "1"), agent("b", "2", "out/b")] })[0], "2 made, 1 not finished"); assert.equal(said({ agents: [agent("b", "2", "out/b")] })[0], "1 made, all finished"); assert.equal(said({ agents: [] })[0], "None made yet");
  assert.equal(said({ library: { platforms: 643, jobs: 632 } })[1], "643 platforms, 632 jobs to start from");
  assert.equal(said({ connections: [joined("xero", "connected"), joined("xero", "connected", "service")] })[2], "1 signed in, used for trying agents");
});
test("only what needs a person has weight and something to do", () => {
  const all = ways({ ...none, agents: [], connections: [joined("docusign", "broken"), joined("xero", "connected")] }); assert.deepEqual(all.map((w) => !!w.loud), [false, false, true]);
  assert.deepEqual([all[2]!.says, all[2]!.act], ["1 signed in, DocuSign signed out", { says: "Sign in to DocuSign", to: "/connections/docusign" }]);
});
