// The whole agent as workflows for n8n, with what it takes to put them in and what each part of it became.
import { absent } from "../code/js.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PlatformUse } from "../../blueprint/types.ts";
import type { Option } from "../../options/types.ts";
import type { Problem } from "../../server/api.ts";
import { unsaid, Unwritable } from "../parts.ts";
import { service } from "../service/write.ts";
import { readMe } from "../read-me.ts";
import type { Exporter, Out, Whole, Written } from "../types.ts";
import { allOf, backOf, build, setUpFlow, type One } from "./build.ts";
import { loginName, type Logins } from "./calls.ts";
import { carriesOf, loginsOf } from "./carries.ts";
import type { Workflow } from "./draw.ts";

const V = "2.50.20";
/** The last time what this writes was run in a real n8n: test/exports/n8n/run.ts, all 13 runs of the late invoices sample, and recall.ts, the product recall example, as written at this commit. Say a later day only after running it again. */
const RUN = { on: "2026-12-25", says: "on 25 December 2026, with the late invoices sample (13 runs) and the product recall example (31 runs: 28 of its tests and 3 questions to its handbook), as written at 395115a. All came out as in Patchbay's own. Tests of a clock, a mailbox or time going by were not run there" };
export const out: Out = {
  id: "n8n", name: "n8n", kind: "automation", for: "n8n 2.50 and later 2.x",
  taken: [
    { says: "With n8n's own command: n8n import:workflow --separate --input=workflows", page: "https://docs.n8n.io/hosting/cli-commands/" },
    { says: "Over n8n's API, with set-up.mjs, which is written with it", page: "https://docs.n8n.io/api/" },
  ],
  proved: { level: "run", on: RUN.on, version: `${V}, against the practice platforms, with the late invoices sample and the product recall example as written at 395115a` },
  each: { how: "back", says: "n8n keeps one login for everybody. The sign-in service that is written with it holds each person's own, and makes those calls.", page: "https://docs.n8n.io/credentials/" },
};

/** Where the vendor says how an app or a key is made. */
const pageFor = (whole: Whole, u: PlatformUse) => whole.facts[u.id]?.ways?.find((w) => w.auth === u.auth)?.make;
const made = (whole: Whole, options: Record<string, unknown> = {}): One => build(whole, (options.logins as Logins) ?? "service");

const OPTIONS: Option[] = [{
  id: "logins", group: "people", label: "Whose login is used", at: "logins", depth: 1,
  about: "n8n keeps one login for everybody. A small service that is written with the workflows can hold each person's own instead, and make those calls as them.",
  value: { is: "choice", of: [
    { id: "service", label: "Each person's own, in the sign-in service", about: "It has to run beside n8n, where people can reach it with a browser." },
    { id: "n8n", label: "Each person's own, in n8n", about: "Needs n8n's end-user credentials, a preview in its Enterprise plan." },
    { id: "one", label: "One login for everybody", about: "Whoever talks to the agent can do what that one account can do." },
  ] },
  usual: { is: "service", why: "People can then do no more here than they can in the platform itself" },
}];

export const n8n: Exporter = {
  out, options: OPTIONS,
  plan: (whole) => carriesOf(made(whole)),
  logins: (whole) => loginsOf(made(whole)),
  async write(whole, options = {}): Promise<Written> {
    const all = made(whole, options), carries = carriesOf(all), logins = loginsOf(all), b = whole.blueprint, back = backOf(all), apps = [...new Map(back.map((x) => [loginName(x.whole, x.use), x])).values()];
    const flows = [...(all.tables.length ? [{ file: "set-up", flow: setUpFlow(whole, all.tables).file() }] : []), ...all.workflows];
    const files = flows.map((w) => ({ path: `workflows/${w.file}.json`, text: `${JSON.stringify(w.flow, null, 2)}\n` }));
    files.push({ path: "plan.json", text: `${JSON.stringify({ tables: all.tables.map(({ name, columns }) => ({ name, columns })), order: all.workflows.map((w) => w.file) }, null, 2)}\n` }, { path: "set-up.mjs", text: readFileSync(join(import.meta.dirname, "set-up.mjs"), "utf8") });
    if (b.tests.length) files.push({ path: "tests.json", text: `${JSON.stringify(b.tests, null, 2)}\n` });
    if (back.length) files.push(...service(b.title, back).map((f) => ({ ...f, path: `sign-in/${f.path}` })));
    const next: Written["next"] = [
      ...apps.map(({ whole: w, use: u }) => ({ says: `Make an app of your own at ${loginName(w, u)}`, ...(pageFor(w, u) ? { page: pageFor(w, u)! } : {}) })),
      ...(back.length ? [{ says: "Copy the example settings of the sign-in service", command: "cp sign-in/.env.example sign-in/.env" }, { says: "Fill in sign-in/.env" }, { says: "Start the sign-in service", command: "node --env-file=sign-in/.env sign-in/server.mjs" }] : []),
      ...logins.filter((l) => !apps.some((x) => loginName(x.whole, x.use) === l.name)).map((l) => ({ says: `Make the login "${l.name}" in n8n, of the kind ${l.kind}` })),
      { says: "Make a key for n8n's API", page: "https://docs.n8n.io/api/authentication/" },
      { says: "Put the workflows in", command: "N8N_URL=http://localhost:5678 N8N_API_KEY=... node set-up.mjs" },
      ...allOf(all).map((o) => ({ says: `Open "${o.whole.blueprint.title}: settings" in n8n and fill in what is empty` })),
      ...[...new Set(allOf(all).flatMap((o) => [...Object.values(o.main.began), ...o.flows.flatMap((f) => Object.values(f.starts)), ...Object.values(o.answers?.lines ?? {})]).flatMap((x) => (x.next ? [x.next] : [])))].map((says) => ({ says })),
    ];
    const written: Written = { files, carries, logins, next, checked: [{ how: out.proved.level, says: `The way it is written was run in n8n ${V}, against the practice platforms, ${RUN.says}. This agent's own workflows are held to the shape n8n takes.` }] };
    files.push(readMe(whole, out, written, { "workflows/": "the agent, its tools and what they need, a workflow each", "set-up.mjs": "puts the workflows in, in the right order, and brings them up to date later", "plan.json": "the order they go in, and the data tables they use", "sign-in/": "the service that holds each person's sign-in", "tests.json": "what the agent was tested with" }));
    const wrong = [...unsaid(whole, carries, out, logins), ...(await n8n.check(written))];
    if (wrong.length) throw new Unwritable(`${b.title} cannot be written for n8n: ${wrong.map((w) => `${w.at}: ${w.says}`).join("; ")}`, wrong);
    return written;
  },
  async check(written) {
    const out: Problem[] = [], stop = (at: string, says: string) => out.push({ at, step: "write", level: "stop", says });
    const flows = written.files.filter((f) => f.path.startsWith("workflows/")).map((f) => ({ path: f.path, w: JSON.parse(f.text) as Workflow })), ids = new Set(flows.map((f) => f.w.id));
    for (const { path, w } of flows) {
      const names = new Set(w.nodes.map((n) => n.name));
      if (names.size !== w.nodes.length) stop(path, "two nodes have the same name");
      for (const [from, kinds] of Object.entries(w.connections)) for (const outs of Object.values(kinds)) for (const l of outs.flat()) if (!names.has(from) || !names.has(l.node)) stop(path, `${from} leads to ${l.node}, and one of them is not there`);
      for (const n of w.nodes) {
        const to = (n.parameters.workflowId as { value?: string } | undefined)?.value;
        if (to && !ids.has(to)) stop(path, `${n.name} calls a workflow that is not written`);
        for (const m of JSON.stringify(n.parameters).matchAll(/\$\(\\?["']([^"'\\]+)\\?["']\)/g)) if (!names.has(m[1]!)) stop(path, `${n.name} looks at "${m[1]}", which is not there`);
        if (n.type.endsWith(".code")) try { new Function("$", "$input", "$execution", `return async () => { ${n.parameters.jsCode as string} }`); for (const x of absent(n.parameters.jsCode as string)) stop(path, `the code of ${n.name} calls ${x}, which is not in it`); } catch (e) { stop(path, `the code of ${n.name} does not read: ${(e as Error).message}`); }
      }
    }
    return out;
  },
};

