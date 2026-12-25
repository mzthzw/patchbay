// A Make scenario, as "Export blueprint" gives it, read into steps in words. A module is "app:whatItDoes"; the names of what was
// picked on it stand in metadata.restore, beside those of its logins, which are never read.
import type { Start } from "../../blueprint/types.ts";
import { cap, spaced } from "../../guide/words.ts";
import { address, Clean, keysIn, list, MOST, obj, plainWords, said, secretName, seconds, shown, value, way, table, tooDeep, tooLong, type Seen, type Step } from "./seen.ts";

interface Mod { id: string; app: string; does: string; m: Record<string, any>; p: Record<string, any>; meta: Record<string, any>; raw: Record<string, any>; name: string; routes: Mod[][]; tools: { name: string; about: string; flow: Mod[] }[] }
/** What Make's own small parts do. The others are an app and a verb. */
const OWN: Record<string, string> = table({
  "builtin:BasicFeeder": "Take them one after the other", "builtin:BasicAggregator": "Gather everything into one list", "builtin:BasicRepeater": "Do the next steps several times", "util:TextAggregator": "Gather everything into one text", "util:NumericAggregator": "Add up", "util:TableAggregator": "Gather everything into a table", "json:ParseJSON": "Read the JSON", "json:CreateJSON": "Put it into JSON", "json:TransformToJSON": "Put it into JSON", "json:AggregateToJSON": "Gather everything into JSON",
  "csv:ParseCSV": "Read the CSV", "csv:CreateCSV": "Make a CSV", "csv:CreateAdvancedAggregator": "Gather everything into a CSV", "regexp:HTMLToText": "Take the words out of the page", "regexp:Replace": "Replace part of the text", "regexp:AdvancedParser": "Find the part of the text that is wanted", "regexp:Parser": "Find the part of the text that is wanted", "markdown:Compile": "Turn the text into HTML", "util:ComposeTransformer": "Put the text together", "util:GetVariable2": "Take what was kept", "util:GetVariables": "Take what was kept",
  "builtin:Ignore": "Go on", "builtin:Resume": "Go on", "builtin:Commit": "Stop, and keep what was done", "builtin:Rollback": "Stop, and undo what can be undone", "builtin:Break": "Try again later", "xml:ParseXML": "Read the XML", "archive:CreateArchive": "Pack the files", "util:Switcher": "Turn one word into another", "util:GetVariable": "Take what was kept", "util:Switch": "Turn one word into another",
});
const THINKS = /^(openai-gpt-3|openai|anthropic-claude|gemini-ai|google-gemini|mistral-ai|deepseek|perplexity-ai|groq|make-ai|ai-provider|openrouter|xai|grok):/, COMPARE: Record<string, string> = { equal: "is", notequal: "is not", contain: "contains", notcontain: "does not contain", startwith: "begins with", notstartwith: "does not begin with", endwith: "ends with", notendwith: "does not end with", pattern: "matches the pattern", notpattern: "does not match the pattern", greater: "is over", greaterorequal: "is at least", less: "is under", lessorequal: "is at most", match: "is", notmatch: "is not" };

/** Settings of a module that say how it works at Make, and nothing of the job. */
const HOW = /^(from|mode|select|destination|parse|limit|fields?|gzip|includesHeaders|tableFirstRow|channelWType|channelType)$|option$|order$|sort|render|type$|only$/i;
const thinks = (app: string, does: string) => /^(ai-local-agent|make-ai-agents|ai-agent)$/.test(app) || THINKS.test(`${app}:`) && /complet|message|prompt|response|chat|ask|generate(text|a?response)|transform|extract|categor|summar/i.test(does) && !/image|audio|speech/i.test(does);
const inner = (d: unknown): Record<string, any> => { const o = obj(d); if (Array.isArray(o.flow)) return o; const b = obj(o.blueprint); if (Array.isArray(b.flow)) return b; const r = obj(obj(o.response).blueprint); return Array.isArray(r.flow) ? r : {}; };
export const knowsMake = (d: unknown): boolean => { const f = inner(d).flow; return Array.isArray(f) && (!f.length || f.some((m) => typeof obj(m).module === "string")); };

export function readMake(d0: Record<string, any>, file: string): { seen: Seen; clean: Clean } {
  const d = inner(d0), clean = new Clean(d0), left: string[] = [], odd = new Map<string, number>(), filled = new Set<string>(), names = new Map<string, string>(); let count = 0;
  const words = (app: string, does: string) => { const w = spaced(does.replace(/^Action(?=[A-Z])/, "").replace(/^trigger(?=[A-Z])/, "").replace(/V?\d+$/, "")).replace(/^(\w+) (an?|the) /, "$1 "); return OWN[`${app}:${does}`] ?? w; };
  const appName = (app: string) => { const s = spaced(app); return table({ "google email": "Gmail", "microsoft email": "Outlook", "openai gpt 3": "OpenAI", "anthropic claude": "Claude", "openai": "OpenAI", "http": "a web address", "hubspotcrm": "HubSpot", "ai local agent": "AI agent", "gemini ai": "Gemini" } as Record<string, string>)[s] ?? s.replace(/\b\w/g, (c) => c.toUpperCase()); };
  const taken = new Set<string>(), free = (name: string) => { let n = name, i = 2; while (taken.has(n)) n = `${name} ${i++}`; taken.add(n); return n; };
  const calledBy = (app: string, does: string, m: Record<string, any>) => does === "BasicRouter" ? "Router" : app === "http" ? `Request to ${/^https?:\/\/([\w.-]+)/.exec(address(m.url))?.[1] ?? "an address"}` : thinks(app, does) ? appName(app) : cap(OWN[`${app}:${does}`] ?? `${words(app, does)} in ${appName(app)}`);
  const read = (flow: unknown, deep: number): Mod[] => { if (deep > MOST.deep) throw tooDeep(file); return list(flow).flatMap((x) => {
    const o = obj(x); if (typeof o.module !== "string" ) return []; if (++count > MOST.steps) throw tooLong(file);
    const [app = "", does = ""] = o.module.slice(0, 120).split(":"), meta = obj(o.metadata), id = String(o.id ?? ""), name = free(clean.name(obj(meta.designer).name) || calledBy(app, does, obj(o.mapper))); names.set(id, name);
    if (list(o.onerror).length) left.push(`“${name}” had its own way on when it fails. An agent here is told what went wrong, and tries again by itself where a call may be made twice.`);
    return [{ id, app, does, m: obj(o.mapper), p: obj(o.parameters), meta, raw: o, name, routes: list(o.routes).map((r) => read(obj(r).flow, deep + 1)), tools: list(o.tools).map((t) => { const y = obj(t); return { name: clean.name(y.name), about: clean.text(y.description, 300), flow: read(y.flow, deep + 1) }; }) }];
  }); };
  const flow = read(d.flow, 0), of = (id: string) => names.get(id);
  const text = (raw: unknown, x: Mod, most = 400) => said(raw, clean, { most, of, odd: () => odd.set(x.name, (odd.get(x.name) ?? 0) + 1) });
  const filter = (x: Mod | undefined): string | undefined => { const f = obj(x?.raw.filter), any = list(f.conditions).slice(0, 10).map((all) => list(all).slice(0, 10).map((c) => { const y = obj(c), [, op = "", how = ""] = /^(?:(?:text|number|date|time|boolean|array|semver):)?(\w+)(?::(\w+))?$/.exec(String(y.o ?? "")) ?? []; void how; return op === "exist" ? `there is ${value(y.a, clean, of)}` : op === "notexist" ? `there is no ${value(y.a, clean, of).replace(/^the /, "")}` : `${value(y.a, clean, of)} ${COMPARE[op] ?? spaced(op || "is")} ${value(y.b, clean, of)}`; }).join(" and ")).filter(Boolean).join(", or "); return any || (f.name ? clean.name(f.name) : undefined); };

  // ---- what sets it going: the first module, unless it is one that only does something
  const first = flow[0], begun: Seen["starts"] = [], todo = "Do the work from its first step";
  const isStart = (x: Mod) => /^(watch|trigger|new|polling|CustomWebHook|CustomMailHook|BasicTrigger|on[A-Z]|search?New)/i.test(x.does) || /^(endOfCallReport)$/.test(x.does) || (!!x.p.__IMTHOOK__ && x.app !== "gateway");
  let rest = flow;
  if (first && isStart(first)) {
    rest = flow.slice(1); const name = first.name, instant = !!first.p.__IMTHOOK__ || !!first.p.hook, add = (start: Start, app?: string) => begun.push({ start, first: 0, ...(app ? { app } : {}) });
    if (first.app === "gateway" && first.does === "CustomWebHook") { add({ on: "webhook", path: way(/webhook/i.test(name) ? file : name), do: todo }); left.push(`“${name}” gets an address of its own here. The systems that call the old one have to be told the new one.`); }
    else if (first.does === "CustomMailHook") { add({ on: "email", address: "", do: todo }); left.push(`“${name}” had an address at Make. Give the one it is to read on the Job page.`); }
    else if (first.does === "BasicTrigger") { add({ on: "message" }); left.push(`“${name}” started it by hand, with values typed in. Here people ask it.`); }
    else if (/^(google-drive|onedrive|microsoft-one-drive|dropbox|sftp|ftp|box)$/.test(first.app) && /file/i.test(first.does)) { const where = clean.name(obj(obj(obj(first.meta.restore).parameters).folderId).label ?? obj(obj(obj(first.meta.restore).expect).folderId).label); add({ on: "file", where: where && where !== "" ? `${appName(first.app)}: ${where}` : appName(first.app), do: todo }); }
    else { add({ on: "event", platform: "", event: spaced(first.does.replace(/^(action|trigger)?(watch|polling|new)(new)?/i, "")) || spaced(first.does), do: todo }, first.app); if (!instant) left.push("A Make file does not say how often it looked for something new."); }
  } else if (flow.length) left.push("When it ran is not in a Make file. Set the time on the Job page.");

  // ---- the steps, routes after each other
  const steps: Step[] = [], tools: Seen["tools"] = [], models: string[] = [];
  const picked = (x: Mod): string => {
    const out: string[] = [], expect = obj(obj(x.meta.restore).expect);
    for (const [k, v] of Object.entries(x.m)) {
      const label = obj(expect[k]).label; if (typeof label === "string" && label && !k.startsWith("__") && !secretName(k)) { if (HOW.test(k)) continue; out.push(`${spaced(k).replace(/ id$/, "")}: ${clean.name(label)}`); continue; }
      if (/^(text|message|subject|body|content|html|title|name|summary|description|caption)$/.test(k) && typeof v === "string" && v.trim()) { const s = text(/<[a-z][^>]*>/i.test(v) ? v.slice(0, 20_000).replace(/<[^>]{0,2000}>/g, " ").replace(/[ \t]{2,}/g, " ") : v, x, 600); if (s) out.push(`${spaced(k)}: ${s.includes("\n") || s.length > 80 ? `“${s.replace(/\n+/g, " / ")}”` : s}`); continue; }
      if (v !== "" && v !== false && v !== null && !(typeof v === "object" && !Object.keys(v as object).length)) filled.add(x.name);
    }
    return out.length ? ` (${out.slice(0, 8).join("; ")})` : "";
  };
  const model = (x: Mod) => { const id = x.m.defaultModel ?? x.m.model ?? x.p.model; if (typeof id === "string" && id && !/[{}]/.test(id)) models.push(clean.name(id).split("/").pop()!); };
  const one = (x: Mod): Step => {
    const key = `${x.app}:${x.does}`, base = { name: x.name };
    if (thinks(x.app, x.does)) {
      model(x); const parts = [x.m.systemPrompt, x.m.system, typeof x.m.system_instruction === "string" ? x.m.system_instruction : list(obj(x.m.system_instruction).parts).map((y) => obj(y).text).join("\n"), ...list(x.m.messages).flatMap((y) => { const c = obj(y).content; return typeof c === "string" ? [c] : list(c).map((z) => obj(z).text); }), ...list(x.m.contents).flatMap((y) => list(obj(y).parts).map((z) => obj(z).text)), x.m.prompt, x.m.textPrompt, x.m.message].filter((s): s is string => typeof s === "string" && !!s.trim() && !/^\s*\{\{[^{}]*\}\}\s*$/.test(s)), told = [...new Set(parts.map((s) => text(s, x, 12_000)))].join("\n\n");
      for (const t of x.tools) for (const y of t.flow.slice(0, 1)) { const s = one(y); tools.push({ ...s, name: t.name || s.name, says: `${s.says}${t.about ? `. ${t.about}` : ""}`, by: x.name }); if (t.flow.length > 1) left.push(`The tool “${t.name}” has ${t.flow.length} modules. Only the first is here as a tool.`); }
      return { ...base, says: told ? "Think it through as told under this name" : "Think it through", ...(told ? { told } : {}) };
    }
    if (key === "util:FunctionSleep") { const w = seconds(Number(x.m.duration) || 1); return { ...base, says: `Wait ${w}`, wait: w }; }
    if (key === "gateway:WebhookRespond") return { ...base, says: "Answer the system that called" };
    if (/^util:SetVariables?2?$/.test(key)) { const all = list(x.m.variables).length ? list(x.m.variables) : [x.m], set = all.slice(0, 40).flatMap((v) => { const o = obj(v), k = clean.name(o.name); return k ? [secretName(k) || typeof o.value === "object" ? k : `${k}: ${text(o.value, x, 160).replace(/\n+/g, " / ")}`] : []; }); return { ...base, says: set.length ? `Put together ${set.join("; ")}` : "Put together what is needed" }; }
    if (x.app === "datastore") { left.push(`“${x.name}” uses a data store kept in Make. What is in it stays there.`); return { ...base, says: `${cap(words(x.app, x.does))} in the store Make keeps` }; }
    if (/^(custom-js|code|0codekit|pdf-co|customjs)$/.test(x.app) && /exec|run|code/i.test(x.does)) { left.push(`“${x.name}” is code. It was not run or carried over: write in the instructions what it works out.`); return { ...base, says: "What this step worked out in code" }; }
    if (x.app === "knowledge") { left.push(`“${x.name}” uses documents kept in Make. Give the documents on the Knowledge page.`); return { ...base, says: "Look in the documents" }; }
    if (key === "scenario-service:ReturnData") return { ...base, says: "Give back what came of it" };
    if (x.app === "scenario-service" || x.app === "scenarios") { left.push(`“${x.name}” runs another scenario, which is a file of its own. Bring that one too.`); return { ...base, says: "Have the other scenario done" }; }
    if (x.app === "http" || /^(makeApiCall|universal|makeAnApiCall)$/i.test(x.does)) {
      const method = String(x.m.method ?? "GET").toUpperCase().slice(0, 8), url = address(x.m.url), verb = /^[A-Z]+$/.test(method) ? method : "GET";
      return { ...base, says: `Ask ${x.app === "http" ? "" : `${appName(x.app)}, `}${clean.text(shown(url), 160) || "an address worked out before"} (${verb})`, deed: { app: x.app, called: appName(x.app), record: "", verb, http: { method: verb, url } } };
    }
    if (OWN[key]) return { ...base, says: OWN[key]! };
    const w = words(x.app, x.does), [verb = "", ...record] = w.split(" "), says = cap(w);
    return { ...base, says: `${plainWords(says) ? says : "Work"} in ${appName(x.app)}${picked(x)}`, deed: { app: x.app, called: appName(x.app), record: record.join(" "), verb } };
  };
  /** Lays a run of modules, and gives the place of the first. Each route ends where it ends: Make goes on to none after a router. */
  const lay = (mods: Mod[]): number | "end" => {
    const from = steps.length; if (!mods.length) return "end";
    mods.forEach((x, i) => {
      if (x.app === "builtin" && x.does === "BasicRouter" || x.routes.length) {
        const at = steps.length, s: Step = { name: x.name, says: "Go each of these ways whose condition holds" }; steps.push(s);
        s.then = x.routes.map((r) => { const when = filter(r[0]); return { when: when ?? "always", to: lay(r) }; });
        if (!s.then.length) s.then = [{ to: i + 1 < mods.length ? at + 1 : "end" }]; else if (i + 1 < mods.length) s.then.push({ when: "always", to: steps.length });
        return;
      }
      // What a route begins with has its condition on the way there. Later ones carry their own.
      const s = one(x), when = i ? filter(x) : undefined; if (when) steps.push({ name: `Before “${x.name}”`, says: `Go on only where ${when}; otherwise it is done` });
      s.then = i + 1 < mods.length ? undefined! : [{ to: "end" }]; if (!s.then) delete s.then; steps.push(s);
    });
    return from;
  };
  const gate = rest === flow ? undefined : filter(rest[0]); if (gate) steps.push({ name: "Whether to begin", says: `Go on only where ${gate}; otherwise it is done` });
  lay(rest);
  for (const [name, n] of odd) left.push(`“${name}” has ${n === 1 ? "a formula" : `${n} formulas`} that could not be put in words. ${n === 1 ? "It stands" : "They stand"} in the instructions as [worked out: …].`);
  if (filled.size) left.push(`What was filled in on ${[...filled].slice(0, 4).map((x) => `“${x}”`).join(", ")}${filled.size > 4 ? ` and ${filled.size - 4} more` : ""} was not brought, except names and messages. It may hold what only you know, such as an id or a filter.`);
  return { seen: { from: "Make", name: clean.name(d.name) || file, count, starts: begun, steps, tools, models: [...new Set(models)], left: [...keysIn(clean, (s) => names.get(s)), ...left] }, clean };
}
