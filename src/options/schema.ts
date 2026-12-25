// The parts of agent.yaml that hold settings, as the checker walks them. Made from the list, so that a setting is described once.
import type { Schema } from "../blueprint/schema.ts";
import { ownPlace, PLACES } from "./full.ts";
import { options } from "./index.ts";
import { SPAN } from "./kinds.ts";
import { parts } from "./paths.ts";
import type { Kind, Option } from "./types.ts";

export function schemaOf(k: Kind): Schema {
  switch (k.is) {
    case "yes/no": return { type: "boolean" };
    case "choice": { const one: Schema = { type: "string", enum: k.of.map((c) => c.id) }; return k.many ? { type: "array", items: one } : one; }
    case "number": return { type: "number", ...(k.least !== undefined ? { minimum: k.least } : {}) };
    case "time": return { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" };
    case "span": return { type: "string", pattern: SPAN };
    case "colour": return { type: "string", pattern: "^#[0-9a-fA-F]{6}$" };
    case "list": return { type: "array", items: schemaOf(k.of) };
    case "map": return { type: "object", additionalProperties: schemaOf(k.of) };
    case "rows": { const line: Schema = { type: "object", properties: Object.fromEntries(Object.entries(k.fields).map(([f, d]) => [f, { ...schemaOf(d.value), description: d.label }])), required: Object.keys(k.fields).filter((f) => !k.fields[f]!.may), additionalProperties: false }; return k.single ? line : { type: "array", items: line }; }
    case "pick": return k.many ? { type: "array", items: { type: "string" } } : { type: "string" };
    default: return { type: "string" };
  }
}
const about = (o: Option): Schema => ({ ...schemaOf(o.value), description: `${o.label}. ${o.about}` });
const group = (list: Option[], description: string): Schema => ({ type: "object", description, additionalProperties: false, properties: Object.fromEntries(list.map((o) => [parts(o.at).at(-1)!.key, about(o)])) });

const SAYS: Record<string, string> = { answers: "What it says and how", people: "Who may use it", calls: "How it calls platforms", approvals: "How somebody is asked to say yes", limits: "How much it may do before it stops", work: "How it goes about its work", privacy: "What is hidden and how long things are kept", records: "What it writes down about its work", release: "How a new version reaches people", testing: "What has to pass, and how often" };
export const placeSchemas = (): Record<string, Schema> => Object.fromEntries(PLACES.map((p) => [p, group(options().filter((o) => parts(o.at)[0]!.key === p), SAYS[p]!)]));
const optionsOf = (list: "fronts" | "host", id: string): Schema => group(options().filter((o) => ownPlace(o) && parts(o.at)[0]!.key === list && parts(o.at)[0]!.of!.includes(id)), "Its own settings");
/** The settings one front end has, or one host. */
export const frontSchema = (id: string): Schema => optionsOf("fronts", id);
export const hostSchema = (id: string): Schema => optionsOf("host", id);
