// Where people answer what a flow asked, on a page of their own, and where what happened elsewhere is handed to the runs that
// wait for it. Everything that comes in is written down first, and then the run is woken.
import type { Whole } from "../types.ts";
import type { Ways } from "./calls.ts";
import { code, Flow, uuid } from "./draw.ts";
import { eventsOf } from "../flows.ts";
import { KEPT, type FlowFlow } from "./flows.ts";
import { cells, row } from "./memory.ts";
import { eventStart, KEY, type Began } from "./starts.ts";

const text = (v: unknown) => JSON.stringify(v), eq = (keyName: string, keyValue: string, condition = "eq") => ({ keyName, condition, keyValue });
/** What may be waited for, in this flow or one it starts. */
export const waitedFor = (flows: FlowFlow[]): string[] => [...new Set(flows.flatMap((f) => eventsOf(f.read)))];

const PAGE = `/** The page a question is answered on: plain, and readable without a style sheet. */
function page(title, body) {
  return \`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>\${safe(title)}</title><style>
:root { color-scheme: light dark; --line: #767676; --go: #1a1a1a; --on: #fff; } @media (prefers-color-scheme: dark) { :root { --line: #8f8f8f; --go: #f2f2f2; --on: #111; } }
body { font: 16px/1.5 system-ui, sans-serif; margin: 0; } main { max-width: 34rem; margin: 0 auto; padding: 2.5rem 1.25rem; } h1 { font-size: 1.25rem; margin: 0 0 1rem; } .say { white-space: pre-wrap; margin: 0 0 1.75rem; } label, legend { display: block; font-weight: 600; margin: 1.1rem 0 .3rem; }
input, select, textarea { font: inherit; width: 100%; box-sizing: border-box; padding: .55rem .65rem; border: 1px solid var(--line); border-radius: 6px; background: transparent; color: inherit; } option { color: #111; } .row { display: flex; gap: .75rem; margin-top: 1.75rem; }
button { font: inherit; font-weight: 600; min-width: 7rem; padding: .6rem 1.2rem; border-radius: 6px; border: 1px solid var(--go); background: var(--go); color: var(--on); cursor: pointer; } button.no { background: transparent; color: inherit; border-color: var(--line); } :focus-visible { outline: 3px solid #2f6fed; outline-offset: 2px; } .wrong { border-left: 4px solid #c62828; padding-left: .8rem; }
</style></head><body><main><h1>\${safe(title)}</h1>\${body}</main></body></html>\`;
}
function safe(v) { return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
/** The question with its fields. \`was\`: what was filled in, with what is wrong with it. */
function form(q, id, was = {}, wrong = []) {
  const people = whoMay(q), field = (name, f) => {
    const v = was[name] ?? "", at = \`id="\${safe(name)}" name="\${safe(name)}"\${f.required ? " required" : ""}\`;
    const pick = f.choices ?? (f.type === "yes/no" ? ["yes", "no"] : undefined);
    return \`<label for="\${safe(name)}">\${safe(f.about)}\${f.required ? "" : " (if known)"}</label>\` + (pick ? \`<select \${at}><option value=""></option>\${pick.map((c) => \`<option\${c === v ? " selected" : ""}>\${safe(c)}</option>\`).join("")}</select>\` : f.type === "text" ? \`<textarea rows="2" \${at}>\${safe(v)}</textarea>\` : \`<input type="\${f.type === "date" ? "date" : f.type === "number" || f.type === "whole" ? "number" : "text"}"\${f.type === "number" ? ' step="any"' : ""} value="\${safe(v)}" \${at}>\`);
  };
  const who = !people ? field("_who", { about: "Your name", type: "name", required: true }) : people.length === 1 ? \`<p>You are answering as \${safe(people[0].name)}.</p>\` : field("_who", { about: "Your name", choices: people.map((p) => p.name), required: true });
  return page(q.title, \`\${wrong.length ? \`<p class="wrong" role="alert">\${wrong.map(safe).join("<br>")}</p>\` : ""}<p class="say">\${safe(q.say)}</p><form method="post"><input type="hidden" name="_q" value="\${safe(id)}">\${Object.entries(q.form ?? {}).map(([k, f]) => field(k, f)).join("")}\${who}<div class="row"><button name="_yes" value="yes">Yes</button><button class="no" name="_yes" value="no" formnovalidate>No</button></div></form>\`);
}
function whoMay(q) { return q.people?.filter((p) => !(q.not ?? []).some((n) => [p.id, p.email].some((x) => x && String(x).toLowerCase() === String(n).toLowerCase()))); }
/** Fields as they were asked for, or what is wrong with them. A no needs none. */
function filled(q, body, yes) {
  const out = {}, wrong = [];
  for (const [k, f] of Object.entries(q.form ?? {})) {
    const v = String(body[k] ?? "").trim();
    if (!v) { if (yes && f.required) wrong.push(\`"\${f.about}" is needed.\`); continue; }
    if (f.choices && !f.choices.includes(v)) wrong.push(\`"\${f.about}" is one of \${f.choices.join(", ")}.\`);
    else if (f.type === "number" || f.type === "whole") { const n = Number(v); if (!Number.isFinite(n) || (f.type === "whole" && !Number.isInteger(n))) wrong.push(\`"\${f.about}" is a number.\`); else out[k] = n; }
    else out[k] = f.type === "yes/no" ? v === "yes" : f.type === "list" ? v.split(",").map((x) => x.trim()).filter(Boolean) : v;
  }
  return { form: out, wrong };
}`;
const GONE = `page("This question is closed", "<p>It was answered, or the work it belongs to has ended. There is nothing more to do here.</p>")`;

export interface Answers { flow: Flow; lines: Record<string, Began> }
export function answersFlow(whole: Whole, flows: FlowFlow[], w: Omit<Ways, "about">, key: string): Answers {
  const b = whole.blueprint, flow = new Flow(`${key}/answers`, `${b.title}: answers and events`), path = `${b.name}/answer`, lines: Record<string, Began> = {}, waits = waitedFor(flows);
  const html = (at: [number, number], name: string) => flow.add(name, "respondToWebhook", { respondWith: "text", responseBody: "={{ $json.html }}", options: { responseCode: "={{ $json.code ?? 200 }}", responseHeaders: { entries: [{ name: "content-type", value: "text/html; charset=utf-8" }, { name: "cache-control", value: "no-store" }, { name: "referrer-policy", value: "no-referrer" }] } } }, at);

  // ---- a question, shown and answered
  flow.add("Somebody opens a question", "webhook", { httpMethod: "GET", path, responseMode: "responseNode", options: {} }, [0, 0], { webhookId: "" });
  flow.add("Find the question", "dataTable", row(whole, "flows", "get", [eq("key", "=question/{{ String($json.query.q ?? '').replace(/[^a-f0-9]/g, '') || 'none' }}")], { returnAll: false, limit: 1 }), [1, 0], { alwaysOutputData: true });
  flow.add("Its page", "code", code(`// Opening a question answers nothing: a program that looks at links in messages may open it too.\nconst { value, key } = $input.first().json;\nreturn [{ json: value ? { html: form(JSON.parse(value), key.slice(9)) } : { code: 410, html: ${GONE} } }];\n\n${PAGE}`), [2, 0]);
  flow.join("Somebody opens a question", "Find the question"); flow.join("Find the question", "Its page"); flow.join("Its page", html([3, 0], "Show it"));

  flow.add("Somebody answers", "webhook", { httpMethod: "POST", path, responseMode: "responseNode", options: {} }, [0, 1.4], { webhookId: "" });
  flow.add("Find what was asked", "dataTable", row(whole, "flows", "get", [eq("key", "=question/{{ String($json.body._q ?? '').replace(/[^a-f0-9]/g, '') || 'none' }}")], { returnAll: false, limit: 1 }), [1, 1.4], { alwaysOutputData: true });
  flow.add("Take the answer", "code", code([
    `const { value, key } = $input.first().json, { body } = $("Somebody answers").first().json;`, `if (!value) return [{ json: { ok: false, code: 410, html: ${GONE} } }];`,
    `const q = JSON.parse(value), yes = body._yes !== "no", { form: given, wrong } = filled(q, body, yes), people = whoMay(q), typed = String(body._who ?? "").trim();`,
    `const person = !people ? typed && { id: typed.toLowerCase(), name: typed, ...(typed.includes("@") ? { email: typed.toLowerCase() } : {}) } : people.length === 1 ? people[0] : people.find((p) => p.name === typed);`,
    `if (!person) wrong.push(people && !people.length ? "Nobody this was sent to may answer it." : "Say who you are.");`,
    `if (wrong.length) return [{ json: { ok: false, code: 422, html: form(q, key.slice(9), { ...body, _who: typed }, wrong) } }];`,
    `return [{ json: { ok: true, key: \`note/\${q.owner}/\${new Date().toISOString()}-\${$execution.id}\`, owner: q.owner, resume: q.resume, value: JSON.stringify({ do: "answer", run: q.run, step: q.step, person, yes, ...(Object.keys(given).length ? { form: given } : {}) }), html: page(q.title, \`<p>Thank you, \${safe(person.name)}. Your answer was passed on: \${yes ? "yes" : "no"}.</p><p>If somebody else answered before you, theirs counts.</p>\`) } }];`,
    "", PAGE,
  ].join("\n")), [2, 1.4]);
  flow.add("Can it be used?", "if", { conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 3 }, combinator: "and", conditions: [{ id: uuid(`${flow.id}/ok`), leftValue: "={{ $json.ok }}", rightValue: "", operator: { type: "boolean", operation: "true", singleValue: true } }] }, options: {} }, [3, 1.4]);
  flow.join("Somebody answers", "Find what was asked"); flow.join("Find what was asked", "Take the answer"); flow.join("Take the answer", "Can it be used?");
  const keep = { ...row(whole, "flows", "insert", []), ...cells(KEPT) } as Record<string, unknown>; delete keep.filters; delete keep.matchType;
  flow.add("Write the answer down", "dataTable", keep, [4, 1]);
  flow.add("The thanks", "set", { mode: "raw", jsonOutput: "={{ { html: $('Take the answer').first().json.html, resume: $('Take the answer').first().json.resume } }}", options: {} }, [5, 1]);
  flow.join("Can it be used?", "Write the answer down", 0); flow.join("Write the answer down", "The thanks"); flow.join("Can it be used?", html([4, 2], "Show it again"), 1);
  const thanks = html([6, 1], "Say thank you");
  flow.join("The thanks", thanks);
  // A run that is busy just then answers 409. It looks for notes itself before it waits again, so nothing is lost if it stays busy.
  const wake = flow.add("Wake the run", "httpRequest", { method: "GET", url: "={{ $json.resume }}", options: { timeout: 20000 } }, [8, 1.6], { onError: "continueRegularOutput", retryOnFail: true, maxTries: 5, waitBetweenTries: 3000 });
  flow.add("Whom to wake", "code", code(`// Each run once.\nreturn [...new Set($input.all().map((i) => i.json.resume).filter(Boolean))].map((resume) => ({ json: { resume } }));`), [7, 1.6]);
  flow.join(thanks, "Whom to wake"); flow.join("Whom to wake", wake);

  // ---- what happened elsewhere
  flow.add("Told by another system", "webhook", { httpMethod: "POST", path: `${b.name}/note`, authentication: "headerAuth", responseMode: "onReceived", options: {} }, [0, 3], { webhookId: "", credentials: { httpHeaderAuth: { id: null, name: KEY } } });
  flow.add("What is said", "code", code(`// { platform, event, body } goes to every run that waits for it. { run, date, to } moves a date of one run, { run, stop } ends it:\n// run is the number of its execution in n8n.\nconst { body: b } = $input.first().json;\nif (b.event) return [{ json: { event: b.body, name: b.event.startsWith(\`\${b.platform}.\`) ? b.event : \`\${b.platform}.\${b.event}\` } }];\nif (b.run && b.date) return [{ json: { run: String(b.run), note: { do: "date", name: b.date, to: b.to } } }];\nif (b.run && b.stop) return [{ json: { run: String(b.run), note: { do: "stop", why: String(b.stop) } } }];\nthrow new Error("Say { platform, event, body }, { run, date, to } or { run, stop }.");`), [3.4, 3]);
  flow.join("Told by another system", "What is said");
  waits.forEach((name, n) => {
    const [platform, ...rest] = name.split("."), e = eventStart({ flow, whole, col: 0, path: `${b.name}/waiting`, ways: w }, { platform: platform!, event: rest.join(".") }, 4.2 + n * 1.2, ""); lines[name] = e.line;
    const said = flow.add(`It is ${name}`.slice(0, 90), "code", code(`return $input.all().map((i) => ({ json: { event: i.json.event, name: ${text(name)} } }));`), [3.4, 4.2 + n * 1.2]);
    flow.join(e.last, said); flow.join(said, "Who waits for it");
  });
  flow.add("Who waits for it", "dataTable", row(whole, "flows", "get", [eq("key", "live/%", "like")], { returnAll: true }), [4.4, 3], { alwaysOutputData: true, executeOnce: true });
  const from = ["What is said", ...waits.map((n) => `It is ${n}`.slice(0, 90))];
  flow.add("A note for each", "code", code([
    `// Every run that waits for this gets a note of its own.`, `const said = ${from.map((n) => `($(${text(n)}).isExecuted ? $(${text(n)}).all() : [])`).join(".concat(")}${")".repeat(from.length - 1)}.map((i) => i.json), out = [];`,
    `for (const { json: r } of $input.all()) { if (!r.key) continue; const live = JSON.parse(r.value); said.forEach((s, n) => { const note = s.note ? (s.run === r.owner ? s.note : undefined) : live.events.includes(s.name) ? { do: "event", platform: s.name.split(".")[0], event: s.name, body: s.event } : undefined; if (note) out.push({ json: { key: \`note/\${r.owner}/\${new Date().toISOString()}-\${$execution.id}-\${n}\`, owner: r.owner, value: JSON.stringify(note), resume: live.resume } }); }); }`,
    `return out;`,
  ].join("\n")), [5.4, 3]);
  flow.add("Write it down", "dataTable", structuredClone(keep), [6.4, 3]);
  flow.add("The runs", "code", code(`return $("A note for each").all().map((i) => ({ json: { resume: i.json.resume } }));`), [7.2, 3]);
  flow.join("What is said", "Who waits for it"); flow.join("Who waits for it", "A note for each"); flow.join("A note for each", "Write it down"); flow.join("Write it down", "The runs"); flow.join("The runs", "Whom to wake");
  flow.note(`## Answers and events\nA question of a flow has a link in it. The link opens a page here, and what is answered there goes to the run that asked.\n\nWhat happens elsewhere goes to every run that waits for it${waits.length ? `: ${waits.join(", ")}` : ""}.\n\nRuns, questions and answers are kept in the data table **${(row(whole, "flows", "get", []).dataTableId as { value: string }).value}** until the run ends.`, [-0.35, -2], 2.8, 1.6, 5);
  return { flow, lines };
}
