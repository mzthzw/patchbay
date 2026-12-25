// What each call counts its amounts in, worked out here once from its description and written beside the call, so that what
// is written out needs no description at hand. src/exports/code/money.js reads it.
import { approvalsOf, capsOf } from "../runtime/settings.ts";
import type { Operation, Shape, Unit } from "../catalogue/types.ts";
import type { PlatformUse } from "../blueprint/types.ts";
import { isAmount, unitOf, unitSaid } from "../runtime/money.ts";
import type { Whole } from "./types.ts";

export interface Counted {
  /** How it counts where nothing else is said. Absent: nobody says. */ other?: Unit;
  /** Fields that are counted otherwise, by path. */ as?: Record<string, Unit | "unsure">;
  /** Places after the point that differ from the usual: { ISK: 2 }. */ places?: Record<string, number>;
}
type Named = Pick<Shape, "note" | "format" | "type">;
const anything: Named = { type: "any" };
/** What is taken for a field that has no description. */
const usualOf = (op: Pick<Operation, "money">, use: Unit | undefined): Unit | undefined => { const all = [op.money?.integer, op.money?.number].filter((x) => x !== undefined); return use ?? (all.every((x) => x === all[0]) ? all[0] : undefined); };
const inside = (s: Shape | undefined, k: string): Shape | undefined => { let at = s; while (at?.type === "array") at = at.items; return at?.fields?.[k] ?? at?.other; };
const counted = (op: Operation, use: Unit | undefined, as: Record<string, Unit | "unsure">): Counted => { const other = usualOf(op, use); return { ...(other ? { other } : {}), ...(Object.keys(as).length ? { as } : {}), ...(op.money?.places && Object.keys(op.money.places).length ? { places: op.money.places } : {}) }; };

/** For what is sent. `tops`: the fields that are written at all; `named`: those a rule speaks of. Undefined where none of them is an amount. */
export function countedIn(op: Operation, use: PlatformUse, tops: ReadonlySet<string> | undefined, named: ReadonlySet<string> = new Set()): Counted | undefined {
  const as: Record<string, Unit | "unsure"> = {}, other = usualOf(op, use.money);
  let any = false;
  const walk = (all: [string, Shape][], at: string[], up: string): void => {
    for (const [k, s] of all) {
      if (!at.length && tops && !tops.has(k) && !named.has(k)) continue;
      let of: Shape | undefined = s; while (of?.type === "array") of = of.items;
      if (of?.fields) { if (at.length < 6) walk(Object.entries(of.fields), [...at, k], k); continue; }
      if (!isAmount(k, up, ["currency"]) && !named.has(k)) continue;
      any = true;
      const unit = unitOf(op, k, s, use.money);
      if (unit !== (unitSaid(k, anything) ?? other)) as[[...at, k].join(".")] = unit ?? "unsure";
    }
  };
  let body = op.body; while (body?.type === "array") body = body.items;
  walk([...op.params.map((p): [string, Shape] => [p.name, p as unknown as Shape]), ...Object.entries(body?.fields ?? {}).filter(([k]) => !op.params.some((p) => p.name === k))], [], "");
  // Fields that the description does not have are sent all the same where a step writes them.
  if (!any) any = [...(tops ?? [])].some((k) => isAmount(k, "", ["currency"]));
  return any ? counted(op, use.money, as) : undefined;
}
/** For one field of an answer. */
export function countedAt(op: Operation, use: PlatformUse, path: string[]): Counted {
  let s: Shape | undefined = op.result, name = "";
  for (const k of path) if (!/^\d+$/.test(k)) { s = inside(s, k); name = k; }
  const names = path.filter((k) => !/^\d+$/.test(k)), usual = unitSaid(name, anything) ?? usualOf(op, use.money), unit = s ? unitOf(op, name, s, use.money) : usual;
  return counted(op, use.money, unit === usual ? {} : { [names.join(".")]: unit ?? "unsure" });
}

/** Every call that is written in its tools, flows and starts, with what each is given. */
export function written(whole: Whole): { call: string; with: unknown }[] {
  const out: { call: string; with: unknown }[] = [], look = (v: unknown): void => { if (typeof v !== "object" || v === null) return; if (!Array.isArray(v) && typeof (v as { call?: unknown }).call === "string") out.push({ call: (v as { call: string }).call, with: (v as { with?: unknown }).with }); Object.values(v).forEach(look); };
  look([whole.blueprint.tools, whole.blueprint.flows ?? [], whole.blueprint.starts]);
  return out;
}
/** Whether a rule book, a limit or a tool that asks turns on an amount. */
export function onMoney(whole: Whole): boolean {
  const b = whole.blueprint;
  return !!b.rules.spend || !!capsOf(b).amount || !!approvalsOf(b).two || !!b.handover?.over || (b.flows ?? []).some((f) => f.most?.spend) || b.tools.some((t) => typeof t.ask === "object") || whole.books.some(bookOnMoney);
}
export const bookOnMoney = (k: Whole["books"][number]): boolean => Object.values(k.facts ?? {}).some((f) => f.type === "money") || (k.tables ?? []).some((t) => t.in.some((c) => c.type === "money")) || k.rules.some((r) => r.then?.do === "limit" && r.then.of !== "calls");
/** Whether what a write is given says which currency its amount is in. */
export function currencyless(given: unknown): boolean {
  let amount = false, said = false;
  const look = (v: unknown, up: string): void => { if (Array.isArray(v)) v.forEach((x) => look(x, up)); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (/^(currency|currencycode|currencyisocode|currencyid|ccy)$/.test(k.toLowerCase().replace(/[^a-z]/g, ""))) said = true; if (isAmount(k, up, Object.keys(v))) amount = true; look(x, k); } };
  look(given, "");
  return amount && !said;
}
