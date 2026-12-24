// The agent drawn in a few lines: what it works in on the left, itself in the middle, where people meet it on the right, and
// where it lives beneath. The cables are laid on a grid first, so that any number of them joins cleanly.
import type { Shelf } from "../blueprint/shelf.ts";
import type { Blueprint } from "../blueprint/types.ts";
import { sayCron, VERB } from "./asks.ts";
import { frontFace, hostFace, platformName } from "./known.ts";
import { callOf, whole } from "./lay.ts";
import { fitted, width, type Line, type Style } from "./screen.ts";
import { cap, lead, plural, uniq } from "./words.ts";

const UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8;
const CABLE: Record<number, string> = { [UP | DOWN]: "│", [LEFT | RIGHT]: "─", [DOWN | RIGHT]: "┌", [DOWN | LEFT]: "┐", [UP | RIGHT]: "└", [UP | LEFT]: "┘", [UP | DOWN | RIGHT]: "├", [UP | DOWN | LEFT]: "┤", [LEFT | RIGHT | DOWN]: "┬", [LEFT | RIGHT | UP]: "┴", [UP | DOWN | LEFT | RIGHT]: "┼", [UP]: "│", [DOWN]: "│", [LEFT]: "─", [RIGHT]: "─" };

/** What the agent does in a platform, in two or three words. */
export function doesIn(b: Blueprint, id: string, shelf: Shelf): string {
  const p = b.platforms.find((x) => (x.alias ?? x.id) === id), effects = uniq(b.tools.flatMap((t) => { const c = callOf(t); return c && c.split(".")[0] === p?.id ? [shelf.get(c)?.effect ?? "read"] : []; })), writes = effects.filter((e) => e !== "read");
  if (!effects.length) return "nothing yet";
  if (!writes.length || p?.access?.all === "read") return "reads";
  const free = writes.every((e) => (p?.access?.usual?.[e] ?? (b.rules.ask[e] === "never" ? "yes" : "ask")) === "yes");
  return writes.length === 1 && writes[0] !== "create" && writes[0] !== "change" ? (free ? lead(VERB[writes[0]!]) : `asks to ${VERB[writes[0]!].split(" ")[0]}`) : free ? "reads, writes" : "asks to write";
}

export function picture(blueprint: Partial<Blueprint>, shelf: Shelf, size: { width: number; height: number }, fresh: Set<string> = new Set()): Line[] {
  const b = whole(blueprint), W = size.width, H = Math.max(5, size.height), hasHost = H >= 7, body = hasHost ? H - 2 : H;
  const few = <T>(list: T[], label: (x: T) => { text: string; note: string; id: string }) => { const got = list.map(label); return got.length <= body ? got : [...got.slice(0, body - 1), { text: `and ${got.length - body + 1} more`, note: "", id: "" }]; };
  const left = few(b.platforms, (p) => ({ id: `platforms.${p.alias ?? p.id}`, text: p.alias ?? platformName(shelf, p.id), note: doesIn(b, p.alias ?? p.id, shelf) }));
  const right = few(b.fronts, (f) => ({ id: `fronts.${f.id}`, text: frontFace(f.id)?.name ?? f.id, note: "" }));
  const timed = b.starts.find((s) => s.on === "schedule"), about = [b.title || b.name || "Your agent", timed && "cron" in timed ? lead(sayCron(timed.cron)).replace(/^every weekday at /, "weekdays ").replace(/^every (.+) at (?=\d)/, "$1s ") : b.starts.some((s) => s.on === "message") && b.fronts.length ? "when written to" : "nothing starts it yet", b.tools.length ? plural(b.tools.length, "action") : "no actions yet"];
  const boxW = Math.min(Math.max(...about.map(width)) + 4, Math.max(16, Math.floor(W * 0.38))), sideW = Math.floor((W - boxW) / 2), boxL = sideW, boxR = boxL + boxW - 1, top = Math.max(0, Math.floor((body - 5) / 2)), mid = top + 2;
  const flags = Array.from({ length: H }, () => new Uint8Array(W)), chars: (string | undefined)[][] = Array.from({ length: H }, () => Array(W)), styles: (Style | undefined)[][] = Array.from({ length: H }, () => Array(W));
  const put = (r: number, c: number, text: string, style?: Style) => { let i = c; for (const ch of text) { if (i >= 0 && i < W && r < H) { chars[r]![i] = ch; styles[r]![i] = style; if (width(ch) === 2) { chars[r]![i + 1] = ""; i++; } } i++; } };
  const run = (r: number, a: number, z: number, style?: Style) => { for (let c = a; c <= z; c++) { if (c > a) flags[r]![c]! |= LEFT; if (c < z) flags[r]![c]! |= RIGHT; if (style) styles[r]![c] = style; } };
  const drop = (c: number, a: number, z: number) => { for (let r = Math.min(a, z); r <= Math.max(a, z); r++) { if (r > Math.min(a, z)) flags[r]![c]! |= UP; if (r < Math.max(a, z)) flags[r]![c]! |= DOWN; } };
  // The agent.
  run(top, boxL, boxR); run(top + 4, boxL, boxR); drop(boxL, top, top + 4); drop(boxR, top, top + 4);
  about.forEach((t, i) => { const s = fitted(t, boxW - 4); put(top + 1 + i, boxL + 2 + Math.floor((boxW - 4 - width(s)) / 2), s, i ? "dim" : "bold"); });
  // Its cables.
  const side = (items: typeof left, trunk: number, edge: number, west: boolean) => {
    if (!items.length) return;
    const from = Math.max(0, Math.min(mid - Math.floor((items.length - 1) / 2), body - items.length)), room = west ? trunk - 2 : W - trunk - 3;
    items.forEach((x, i) => {
      const r = from + i, s = fitted(x.text, room), note = x.note && width(s) + 2 + width(x.note) <= room ? x.note : "", w = width(s) + (note ? 2 + width(note) : 0), style: Style | undefined = fresh.has(x.id) ? "accent" : undefined;
      if (west) { put(r, 0, s, style ?? (x.id ? undefined : "dim")); if (note) put(r, width(s) + 2, note, "dim"); run(r, w + 1, trunk, style); } else { put(r, W - w, s, style); run(r, trunk, W - w - 2, style); }
    });
    drop(trunk, Math.min(from, mid), Math.max(from + items.length - 1, mid)); run(mid, Math.min(trunk, edge), Math.max(trunk, edge));
  };
  side(left, boxL - 3, boxL, true); side(right, boxR + 3, boxR, false);
  if (!left.length) put(mid, 0, fitted("no systems yet", boxL - 2), "dim");
  if (!right.length) put(mid, boxR + 3, fitted("nobody talks to it yet", W - boxR - 3), "dim");
  // Where it lives.
  if (hasHost) { const c = boxL + Math.floor(boxW / 2), host = fitted(hostFace(b.host.id)?.name ?? b.host.id, W - 2); drop(c, top + 4, top + 5); put(top + 6, Math.max(0, c - Math.floor(width(host) / 2)), host, fresh.has("host") ? "accent" : "dim"); }
  return flags.map((line, r) => { const out: Line = []; let text = "", style: Style | undefined; for (let c = 0; c < W; c++) { const ch = chars[r]![c] ?? (line[c] ? CABLE[line[c]!] ?? " " : " "), s = chars[r]![c] !== undefined ? styles[r]![c] : line[c] ? styles[r]![c] ?? "dim" : undefined; if (s !== style && text) { out.push([text, style]); text = ""; } style = s; text += ch; } if (text) out.push([text, style]); return out; });
}
/** The same in one sentence, for a pipe or a screen reader. */
export function told(blueprint: Partial<Blueprint>, shelf: Shelf): string {
  const b = whole(blueprint), timed = b.starts.find((s) => s.on === "schedule");
  return [`${b.title || b.name || "The agent"}: ${plural(b.tools.length, "action")}`, b.platforms.length ? `works in ${b.platforms.map((p) => `${platformName(shelf, p.id)} (${doesIn(b, p.alias ?? p.id, shelf)})`).join(", ")}` : "works in no system yet", ...(timed && "cron" in timed ? [`starts ${lead(sayCron(timed.cron))}`] : []), ...(b.fronts.length ? [`people reach it by ${b.fronts.map((f) => frontFace(f.id)?.name ?? f.id).join(", ")}`] : []), `lives on ${hostFace(b.host.id)?.name ?? b.host.id}`].map(cap).join(". ") + ".";
}
