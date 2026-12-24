// `patchbay connect`: signing in from the terminal. A person types a secret when asked and it is not shown. A coding agent is
// told how things stand and what to ask the person for, and nothing more.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { shopOf, type Shop } from "../cli/engine.ts";
import { Mistake, type Command, type Here, type Result } from "../cli/types.ts";
import type { Connection, SignIn, Started } from "./connect.ts";
import { Refusal } from "./route.ts";
import { PORT, running } from "./start.ts";
import { asker, type Asker } from "./typed.ts";
import { openWindow } from "./window.ts";

const MODELS = { anthropic: "Anthropic", openai: "OpenAI" } as const;
const lineOf = (c: Connection, name: string) => {
  const who = [c.account, c.as].filter(Boolean).join(", "), kind = c.to === "sandbox" ? "a sandbox" : "the real one";
  return `${name}: ${c.state === "connected" ? `signed in to ${kind}${who ? ` as ${who}` : ""}${c.whose === "service" ? ", for work with nobody there" : ""}${c.until && !c.renews ? `, until ${c.until.slice(0, 16).replace("T", " ")}` : ""}` : c.state === "waiting" ? "waiting for somebody to finish signing in" : c.state === "broken" ? `not working. ${c.says ?? ""}` : "not signed in, so it is tried on the practice platform"}${c.state === "connected" && c.says ? `\n  ${c.says}` : ""}${c.missing?.length ? `\n  Not allowed yet, and needed: ${c.missing.join(", ")}` : ""}`;
};
const wayLines = (ways: SignIn[]) => ways.map((w) => `  ${w.id.padEnd(16)}${w.name}. ${w.cannot ?? w.says}${w.fields.length && !w.cannot ? ` Needs ${w.fields.filter((f) => !f.optional).map((f) => f.label).join(", ")}.` : ""}`).join("\n");

/** One that runs already has the port vendors send people back to, so it is asked to do it. */
async function through(shop: Shop): Promise<{ start(id: string, b: object): Promise<Started>; look(id: string, whose: string): Promise<Connection>; close(): Promise<void> }> {
  const there = await running(shop);
  if (there) {
    const ask = async (method: string, path: string, body?: object) => { const r = await fetch(`http://localhost:${there.port}${path}`, { method, headers: { cookie: `patchbay-${there.port}=${there.key}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), v = (await r.json()) as any; if (!r.ok) throw new Mistake(v.error ?? `Patchbay answered ${r.status}`); return v; };
    return { start: (id, b) => ask("POST", `/api/connections/${id}/start`, b), look: async (id, whose) => { const all = (await ask("GET", `/api/connections?platform=${id}`)) as Connection[]; return all.find((c) => c.whose === whose) ?? all[0]!; }, close: async () => {} };
  }
  let port = PORT; const server = createServer((q, r) => {
    const u = new URL(q.url ?? "/", "http://here"); if (q.method !== "GET" || u.pathname !== "/connect/back" || ![`localhost:${port}`, `127.0.0.1:${port}`].includes(String(q.headers.host))) { r.writeHead(404).end(); return; }
    void shop.signins.came(u.searchParams).then((b) => { const e = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`); r.writeHead(b.ok ? 200 : 400, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'", "referrer-policy": "no-referrer", "cache-control": "no-store", connection: "close" }).end(`<!doctype html><html lang="en"><title>${e(b.title)}</title><h1>${e(b.title)}</h1><p>${e(b.says)}</p></html>`); });
  });
  await new Promise<void>((yes, no) => { server.once("error", (e: NodeJS.ErrnoException) => no(e.code === "EADDRINUSE" ? new Mistake(`Something else has port ${PORT}, and vendors send people back to it. Close that, then try again`) : e)); server.listen(PORT, "localhost", yes); });
  port = (server.address() as AddressInfo).port;
  return { start: (id, b) => shop.signins.start(id, b), look: async (id, whose) => { const all = shop.signins.list({ platform: id }); return all.find((c) => c.whose === whose) ?? all[0]!; }, close: () => new Promise((d) => { server.closeAllConnections(); server.close(() => d()); }) };
}

async function model(shop: Shop, who: keyof typeof MODELS, ask: Asker | undefined, forget: boolean): Promise<Result> {
  if (forget) { await shop.vault.delete(`model/${who}`); return { text: `The key for ${MODELS[who]} is forgotten.`, data: { state: "not signed in" } }; }
  if (!ask) throw new Mistake("A key is typed at a terminal, or pasted on the page", ["patchbay"]);
  const key = await ask.ask(`API key for ${MODELS[who]} (it is not shown)`, { secret: true }); if (!key) throw new Mistake("Nothing was typed, so nothing was kept"); if (/\s/.test(key) || key.length > 500) throw new Mistake("That is not a key. It is one word, as the vendor shows it once.");
  await shop.vault.set(`model/${who}`, key); return { text: `Kept: ${await shop.vault.where()}. It has not been tried, since that costs money.`, data: { state: "ready" } };
}

export async function connect(g: Record<string, any>, here: Here, ask: Asker | undefined): Promise<Result> {
  const shop = await shopOf(here), s = shop.signins, person = here.caller === "person", nameOf = (id: string) => shop.shelf.platform(id)?.name ?? id;
  const known = <T>(f: () => T): T => { try { return f(); } catch (e) { if (e instanceof Refusal) throw new Mistake(e.message, ["patchbay find --platforms <words>"]); throw e; } };
  if (!g.platform) { const all = s.list(), m = await shop.models.state(); return { text: `${all.length ? all.map((c) => lineOf(c, c.platform)).join("\n") : "No platform is signed in to. Everything can be made and tried without."}\n\nModels: ${m.filter((x) => x.state === "ready").map((x) => x.through).join(", ") || "none"}`, data: { connections: all, models: m }, next: ["patchbay connect <platform>"] }; }
  const id = String(g.platform), whose = g.service ? "service" as const : "person" as const;
  if ((g.forget || g.check) && !person) throw new Mistake(`Only a person ${g.forget ? "forgets" : "checks"} a sign-in`, [`Ask them to run: patchbay connect ${id} ${g.forget ? "--forget" : "--check"}`]);
  if (id === "anthropic" || id === "openai") { if (!person) { const m = (await shop.models.state()).find((x) => x.through === id)!; return { text: `${MODELS[id]}: ${m.state}`, data: m, ...(m.state === "ready" ? {} : { next: [`Ask the person to run: patchbay connect ${id}`] }) }; } return model(shop, id, ask, !!g.forget); }
  if (g.forget) { const c = await known(() => s.forget(id, whose)); return { text: `${nameOf(id)} is forgotten here, and it was told so where it can be.`, data: c }; }
  if (g.check) { known(() => s.list({ platform: id })); const c = await s.check(id); return { text: c.map((x) => lineOf(x, nameOf(id))).join("\n"), data: c, ok: c.every((x) => x.state === "connected") }; }
  const all = known(() => s.list({ platform: id })), now = all.find((c) => c.whose === whose) ?? all[0]!, ways = now.ways, open = ways.filter((w) => !w.cannot);
  if (!person || (!ask && !g.way)) return { text: `${all.map((c) => lineOf(c, nameOf(id))).join("\n")}\n\nWays in, best first:\n${wayLines(ways)}`, data: all, next: all.some((c) => c.state === "connected") ? [`patchbay test <agent> --on ${now.to ?? "sandbox"}`] : ["Ask the person which they want. They never tell you a secret:", `  they run: patchbay connect ${id} --way ${open[0]?.id ?? "<way>"}`, "  or open the page: patchbay", "  or go on without: everything works on the practice platform"] };
  if (!open.length) throw new Mistake(ways[0]?.cannot ?? "There is no way in from this machine");
  let way = g.way ? ways.find((w) => w.id === g.way) : open.length === 1 ? open[0] : undefined; if (g.way && !way) throw new Mistake(`There is no way in called "${g.way}". There are: ${ways.map((w) => w.id).join(", ")}`);
  if (!ask) throw new Mistake("What it needs is typed at a terminal, or pasted on the page", ["patchbay"]);
  if (!way) { ask.say(open.map((w, i) => `  ${i + 1}  ${w.name}. ${w.says}`).join("\n")); const n = Number(await ask.ask("Which", { was: "1" })); way = open[n - 1]; if (!way) throw new Mistake("That is none of them"); }
  if (way.cannot) throw new Mistake(way.cannot);
  const to = (g.to as "sandbox" | "live" | undefined) ?? (now.sandbox && !["live", "real", "l", "r"].includes((await ask.ask(`A sandbox (${now.sandbox.name}) or the real one`, { was: "sandbox" })).toLowerCase()) ? "sandbox" : "live"), whoseNow = g.service || way.as === "service" ? "service" : "person";
  for (const [i, x] of way.steps.entries()) ask.say(`${i + 1}. ${x.says}${x.at ? ` ${x.at}` : ""}${(x.copy ?? []).map((c) => `\n     ${c.label}: ${c.value}`).join("")}`);
  const fields: Record<string, string> = {}, wants = way.fields.filter((f) => f.name !== "code");
  for (const f of wants) { const v = await ask.ask(`${f.label}${f.optional ? " (may be left empty)" : ""}${f.kept ? " (Enter keeps the one there is)" : ""}${!f.secret && f.example ? `, such as ${f.example}` : ""}`, { secret: f.secret }); if (v) fields[f.name] = v; }
  const t = await through(shop);
  try {
    let r = await t.start(id, { way: way.id, to, whose: whoseNow, fields });
    if ("open" in r) {
      ask.say("Sign in in the browser. If no window opens, open this:"); ask.say(r.open); if (process.env.PATCHBAY_WINDOW !== "none") await openWindow(r.open);
      if (way.fields.some((f) => f.name === "code")) r = await t.start(id, { way: way.id, to, whose: whoseNow, fields: { ...fields, code: await ask.ask("The code it shows", { secret: true }) } });
    } else if ("code" in r) { ask.say(`Type ${r.code} at ${r.at}`); if (process.env.PATCHBAY_WINDOW !== "none") await openWindow(r.at); }
    const c = "connection" in r ? r.connection : await until(() => t.look(id, whoseNow), here.signal);
    return { text: lineOf(c, nameOf(id)), data: c, ok: c.state === "connected", next: c.state === "connected" ? [`patchbay test <agent> --on ${to}`] : [`patchbay connect ${id}`] };
  } catch (e) { if (e instanceof Refusal) throw new Mistake(e.message, [`patchbay connect ${id} --way ${way.id}`]); throw e; } finally { await t.close(); }
}
/** The person is at the vendor's page, for as long as that takes them. */
async function until(look: () => Promise<Connection>, signal: AbortSignal): Promise<Connection> {
  for (;;) { signal.throwIfAborted(); const c = await look(); if (c.state !== "waiting") return c; await new Promise((r) => setTimeout(r, 700)); }
}

export const commands: Command[] = [
  {
    name: "connect", about: "Which platforms and models are signed in to, and signing in. A person types secrets when asked; nobody else is shown or told them", does: "outside",
    args: [
      { name: "platform", about: "A platform, or anthropic for the model. Left out: all of them", type: "text", place: true },
      { name: "way", about: "Which way in, by the id shown", type: "text" }, { name: "to", about: "Which account", type: "text", choices: ["sandbox", "live"] }, { name: "service", about: "An account for work with nobody there, beside the person's own", type: "yes/no" },
      { name: "check", about: "Ask the platform whether the sign-in still works", type: "yes/no" }, { name: "forget", about: "Give the sign-in back and forget it", type: "yes/no" },
    ],
    run: (g, here) => connect(g, here, here.caller === "person" ? asker(here.signal) : undefined),
  },
];
