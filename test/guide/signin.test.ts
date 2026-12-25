// Signing in from the guide: the screen steps aside for it and comes back, nothing typed there is seen here, and it can wait.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { local } from "../../src/guide/local.ts";
import { Session } from "../../src/guide/session.ts";
import { leavable, wayFor } from "../../src/guide/signin.ts";
import { open } from "../../src/guide/terminal.ts";
import type { Workshop } from "../../src/guide/workshop.ts";
import type { Connection, SignIn } from "../../src/server/connect.ts";

const repo = new URL("../../", import.meta.url).pathname.replace(/%20/g, " "), shelf = shelfAt(repo);
const until = async (what: () => boolean, says: string) => { for (let i = 0; i < 1000; i++) { if (what()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail(`it never said ${says}`); };
const way = (id: string, kind: SignIn["kind"], cannot?: string): SignIn => ({ id, kind, auth: "oauth-code", name: id, as: "person", says: "", steps: [], fields: [], from: "", ...(cannot ? { cannot } : {}) });

/** An agent for Xero whose next question is the sign-in, and a vendor that lets one in when `signIn` says so. */
async function there(signIn: (inside: { let(): void }) => ReturnType<NonNullable<Workshop["signIn"]>>) {
  const root = mkdtempSync(join(tmpdir(), "guide-in-")); mkdirSync(join(root, "agents")); let state: Connection["state"] = "practice"; const asked: unknown[] = [];
  const connections = async (): Promise<Connection[]> => [{ platform: "xero", whose: "person", agents: [], state, needs: [], ways: [way("browser", "public")] }];
  const s = new Session({ ...local(root, { shelf }), connections, signIn: async (platform, how) => { asked.push([platform, how]); return signIn({ let: () => { state = "connected"; } }); } }, { zone: "Europe/London" });
  await s.begin(s.plan("Every Monday at 9 look for overdue invoices in Xero and list them for me.")); await s.answer("connect.xero", "sign-in"); await s.look();
  assert.equal(s.where("connect").next?.id, "connect.xero.wait"); return { s, asked };
}
const screen = () => { const raw: boolean[] = [], input = Object.assign(new PassThrough(), { isTTY: true, setRawMode(on: boolean) { raw.push(on); } }), output = Object.assign(new PassThrough(), { isTTY: true, columns: 100, rows: 30 }); let said = ""; output.on("data", (d) => { said += String(d); }); return { raw, input, output, seen: () => said, press: (k: string) => { said = ""; input.write(k); } }; };

test("one way in is taken as meant, and a choice is left to the person", () => {
  const ways = [way("mcp", "mcp"), way("own", "app"), way("key", "key"), way("robot", "account")];
  assert.equal(wayFor(ways, "sign-in"), "mcp"); assert.equal(wayFor(ways, "keys"), undefined); assert.equal(wayFor(ways.slice(0, 3), "keys"), "key");
  assert.equal(wayFor([way("mcp", "mcp", "Only from an https address"), way("own", "app")], "sign-in"), "own"); assert.equal(wayFor([way("key", "key")], "sign-in"), undefined);
});

test("while the browser is waited for, Ctrl-C and Esc turn back, and no key is heard while something is typed", async () => {
  const { raw, input } = screen(); let stopped = 0, heard = 0;
  const ask = leavable({ say() {}, ask: async () => { heard = input.listenerCount("data"); return "typed"; } }, input as unknown as NodeJS.ReadStream, () => { stopped++; });
  await ask.ask("Key", { secret: true }); assert.equal(input.listenerCount("data"), 1); await ask.ask("Another", { secret: true }); assert.equal(heard, 0, "it listened while a secret was typed");
  input.write("x"); await new Promise((r) => setImmediate(r)); assert.equal(stopped, 0); input.write("\u0003"); await until(() => stopped === 1, "that it stopped"); input.write("\u001b"); await until(() => stopped === 2, "that Esc stops too");
  ask.rest(); assert.equal(input.listenerCount("data"), 0); assert.equal(raw.at(-1), false);
});

test("on the full screen Enter puts the screen away, signs in, and comes back to the next question", async () => {
  const { raw, input, output, seen, press } = screen(); let away: { raw: boolean | undefined; listens: number; said: string } | undefined;
  const { s, asked } = await there(async (inside) => { away = { raw: raw.at(-1), listens: input.listenerCount("data"), said: seen() }; inside.let(); return { ok: true, says: "Xero: signed in to a sandbox as Fernlow Demo" }; });
  const done = open(s, { agent: s.name, input: input as unknown as NodeJS.ReadStream, output: output as unknown as NodeJS.WriteStream, env: { TERM: "xterm-256color", NO_COLOR: "1" } });
  await until(() => /questions? left|nothing left/.test(seen()), "the agent");
  for (let i = 0; i < 40 && s.where().next?.id !== "connect.xero.wait"; i++) await s.decide(s.where().next!.id);
  press("\x0c"); await until(() => /sign in now/.test(seen()), "that Enter signs in"); press("\r"); await until(() => /signed in to a sandbox as Fernlow Demo/.test(seen()), "how it ended");
  assert.deepEqual(asked, [["xero", { by: "sign-in", service: false }]]); assert.equal(away!.raw, false); assert.equal(away!.listens, 0); assert.match(away!.said, /\x1b\[\?1049l/); assert.equal(raw.at(-1), true);
  assert.notEqual(s.where().next?.id, "connect.xero.wait"); press("\x03"); await done; assert.equal(raw.at(-1), false);
});

test("it can wait: the platform goes back to practice, and is not asked about again", async () => {
  const { s } = await there(async () => ({ ok: false, says: "" })); await s.answer("connect.xero.wait", "practice"); await s.look();
  assert.equal(s.blueprint.platforms.find((p) => p.id === "xero")!.on, "practice"); assert.ok(![s.where("connect").next, ...s.where("connect").also].some((a) => a?.id.startsWith("connect.xero")));
  await s.back(); assert.equal(s.where("connect").next?.id, "connect.xero.wait");
});

test("line by line: Enter signs in, and one that did not work says why and is left for later", async () => {
  const { s, asked } = await there(async () => ({ ok: false, says: "Not signed in to Xero. It is tried on practice until then." })), input = new PassThrough(), output = new PassThrough(); let said = ""; output.on("data", (d) => { said += String(d); });
  for (let i = 0; i < 40 && s.where().next?.id !== "connect.xero.wait"; i++) await s.decide(s.where().next!.id);
  const done = open(s, { agent: s.name, input: input as unknown as NodeJS.ReadStream, output: output as unknown as NodeJS.WriteStream, plain: true, env: {} });
  await until(() => /Enter signs in now, l leaves it for later/.test(said), "that Enter signs in"); input.write("\n"); await until(() => /Not signed in to Xero\. It is tried on practice until then\.\n/.test(said), "why"); input.write("q\n"); await done; assert.equal(asked.length, 1);
});
