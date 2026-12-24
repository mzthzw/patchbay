// What each platform is tried on, and how far each call has been proved. The sign-ins themselves are kept in basic/joined.ts.
import type { Blueprint, PlatformUse } from "../../../src/blueprint/types.ts";
import type { Connection, Proof, ProofRow } from "../../../src/server/connect.ts";
import { keepSame } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import { ask } from "./api.ts";
import { live } from "./state.ts";

export type { Connection, Proof, ProofRow };
export type On = NonNullable<PlatformUse["on"]>;
export interface Tried { /** What a try really reaches. Practice until it is signed in to the very kind of account that was chosen. */ on: On; chosen: On; /** Whose rights it is set to work with. */ as: PlatformUse["as"]; c?: Connection }
export function tried(use: PlatformUse, all: Connection[] | null | undefined): Tried {
  const real = all?.filter((c) => c.platform === use.id && c.state !== "practice") ?? [], c = real.find((x) => x.whose === use.as) ?? real[0], chosen = use.on ?? "practice";
  return { on: chosen !== "practice" && c?.state === "connected" && c.to === chosen && c.whose === use.as ? chosen : "practice", chosen, as: use.as, ...(c ? { c } : {}) };
}

const OWN = ["oauth-client", "jwt", "key", "basic", "signed"];
/** The ways an account of its own signs in, best first. */
export const ownKinds = (kinds: string[]) => OWN.filter((k) => kinds.includes(k));
/** It starts at a time or when something happens, with nobody there to sign in. */
export const alone = (b: Blueprint) => [...b.starts, ...(b.flows ?? []).flatMap((f) => f.starts ?? [])].some((s) => s.on !== "message" && (s.on as string) !== "agent");
/** The same platform with each person's rights, or with those of one account. */
export function useAs(as: PlatformUse["as"], kinds: string[], lone: boolean) {
  const own = ownKinds(kinds)[0]; return as === "person" ? { as, auth: "oauth-code", alone: lone ? { auth: own ?? "oauth-code" } : null } : { as, auth: own ?? kinds[0] ?? "key", alone: null };
}

export const RANK: Proof[] = ["described", "rules", "practised", "answers", "read", "written"];
export const furthest = (r: ProofRow) => r.proved.toSorted((a, b) => RANK.indexOf(b.level) - RANK.indexOf(a.level))[0];
export const proof = store<{ name: string; rows: ProofRow[] | null; bad: string }>({ name: "", rows: null, bad: "" });
export async function loadProof(name: string) {
  if (proof.get().name !== name) proof.set({ name, rows: null, bad: "" });
  try { const rows = await ask<ProofRow[]>("GET", `/agents/${encodeURIComponent(name)}/proof`); if (proof.get().name === name) proof.set((s) => ({ rows: keepSame(s.rows, rows), bad: "" })); } catch (x) { if (proof.get().name === name) proof.set({ bad: x instanceof Error ? x.message : String(x) }); }
}
let due: ReturnType<typeof setTimeout> | undefined; const soon = () => { clearTimeout(due); due = setTimeout(() => void loadProof(proof.get().name), 250); };
live((e) => {
  const { name, rows } = proof.get(); if (!rows) return;
  if (e.type === "proof") { if (!e.agent || e.agent === name) proof.set({ rows: rows.some((r) => r.call === e.row.call) ? rows.map((r) => r.call === e.row.call ? e.row : r) : [...rows, e.row] }); }
  else if (e.type === "connection" || e.type === "learned" || (e.agent === name && (e.type === "changed" || (e.type === "test" && e.state !== "running")))) soon();
});
