// A connection as the server would give it, from what the vendor's own pages say (catalogue/facts).
import { readFileSync } from "node:fs";
import type { Facts } from "../../src/catalogue/facts.ts";
import type { Connection, SignIn } from "../../src/server/connect.ts";

const facts = (id: string) => JSON.parse(readFileSync(new URL(`../../catalogue/facts/${id}.json`, import.meta.url), "utf8")) as Facts;
const KIND = { "oauth-code": "app", "oauth-client": "account", jwt: "account", key: "key", basic: "key", signed: "key" } as const;
export const connection = (platform: string, whose: "person" | "service"): Connection => { const x = facts(platform); return { platform, whose, agents: [], state: "practice", needs: x.before.map((n) => ({ ...n, done: "no" })), ways: x.ways.map((w, i): SignIn => ({ id: `${w.auth}-${i}`, kind: KIND[w.auth], auth: w.auth, name: w.name, as: w.as, says: w.name, steps: [], fields: w.fields, from: w.from })) }; };
