// Headers a platform wants with every call. Some have one value for everybody, some are looked up after signing in, and the
// rest have to be given by whoever sets it up.
import type { Facts } from "../../catalogue/facts.ts";
import type { Auth } from "../../catalogue/types.ts";

export type Always = { name: string } & ({ value: string } | { find: string; give: string } | { ask: string });
export function alwaysOf(facts: Facts | undefined, base: string): Always[] {
  return (facts?.always ?? []).filter((a) => a.in === "header" && !/^(authorization|user-agent|content-type|.*(token|api-?key))$/i.test(a.name)).map((a): Always => {
    const find = /^(\w+) from GET (https:\/\/\S+)$/.exec(a.value);
    if (find && new URL(find[2]!).host === new URL(base.replace(/[{}]/g, "")).host) return { name: a.name, find: new URL(find[2]!).pathname, give: find[1]! };
    if (/^[\w./+-]+(; ?\w+=[\w.]+)?$/.test(a.value) && /[\d/]/.test(a.value)) return { name: a.name, value: a.value };
    return { name: a.name, ask: a.value };
  });
}
/** A platform may want the token of a sign-in under another name than the usual: Shopify in X-Shopify-Access-Token, Zoho after a word of its own. */
export function tokenIn(auth: Auth | undefined, facts: Facts | undefined): { name: string; prefix?: string } | undefined {
  if (!auth?.kind.startsWith("oauth")) return undefined;
  for (const a of facts?.always ?? []) if (a.in === "header") {
    const word = /^(\S+) <access token>$/.exec(a.value.trim())?.[1];
    if (word || /^the (access )?token\b/i.test(a.value.trim())) return { name: a.name, ...(word ? { prefix: `${word} ` } : {}) };
  }
  return undefined;
}
export const envName = (platform: string, field: string) => `${platform}_${field.replace(new RegExp(`^${platform}\\W+`, "i"), "")}`.replace(/\W+/g, "_").toUpperCase();
