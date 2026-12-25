// What becomes of each part of an agent where the target holds the conversation and the program beside it does the rest.
// The same lines serve every target of that kind; what one does with parts of its own is given to it.
import { heldBy } from "../../rules/book.ts";
import { partsOf } from "../parts.ts";
import type { Carry, Whole } from "../types.ts";

type Line = Omit<Carry, "at">;
/** `named`: what the target is called. `own`: its own lines, by the part they are for; undefined for one means the usual. */
export function besideOf(whole: Whole, named: string, own: (at: string) => Line | undefined): Carry[] {
  const b = whole.blueprint, rules = new Map<string, Whole["books"][number]["rules"][number]>(whole.books.flatMap((k) => k.rules.map((r) => [`rules.books.${k.name}.${r.id}`, r] as const))), back = (says: string, so?: string): Line => ({ says, how: "back", part: "The program beside it", ...(so ? { so } : {}) });
  const line = (at: string): Line => {
    const [k, name, ...rest] = at.split(".");
    if (k === "instructions") return { says: `What ${named} tells the model, with the rules it is told`, how: "own" };
    if (k === "platforms") {
      const u = b.platforms.find((p) => (p.alias ?? p.id) === name)!, title = whole.platforms[u.id]!.name;
      return rest[0] === "rights" ? back(`Each person signs in to ${title} once, in the program beside it, and calls are made as them`, u.alone ? "Work that begins by itself uses the account signed in for that, and only then." : undefined) : back(`Its sign-ins to ${title} are kept there, sealed`);
    }
    if (k === "tools" && !rest.length) return { says: `A tool in ${named} that asks the program beside it`, how: "back", part: name! };
    if (k === "tools") return back("Done there, in its order, with what each call may hold");
    if (k === "reach") return back("It looks for calls and makes them there, held to the same rules");
    if (k === "knowledge") return back("Looked up there, and what is said of it is given with where it stands");
    if (k === "settings") return { says: "A line in its .env", how: "back", part: `SETTING_${name!.replace(/\W+/g, "_").toUpperCase()}` };
    if (k === "flows") return back(rest[0] === "starts" ? "Begun there" : rest[0] === "steps" ? "Done there, and waited for there, over days and restarts" : rest[0] === "clocks" ? "Counted there" : "Runs there, and goes on by itself when an answer or an event comes");
    if (k === "memory") return back("Kept there, for as long as it says");
    if (k === "team") return back("Works there, beside this one, with a model of its own", "It needs MODEL_KEY in its .env.");
    if (k === "starts") { const s = b.starts[Number(name)]!; return s.on === "message" ? { says: `Messages come through ${named}`, how: "own" } : s.on === "agent" ? back("Another agent asks it over MCP, at /mcp") : back("Begun there, and handed to the model from there"); }
    const rule = rules.get(at); if (rule) return rule.on === "answer" || [rule.on].flat().includes("answer") ? back("Every answer is looked at there before it is given") : heldBy(rule) === "read" ? back("Read there by a model of its own, which says whether it is kept", "It needs MODEL_KEY in its .env.") : back("Held there, before the call is made");
    if (at === "rules.ask") return back("What would be written is shown on a page of its own, and waits there for a yes");
    if (at === "rules.approver") return back("Who may say yes is worked out there, and each of them gets a link of their own");
    if (at === "rules.runs") return back("Once somebody has said yes, the call is made with their sign-in");
    if (at === "rules.never") return back("Calls it may never make are not in it, and sentences are among what the model is told");
    if (at === "rules.spend") return { says: "The daily limit on what the model costs", how: "not", so: `The model is ${named}'s, and only ${named} knows what it costs. Set a limit there, or on the key of the model.` };
    if (at === "rules.hide") return back("Taken out of its own record", `${named} keeps a record too, with what it was sent. Look at how long it keeps that.`);
    if (k === "guards") return at === "guards.links" ? back("Addresses in an answer are looked at there before it is given") : back("Held there, before a call is made");
    if (k === "fronts") return { says: `People meeting it in ${name}`, how: "not", so: `${named} has no part for this one that is known here. Your own front end can use the address /say of the program beside it.` };
    if (k === "tests") return { says: "Run by node tests.mjs, on practice platforms", how: "back", part: "tests.mjs", so: `They play the model's turns as they were written, so they hold the tools and rules and not the model in ${named}.` };
    if (k === "watch") return back("Whoever is to know is told from there");
    if (k === "handover") return back("Handed to a person from there, with what was said and done");
    if (k === "spend") return { says: "What it may cost", how: "not", so: `The model is ${named}'s, and only ${named} knows what it costs. Set a limit there.` };
    return { says: "This part", how: "not", so: `It is not written for ${named} yet. Write the agent as a project to have it.` };
  };
  return partsOf(whole).map((p) => ({ at: p.at, ...(p.platform ? { platform: p.platform } : {}), ...(own(p.at) ?? line(p.at)) }));
}
