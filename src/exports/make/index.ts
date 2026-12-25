// The agent for Make: scenarios to bring in, and the program that holds what Make has no place for. Make takes a blueprint in
// from a file and gives nobody else a way to run one, so what is written is held against its published shape and not run there.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Problem } from "../../server/api.ts";
import { unsaid, Unwritable } from "../parts.ts";
import { readMe } from "../read-me.ts";
import { besideOf } from "../standing/carries.ts";
import { eventsIn, standing } from "../standing/write.ts";
import type { Carry, Exporter, Login, Out, Whole, Written } from "../types.ts";
import { flat, MODULES, SERVICE, type Module, type Scenario } from "./draw.ts";
import { mailStarts, scenariosOf } from "./scenarios.ts";

const HELP = "https://help.make.com", MOST = 2 * 1024 * 1024;
export const out: Out = {
  id: "make", name: "Make", kind: "automation", for: "Make, as its help pages described it in December 2026",
  taken: [{ says: "In the Scenario Builder: the three dots, Import blueprint, and the file", page: `${HELP}/blueprints` }],
  proved: { level: "shape", on: "Make's published pages and blueprints that people exported from it. Make cannot be run here", version: "December 2026" },
  each: { how: "back", says: "Make keeps one connection for everybody. The program that is written with it holds each person's own sign-in, and makes the calls.", page: `${HELP}/keys-and-certificates` },
};
const together = (whole: Whole) => standing(whole, { who: "Make", asked: `In Make: the address of the webhook "Somebody asked"`, elsewhere: mailStarts(whole).map((m) => m.key) });

function carriesOf(whole: Whole): Carry[] {
  const b = whole.blueprint, mails = new Set(mailStarts(whole).map((m) => m.key));
  const start = (key: string, s: { on: string; path?: string; where?: string }): Omit<Carry, "at"> | undefined => {
    if (mails.has(key)) return { says: "A scenario of its own watches the mailbox, and hands each mail to the program", how: "own", part: "google-email:triggerWatchNewEmails", so: "It reads a mailbox at Google. For another one, put that app's own watch module in its place and leave the second module as it is." };
    if (s.on === "webhook") return { says: "Taken by the program, at an address of its own", how: "back", part: `/starts/${key}`, so: `Whoever called ${s.path} calls ADDRESS/starts/${key} instead, with the word in KEY as the header x-key.` };
    if (s.on === "file") return { says: "Begun by the program when it is told of the file", how: "back", part: `/starts/${key}`, so: `Nothing watches ${s.where || "the place"} yet. Add a scenario with that store's watch module, and have it post what it found to ADDRESS/starts/${key}.` };
    return undefined;
  };
  return besideOf(whole, "Make", (at) => {
    const [k, name, sub, n] = at.split(".");
    if (k === "model") return { says: "Chosen in the agent's own settings in Make", how: "own", part: "Make AI Agent", so: `A file cannot choose it there. Choose the one nearest to ${b.model.id}. What the agent does with nobody there uses it as well.` };
    if (k === "abilities") return { says: "What the model can do beside its tools", how: "not", so: "No file that Make gives out shows a place for it. Give the agent there a tool that does it." };
    if (k === "starts" && b.starts[Number(name)]) return start(name!, b.starts[Number(name)]! as never);
    if (k === "flows" && sub === "starts") { const s = b.flows?.find((f) => f.id === name)?.starts[Number(n)]; return s ? start(`${name}.${n}`, s as never) : undefined; }
    return undefined;
  });
}
const KEY: Login = { platform: "make", name: "Agent service", kind: "API key: the word in KEY, as the header x-key", scopes: [], where: "Make, Credentials, Keys", whose: "one for all" };
function loginsOf(whole: Whole): Login[] {
  const mail = (name: string, may: string): Login => ({ platform: "gmail", name, kind: "Google connection", scopes: [may], where: "Make, Credentials, Connections", whose: "one for all" });
  return [{ platform: "make", name: "AI provider", kind: "connection to the model you choose", scopes: [], where: "Make, Credentials, Connections", whose: "one for all" }, KEY, mail("Mail to people", "send mail"), ...mailStarts(whole).map((m) => mail(m.address ? `Mail to ${m.address}` : "Mail that starts work", "read that mailbox")), ...together(whole).logins];
}

export const make: Exporter = {
  out, plan: carriesOf, logins: loginsOf,
  async write(whole): Promise<Written> {
    const b = whole.blueprint, beside = together(whole), made = scenariosOf(whole), carries = carriesOf(whole), logins = loginsOf(whole), mails = made.slice(2), events = [...new Set(eventsIn(whole).map((e) => whole.platforms[e.platform]?.name ?? e.platform))];
    const files = [...made.map((m) => ({ path: `scenarios/${m.file}.json`, text: `${JSON.stringify(m.scenario, null, 2)}\n` })), { path: "address.mjs", text: readFileSync(join(import.meta.dirname, "address.mjs"), "utf8") }, ...beside.files];
    const name = (i: number) => made[i]!.scenario.name;
    const next: Written["next"] = [
      { says: "Copy the example settings of the program", command: "cp agent/.env.example agent/.env" }, { says: "Fill in agent/.env. Leave ASKED and TELL empty for now" },
      { says: "Start the program where Make and your people can reach it with https", command: "cd agent && npm install && npm start" },
      { says: "Put its address into the scenarios", command: "node address.mjs https://agent.your-company.example" },
      { says: `Make a scenario, choose Import blueprint, and give it scenarios/${made[0]!.file}.json`, page: `${HELP}/blueprints` },
      { says: "Make an API key in Make with the word in KEY, placed in the header x-key, and choose it in every HTTP module", page: `${HELP}/keys-and-certificates` },
      { says: "Open Somebody asked, add a webhook, and copy its address to ASKED in agent/.env", page: `${HELP}/webhooks` },
      { says: `Open ${flat(made[0]!.scenario.flow).find((m) => m.tools)!.metadata.designer.name} and choose the connection and the model`, page: `${HELP}/make-ai-agent-new-app` },
      { says: `Bring in scenarios/${made[1]!.file}.json the same way. Copy the address of its webhook to TELL, and choose the Google account that writes to people` },
      ...mails.map((m) => ({ says: `Bring in scenarios/${m.file}.json, choose the mailbox it watches, and set how often it looks`, page: `${HELP}/schedule-a-scenario` })),
      ...(events.length ? [{ says: `Give ${events.join(" and ")} the address for its events. The program prints it when it starts` }] : []),
      { says: "Start the program again, so that it reads both addresses" }, { says: `Switch on "${name(0)}" and "${name(1)}", to run as soon as data arrives` },
    ];
    const written: Written = { files, carries, logins, next, checked: [{ how: "shape", says: "The scenarios are held against Make's published pages and against blueprints exported from it. They were not run in Make, which needs an account." }, { how: "run", says: "The way the program beside them is written was run on this machine, against the practice platforms. Its own tests come with it: node agent/tests.mjs." }] };
    files.push(readMe(whole, out, written, { "scenarios/": "what Make takes in, a file each", "address.mjs": "puts the program's address into the scenarios", "agent/": "the program that holds the rules, the sign-ins, the questions and the work that waits", "agent/tests.json": "what the agent was tested with" }));
    const wrong = [...unsaid(whole, carries, out, logins), ...(await make.check(written))];
    if (wrong.length) throw new Unwritable(`${b.title} cannot be written for Make: ${wrong.map((w) => `${w.at}: ${w.says}`).join("; ")}`, wrong);
    return written;
  },
  async check(written) {
    const out: Problem[] = [], stop = (at: string, says: string) => out.push({ at, step: "write", level: "stop", says });
    for (const f of written.files.filter((x) => x.path.startsWith("scenarios/"))) {
      if (Buffer.byteLength(f.text) > MOST) stop(f.path, "it is over 2 MB, the most that Make takes in");
      const s = JSON.parse(f.text) as Scenario, all = flat(s.flow), ids = new Set(all.map((m) => m.id));
      if (ids.size !== all.length) stop(f.path, "two modules have the same number");
      // What a module looks at has to have been before it: in the line it stands in, or the agent whose tool it is.
      const walk = (flow: Module[], before: ReadonlySet<number>) => {
        const had = new Set(before);
        for (const m of flow) {
          const name = m.metadata.designer.name ?? m.module, seen = m.tools ? new Set(had) : had;
          if (MODULES[m.module] !== m.version) stop(f.path, `${name} is ${m.module} ${m.version}, which Make is not known to have`);
          for (const x of JSON.stringify([m.mapper, m.filter ?? null]).matchAll(/\{\{(\d+)\./g)) if (!seen.has(Number(x[1]))) stop(f.path, `${name} looks at module ${x[1]}, which is not before it`);
          const names = (m.tools ?? []).map((t) => t.name); if (new Set(names).size !== names.length) stop(f.path, `${name} has two tools of the same name`);
          for (const t of m.tools ?? []) walk(t.flow, new Set([...had, m.id]));
          for (const r of m.routes ?? []) walk(r.flow, new Set([...had, m.id]));
          if (m.onerror) { walk(m.onerror, had); if (m.onerror.at(-1)?.module !== "builtin:Ignore") stop(f.path, `what is done when ${name} fails has no end`); }
          had.add(m.id);
        }
      };
      walk(s.flow, new Set());
      if (all.some((m) => String(m.mapper?.url ?? SERVICE).startsWith("http://"))) stop(f.path, "it asks over http, which anybody on the way can read");
    }
    return out;
  },
};
