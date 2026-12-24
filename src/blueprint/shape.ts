// The outside of agent.yaml held against its schema, and patches that put one place right.
import { isObject } from "../runtime/calls.ts";
import { keyOf, patched } from "./file.ts";
import { SPAN, type Schema } from "./schema.ts";
import { either, nearest } from "./words.ts";

export type Path = (string | number)[];
export type Fix = { label: string; patch: unknown };

/** A patch that sets one place. Lists are addressed by name where their items have one. */
export function patchAt(blueprint: unknown, path: Path, value: unknown): unknown {
  // Where a list has no names, the whole list goes in.
  let node: any = blueprint;
  const keys: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const step = path[i]!;
    if (Array.isArray(node)) {
      const at = typeof step === "number" ? step : node.findIndex((x) => keyOf(x) === step);
      // A new one, by its name.
      if (at < 0) { keys.push(String(step)); node = undefined; continue; }
      const name = keyOf(node[at]);
      if (name === undefined || node.filter((x) => keyOf(x) === name).length > 1) {
        const copy = structuredClone(node);
        let into: any = copy;
        const rest = [at, ...path.slice(i + 1)];
        for (const k of rest.slice(0, -1)) into = into[k as never] ??= {} as never;
        const last = rest.at(-1)!;
        if (value === null) { if (Array.isArray(into)) into.splice(last as number, 1); else delete into[last]; } else into[last as never] = patched(into[last], value) as never;
        return keys.reduceRight<unknown>((v, k) => ({ [k]: v }), copy);
      }
      keys.push(name);
      node = node[at];
    } else { keys.push(String(step)); node = node?.[step]; }
  }
  return keys.reduceRight<unknown>((v, k) => ({ [k]: v }), value);
}


/** Same value under another name. */
export function renameAt(blueprint: unknown, path: Path, name: string): Fix {
  const parent = path.slice(0, -1);
  const holder = parent.reduce<any>((n, k) => (Array.isArray(n) && typeof k === "string" ? n.find((x) => keyOf(x) === k) : n?.[k]), blueprint);
  return { label: `Use ${name}`, patch: patchAt(blueprint, parent, { [path.at(-1)!]: null, [name]: holder?.[path.at(-1)!] }) };
}
export const putAt = (blueprint: unknown, path: Path, value: unknown, label = `Use ${typeof value === "string" ? value : JSON.stringify(value)}`): Fix => ({ label, patch: patchAt(blueprint, path, value) });

/** Every place that does not fit the schema. */
export function shapeFaults(blueprint: unknown, whole: Schema, wrongAt: (path: Path, says: string, fixes: Fix[]) => void): void {
  const put = (path: Path, value: unknown, label?: string) => putAt(blueprint, path, value, label);
  const rename = (path: Path, name: string) => renameAt(blueprint, path, name);
  const walk = (value: unknown, schema: Schema, path: Path): void => {
    const wrong = (says: string, fixes: Fix[] = [], at = path) => wrongAt(at, says, fixes);
    const name = path.length ? `"${String(path.at(-1))}"` : "the file";
    if (schema.oneOf) {
      const fits = schema.oneOf.filter((s) => (isObject(value) ? s.type === "object" : Array.isArray(value) ? s.type === "array" : s.type === "integer" ? Number.isInteger(value) : typeof value === s.type));
      if (!fits.length) return wrong(`${name} should be ${schema.oneOf.map((s) => (s.type === "object" ? "a set of fields" : s.type === "array" ? "a list" : s.enum ? either(s.enum.map(String)) : s.type)).filter((x, i, a) => a.indexOf(x) === i).join(" or ")}`);
      if (Array.isArray(value)) return walk(value, fits[0]!, path);
      if (!isObject(value)) { if (!fits.some((s) => !s.enum || s.enum.includes(value as string))) { const all = fits.flatMap((s) => s.enum ?? []).map(String); wrong(`${name} cannot be ${JSON.stringify(value)}; use ${either(all)}`, nearest(String(value), all, 1, 0.3).map((n) => put(path, n))); } return; }
      if (fits.length === 1 && !fits[0]!.properties?.on) return walk(value, fits[0]!, path);
      const tells = (s: Schema) => s.required!.filter((r) => (schema.tell ? schema.tell.includes(r) : !["id", "when", "do", "with"].includes(r)));
      const told = fits.filter((s) => (s.properties!.on ? s.properties!.on.enum!.includes(value.on as string) : tells(s).some((r) => Object.hasOwn(value, r))));
      if (told.length) return walk(value, told[0]!, path);
      if (fits[0]!.properties!.on) { const all = fits.map((s) => String(s.properties!.on!.enum![0])); return wrong(`"on" cannot be ${JSON.stringify(value.on)}; use ${either(all)}`, nearest(String(value.on), all, 1, 0.3).map((n) => put([...path, "on"], n))); }
      return wrong(`needs one of ${either(fits.map((s) => tells(s)[0]!))}`);
    }
    if (schema.type === "object") {
      if (!isObject(value)) return wrong(`${name} should be a set of fields`);
      for (const key of Object.keys(value)) {
        const sub = schema.properties?.[key];
        if (sub) walk(value[key], sub, [...path, key]);
        else if (schema.additionalProperties === false) {
          const known = Object.keys(schema.properties ?? {});
          const near = nearest(key, known.filter((k) => !Object.hasOwn(value, k)), 1);
          wrong(`there is no "${key}" here; ${near.length ? `did you mean "${near[0]}"?` : `it takes ${either(known)}`}`, near.map((n) => rename([...path, key], n)), [...path, key]);
        } else if (typeof schema.additionalProperties === "object") walk(value[key], schema.additionalProperties, [...path, key]);
      }
      for (const key of schema.required ?? []) if (value[key] === undefined || value[key] === null) {
        if (path.length === 0 && ["platforms", "tools", "fronts", "host", "tests", "instructions"].includes(key)) continue;
        wrong(`"${key}" is needed${schema.properties?.[key]?.description ? `: ${lead(schema.properties[key]!.description!)}` : ""}`, [], [...path, key]);
      }
      return;
    }
    if (schema.type === "array") {
      if (!Array.isArray(value)) return wrong(`${name} should be a list`);
      value.forEach((v, i) => walk(v, schema.items ?? {}, [...path, i]));
      return;
    }
    if (!schema.type) return;
    const kind = schema.type === "integer" ? Number.isInteger(value) : typeof value === schema.type;
    if (!kind) return wrong(`${name} should be ${schema.type === "string" ? "text" : schema.type === "boolean" ? "true or false" : schema.type === "integer" ? "a whole number" : "a number"}`, schema.type === "string" && typeof value !== "object" && value !== null ? [put(path, String(value), "Put it in quotes")] : []);
    if (schema.enum && !schema.enum.includes(value as string)) return wrong(`${name} cannot be ${JSON.stringify(value)}; use ${either(schema.enum.map(String))}`, nearest(String(value), schema.enum.map(String), 1, 0.3).map((n) => put(path, n)));
    if (schema.pattern && !new RegExp(schema.pattern).test(value as string)) {
      const tidy = schema.pattern.includes("_]{0") || schema.pattern.includes("0-9_]*") ? String(value).trim().replace(/[^A-Za-z0-9_]+/g, "_").replace(/^[^A-Za-z]+/, "") : String(value).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const fixedUp = schema.pattern.startsWith("^[a-z]") ? tidy.toLowerCase() : tidy;
      return wrong(`${name} cannot be ${JSON.stringify(value)}: ${schema.pattern.startsWith("^/") ? "start it with a /" : schema.pattern === SPAN ? "write a number and minutes, hours, days, weeks or months, e.g. 3 days" : schema.pattern.startsWith("^\\d") ? "write the day as 2026-06-15" : schema.pattern.startsWith("^[A-Z]{3}") ? "use a three-letter code such as GBP" : schema.pattern.includes("_") ? "use letters, digits and underscores, starting with a letter" : "use lowercase letters, digits and dashes"}`, new RegExp(schema.pattern).test(fixedUp) ? [put(path, fixedUp)] : []);
    }
    if (schema.minimum !== undefined && (value as number) < schema.minimum) wrong(`${name} should be ${schema.minimum} or more`);
  };
  walk(blueprint, whole, []);
}
const lead = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
