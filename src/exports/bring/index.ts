// A file from n8n or Make made into the beginning of an agent. The file is read as data, and nothing in it is ever run.
import type { Brought } from "../../server/readings.ts";
import { into, type Known } from "./into.ts";
import { knowsMake, readMake } from "./make.ts";
import { knowsN8n, readN8n } from "./n8n.ts";
import { MOST, obj, tooDeep, Unread } from "./seen.ts";

export { Unread };
/** Throws `Unread`, in words for people, where it is neither. */
export function bring(name: string, text: string, known: Known): Brought {
  const file = name.split(/[\\/]/).pop()!.replace(/\.json$/i, "").replace(/[{}\p{Cc}]/gu, "").trim().slice(0, 90) || "Automation";
  if (text.length > MOST.letters) throw new Unread(`“${file}” is over 8 MB. An automation is far smaller than that.`);
  let d: unknown; try { d = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new Unread(`“${file}” cannot be read: it breaks off or is not JSON. n8n and Make give an automation as a .json file; take it from there once more.`); }
  // n8n gives several at once as a list.
  if (Array.isArray(d)) { if (d.length === 1) d = d[0]; else if (d.some(knowsN8n)) throw new Unread(`“${file}” holds ${d.length} workflows. Bring them one at a time.`); }
  try { return made(obj(d), file, known); } catch (e) { if (e instanceof RangeError) throw tooDeep(file); throw e; }
}
function made(o: Record<string, any>, file: string, known: Known): Brought {
  const got = knowsN8n(o) ? readN8n(o, file) : knowsMake(o) ? readMake(o, file) : undefined;
  if (!got) throw new Unread(`“${file}” is a .json file, and not one that n8n or Make writes.`);
  if (!got.seen.count) throw new Unread(`There is no step in “${file}”.`);
  return { id: "", from: got.seen.from, name: got.seen.name, steps: got.seen.count, ...into(got.seen, got.clean, known) };
}
