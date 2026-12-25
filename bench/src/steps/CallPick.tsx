// Finds a call of the agent's platforms by what it does.
import { useEffect, useMemo, useState } from "react";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Effect } from "../../../src/catalogue/types.ts";
import { api, type Hit } from "../data/api.ts";
import { homeOf, plainCall } from "../data/calls.ts";
import { nameOf, platform } from "../data/state.ts";
import { does } from "../lib/words.ts";
import { Combo, Mark, type Option } from "../ui/index.ts";

/** "Update invoices in Xero", for any id. A pattern stays as it is written. */
export const saysCall = (b: Pick<Blueprint, "platforms"> | undefined, id: string) => id.includes("*") ? id : `${plainCall(id)} in ${nameOf(homeOf(b, id).split(".")[0]!)}`;
export function CallPick({ id, label, value, on, platforms, effects, more = [], placeholder, any }: { id?: string; label: string; value: string; on: (id: string) => void; /** By their catalogue names. */ platforms: string[]; effects?: Effect; /** Told before the calls. */ more?: Option[]; placeholder?: string; /** What is typed may stand as it is. */ any?: boolean }) {
  const [q, setQ] = useState(""), [got, setGot] = useState<{ q: string; list: Hit[] }>({ q: "", list: [] }), where = platforms.join(), words = q.trim();
  useEffect(() => { if (!where) return; const c = new AbortController(), t = setTimeout(() => api.find({ q: words || (effects === "read" ? "get list" : "create update"), platforms: where, ...(effects ? { effects } : {}), limit: 40 }, c.signal).then((list) => setGot({ q: words, list }), () => {}), 120); return () => { clearTimeout(t); c.abort(); }; }, [words, where, effects]);
  const options = useMemo<Option[]>(() => [...more, ...got.list.filter((h) => !more.some((m) => m.id === h.id)).map((h): Option => ({ id: h.id, says: h.title, note: `${nameOf(h.platform)}, ${does(h.effect)}`, words: `${h.id} ${got.q}`, logo: <Mark logo={platform(h.platform)?.logo} name={nameOf(h.platform)} size={18} beside /> }))], [got, more]);
  return <Combo {...(id ? { id } : {})} label={label} value={value} options={options} strict={!any} busy={got.q !== words} onType={setQ} onChange={(v) => { if (v) { on(v); setQ(""); } }} placeholder={placeholder ?? "Find a call"} empty="None of its platforms has a call like that." />;
}
