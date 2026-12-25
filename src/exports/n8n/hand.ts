// Handing a conversation over to a person, in n8n: a workflow that works out who takes it and tells them. The agent has it as a
// tool, and where somebody plainly asks for a person it runs without the model being asked.
import type { Desk, Handover, Place, Watch } from "../../live/types.ts";
import type { FrontId } from "../../blueprint/types.ts";
import { inputFor } from "../../runtime/telling.ts";
import { condition, helpersOf } from "../code/values.ts";
import type { Whole } from "../types.ts";
import { calling, code, Flow, taking, ways } from "./draw.ts";
import { ASKS, tells } from "./rules.ts";
import type { ToolFlow } from "./tools.ts";

const text = (v: unknown) => JSON.stringify(v);
/** The place, where n8n has a part that writes there. */
export const reached = (p: Place): { front: FrontId; to: string } | undefined => ("front" in p && ASKS[p.front as FrontId] ? { front: p.front as FrontId, to: p.channel } : undefined);
/** Where a failure is told: as the blueprint says, or in the place it falls back to. */
export const watchTo = (w: Watch | undefined) => w && (reached(w.tell.where) ?? (w.tell.or && reached(w.tell.or)));

const OPEN = `/** Whether somebody is there, by the clock in their zone. */
function there(hours, now = new Date()) {
  if (!hours) return true;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: hours.zone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value]));
  const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], day = days.indexOf(p.weekday.toLowerCase()), time = \`\${p.hour}:\${p.minute}\`, [from, to] = (hours.hours ?? "09:00-17:00").split("-").map((x) => x.trim());
  const week = (hours.week ?? "mon-fri").toLowerCase().split(",").some((part) => { const [a, b = a] = part.trim().split("-").map((d) => days.indexOf(d.trim())); return a <= b ? day >= a && day <= b : day >= a || day <= b; });
  return week && !(hours.off ?? []).includes(\`\${p.year}-\${p.month}-\${p.day}\`) && time >= from && time < to;
}`;

/** Others may have written these words: a link is named and not given, nothing calls a whole channel, nothing is read as markup. */
const HARMLESS = (sites: string[]) => `/** Words others may have written: links are left out, nothing calls a whole channel, nothing is read as markup. */
function harmless(s) {
  const sites = ${text(sites.map((x) => x.toLowerCase()))};
  return String(s).normalize("NFKC").replace(/[\\u200b-\\u200f\\u2060\\ufeff\\u00ad]/g, "").replace(/\\b(?:https?:\\/\\/|www\\.)[^\\s<>"')\\]|]+/giu, (l) => {
    let host = ""; try { host = new URL(/^https?:/i.test(l) ? l : "https://" + l).hostname.toLowerCase(); } catch { /* it leads nowhere */ }
    return host && sites.some((x) => host === x || host.endsWith("." + x)) ? l : "[a link to " + (host || "somewhere") + ", left out]";
  }).replace(/</g, "\\u2039").replace(/@(?=(channel|here|everyone|all)\\b)/gi, "@\\u200b");
}`;

/** Finds, in what somebody wrote, that a person takes over. Goes into the code before the agent. */
export function plainly(h: Handover): string {
  return [
    `/** Words that leave no doubt that they want a person, and subjects that a person takes. */`,
    `function handed(said) {`,
    `  const topics = ${text((h.topics ?? []).map((t) => ({ name: t.name, words: t.words })))};`,
    `  const who = "(?:(?:a|an|the|some|your|another|real|live|actual|human|proper)\\\\s+)*(?:human(?: being)?|person|colleague|agent|adviser|advisor|operator|representative|rep|manager|supervisor|somebody|someone|member of staff|staff member|people)";`,
    `  const not = /\\b(?:don't|do not|no need to|rather not|didn't|did not|never)\\b[^.!?]{0,40}\\b(?:speak|talk|human|person|somebody|someone|escalate|transfer|pass)/i;`,
    `  const asks = [new RegExp(\`\\\\b(?:speak|talk|chat|write|get through|be put through|be transferred|be connected|pass(?:ed)? (?:me|this)(?: on| over)?|transfer(?:red)? me|connect me|put me (?:through|on)|hand (?:me|this) (?:over|on)|escalate(?: this| it| me)?)\\\\s+(?:to|with)\\\\s+\${who}\\\\b(?!\\\\s+(?:called|named|record|details|agent's))\`, "i"), /\\b(?:i\\s+(?:want|need|would like|demand)|i'd like|give me|get me|can i (?:have|get))\\s+(?:to (?:see|have)\\s+)?(?:a|an|some)\\s+(?:(?:real|live|actual|proper)\\s+)*(?:human(?: being)?|real person|live agent|actual person)\\b/i, /\\bhuman (?:please|now)\\b/i, /^\\s*(?:human|a human|real person|a real person|operator|agent)\\s*[.!?]*\\s*$/i];`,
    `  if (!not.test(said) && asks.some((re) => re.test(said))) return { because: "asked", why: "They asked for a person" };`,
    `  const bare = (s) => \` \${s.toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^\\p{L}\\p{N}]+/gu, " ").trim()} \`, words = bare(said);`,
    `  for (const t of topics) { const hit = t.words.find((w) => bare(w).trim() && words.includes(bare(w))); if (hit) return { because: "topic", topic: t.name, why: \`It is about \${t.name}: they wrote "\${hit}"\` }; }`,
    `}`,
  ].join("\n");
}

export interface Hand { flow: Flow; /** Desks n8n can write to, and those it cannot. */ told: { desk: Desk; how: string }[]; silent: Desk[] }
export function handFlow(whole: Whole, h: Handover, tools: ToolFlow[], settings: { id: string; name: string }, key: string): Hand {
  const b = whole.blueprint, flow = new Flow(`${key}/hand-over`, `${b.title}: hand over to a person`), told: Hand["told"] = [], silent: Desk[] = [];
  const desks = h.to.map((desk, i) => {
    const front = reached(desk.where), tool = "tool" in desk.where ? tools.find((t) => t.tool.name === (desk.where as { tool: string }).tool) : undefined;
    if (!front && !tool) { silent.push(desk); return undefined; }
    return { desk, front, tool, is: `desk ${i + 1}` };
  }).filter((x) => x !== undefined);
  const when = (d: Desk) => (d.when === undefined ? "true" : condition(d.when, "known")), who = (d: Desk) => (d.who.startsWith("person.") ? `known.person${d.who.slice(6).split(".").slice(1).map((k) => `?.[${text(k)}]`).join("")}` : text(d.who));
  const list = desks.map((d) => `  { is: ${text(d.is)}, who: ${who(d.desk)}, hours: ${text(d.desk.hours ?? null)}, fits: () => ${when(d.desk)} },`).join("\n");
  flow.add("When it is handed over", "executeWorkflowTrigger", taking({ because: "string", why: "string", topic: "any", said: "any", about: "object" }), [0, 0]);
  flow.add("Settings", "executeWorkflow", { ...calling(settings, { asked: "={{ $json }}" }, { asked: "object" }), options: { waitForSubWorkflow: true } }, [1, 0]);
  const js = [
    `// Who takes it: the first that fits and has somebody there; where none has, the first that fits.`,
    `const { because, why, topic, said, about } = $input.first().json.asked, setting = $input.first().json.setting, person = about?.person ?? {}, front = about?.front;`,
    `const known = { because, topic: topic || undefined, front, person, said }, desks = [`, list, `];`,
    `const fit = desks.filter((d) => d.who && d.fits()), open = fit.filter((d) => there(d.hours)), desk = open[0] ?? fit[0];`,
    `if (!desk) return [{ json: { do: "nobody" } }];`,
    `const title = ${text(`${b.title}: `)} + (person.name ?? "work") + " needs a person";`,
    `const brief = [\`${b.title.replace(/[`\\$]/g, "\\$&")}: \${person.name ? \`\${person.name} needs a person\` : "this needs a person"}.\`, said ? \`They wrote: \${String(said).slice(0, 600)}\` : "", why ? \`Why: \${String(why).slice(0, 600)}\` : "", person.email ? \`They are at \${person.email}\` : ""].filter(Boolean).map(harmless).join("\\n");`,
    `return [{ json: { do: desk.is, who: desk.who, shut: !open.length, title: harmless(title), text: brief, says: harmless(why ?? ""), id: $execution.id, setting, about } }];`, "", OPEN, "", HARMLESS(b.guards?.links ?? []),
  ].join("\n");
  const helpers = helpersOf(js); flow.add("Who takes it", "code", code(helpers ? `${js}\n\n${helpers}` : js), [2, 0]);
  flow.add("Where to", "switch", ways("$json.do", [...desks.map((d) => ({ is: d.is, name: d.desk.who })), { is: "nobody", name: "nobody fits" }]), [3, 0]);
  flow.join("When it is handed over", "Settings"); flow.join("Settings", "Who takes it"); flow.join("Who takes it", "Where to");
  const IT = "$('Who takes it').first().json", mid = (desks.length - 1) / 2, SAID = "Say who has it";
  desks.forEach((d, i) => {
    let name: string;
    if (d.front) {
      const how = ASKS[d.front.front]!; told.push({ desk: d.desk, how: `in ${how.name}` });
      name = flow.add(`Tell ${d.desk.who} in ${how.name}`, how.kind, tells(d.front.front, d.front.to, "={{ $json.text }}", "={{ $json.title }}", "$json.setting"), [4, i - mid], { credentials: { [how.login]: { id: null, name: how.name } }, onError: "continueRegularOutput", ...(how.kind === "microsoftTeams" ? { webhookId: "" } : {}) });
    } else {
      const t = d.tool!, mark = (k: string) => `\u0001${k}\u0002`, message = { id: mark("id"), about: "handover" as const, title: mark("title"), text: mark("text"), who: mark("who"), says: mark("says") }, { input } = inputFor(t.tool, message, (d.desk.where as { with?: Record<string, unknown> }).with);
      const fill = (v: unknown) => (typeof v === "string" ? `={{ ${text(v).replaceAll("\\u0001", '" + $json.').replaceAll("\\u0002", ' + "')} }}` : v);
      told.push({ desk: d.desk, how: `with ${t.tool.name}` });
      name = flow.add(`${t.tool.name} for ${d.desk.who}`, "executeWorkflow", { ...calling(t.flow, { ...Object.fromEntries(Object.keys(t.tool.input).map((k) => [k, input[k] === undefined ? "={{ null }}" : fill(input[k])])), about: "={{ $json.about }}" }, { ...Object.fromEntries(Object.keys(t.tool.input).map((k) => [k, "any"])), about: "object" }), options: { waitForSubWorkflow: false } }, [4, i - mid], { onError: "continueRegularOutput" });
    }
    flow.join("Where to", name, i); flow.join(name, SAID);
  });
  flow.add(SAID, "code", code([
    `const to = ${IT}, failed = to.do === "nobody" || !!$input.first().json.error;`,
    `if (failed) return [{ json: { output: "This needs a person, and I could not reach one just now.", result: "Nobody could be told. Say that plainly, and that they should try again or use another way to reach somebody." } }];`,
    `return [{ json: { output: \`I have passed this on to \${to.who}.\${to.shut ? " Nobody is there at the moment." : ""}\`, result: \`It is with \${to.who} now\${to.shut ? ", and nobody is there at the moment" : ""}. Tell the person that in a sentence or two, and promise nothing about when or what they will answer.\` } }];`,
  ].join("\n")), [5, 0]);
  flow.join("Where to", SAID, desks.length);
  return { flow, told, silent };
}
