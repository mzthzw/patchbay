// What the agent is written out for, and what that needs there. Nothing is put anywhere from this page.
import { useEffect, useRef } from "react";
import type { HostId } from "../../../src/blueprint/types.ts";
import { change, data, live, loadParts } from "../data/state.ts";
import { envOf } from "../lib/env.ts";
import { at, useParam } from "../lib/route.ts";
import { useTravel } from "../lib/travel.ts";
import { many } from "../lib/words.ts";
import { server } from "../outputs/server.ts";
import type { Kept } from "../outputs/shapes.ts";
import { store } from "../lib/store.ts";
import { Failed, Mark, Waiting } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { Own, useOwn } from "./Own.tsx";

/** What stands written of an agent for its host. null: nothing yet. */
const wrote = store<{ name: string; kept?: Kept | null; bad: string }>({ name: "", bad: "" });
async function look(name: string) { if (wrote.get().name !== name) wrote.set({ name, kept: undefined, bad: "" } as never); try { const kept = await server.written(name, "project"); if (wrote.get().name === name) wrote.set({ kept, bad: "" }); } catch (e) { if (wrote.get().name === name) wrote.set((e as { status?: number }).status === 404 ? { kept: null, bad: "" } : { bad: (e as Error).message }); } }
/** Regions are named by each cloud, so one is kept only within the same cloud. */
const cloud = (id: string) => id.split("-")[0]!;

export default function Host() {
  const b = data.use((s) => s.agent?.blueprint), name = data.use((s) => s.name), parts = data.use((s) => s.parts), own = useOwn("host"), list = useRef<HTMLUListElement>(null), [, setShow] = useParam("show"), id = b?.host.id;
  useEffect(() => { if (!data.get().parts) void loadParts(); }, []); useEffect(() => { if (!name) return; void look(name); return live((e) => { if (e.type === "wrote" && e.agent === name) void look(name); }); }, [name]); useTravel(list, id);
  const h1 = <h1>What is it written out for?</h1>; if (!b || !parts) return <>{h1}<Waiting n={4} tall={58} /></>;
  const now = parts.hosts.find((h) => h.id === b.host.id), others = parts.hosts.filter((h) => h.id !== b.host.id);
  const choose = (to: HostId, says: string) => { change({ host: { id: to, ...(b.host.region && cloud(to) !== cloud(b.host.id) ? { region: null } : {}), ...(b.host.options ? { options: null } : {}) } }, `Now for ${says}.`); setShow(undefined, "replace"); };
  return <>{h1}
    <ul ref={list} className="rows">{now && <li key={now.id} data-key={now.id} id={`host.${now.id}`} data-share={`part:host.${now.id}`}><div className="row fr-row" aria-current="true"><Mark logo={now.logo} name={now.name} size={28} beside /><span className="row-words"><b>{now.name}</b><span>{now.does}</span></span></div></li>}</ul>
    {now && <dl className="ho-facts">{now.needs.length > 0 && <div><dt>Needs</dt><dd>{now.needs.map((n) => <span key={n}>{n}</span>)}</dd></div>}{now.cost && <div><dt>Costs</dt><dd>{now.cost}</dd></div>}</dl>}
    <Written name={name} revision={data.get().agent?.revision ?? ""} />
    <Own key={b.host.id} list={own} />
    <section className="sec"><h2>Others</h2><ul className="rows">{others.map((h) => <li key={h.id} data-key={h.id}><button type="button" className="row" onClick={() => choose(h.id, h.name)}><Mark logo={h.logo} name={h.name} size={28} beside /><span className="row-words"><b>{h.name}</b><span>{h.does}{h.cost ? `. ${h.cost}` : ""}</span></span><span className="row-end">Choose</span></button></li>)}</ul></section>
  </>;
}
function Written({ name, revision }: { name: string; revision: string }) {
  const { kept, bad } = wrote.use((s) => s.name === name ? s : NONE), to = at(name, "outputs", { to: "project" }); if (bad) return <section className="sec"><h2>Files</h2><Failed says={bad} again={() => void look(name)} /></section>; if (kept === undefined) return <section className="sec"><h2>Files</h2><Waiting n={2} tall={30} /></section>;
  if (!kept) return <section className="sec"><h2>Files</h2><p className="none">Not written out yet. <Link className="text" to={to}>Write it out</Link></p></section>;
  const keys = envOf(kept.files), top = [...new Map(kept.files.map((f) => { const [a = "", ...more] = f.path.split("/"); return [more.length ? `${a}/` : a, 0] as const; })).keys()].map((p) => ({ p, n: p.endsWith("/") ? kept.files.filter((f) => f.path.startsWith(p)).length : 0 }));
  return <><section className="sec"><h2>Files</h2><p className="ho-at"><Link className="text" to={to}>{many(kept.files.length, "file")}</Link> in <code>{kept.path}</code>{kept.revision !== revision && ". The agent has changed since"}</p><ul className="ho-files">{top.map(({ p, n }) => <li key={p}><code>{p}</code>{n > 0 && <span>{many(n, "file")}</span>}</li>)}</ul></section>
    {(keys.length > 0 || kept.logins.length > 0) && <section className="sec"><h2>Secrets and settings it is given there</h2><dl className="ho-keys">{keys.map((k) => <div key={k.name}><dt><code>{k.name}</code></dt><dd>{k.about}</dd></div>)}{kept.logins.map((l) => <div key={`${l.platform}.${l.name}`}><dt>{l.name}</dt><dd>{l.where}. {l.whose === "each person" ? "Each person's own" : "One for all"}</dd></div>)}</dl></section>}</>;
}
const NONE: { name: string; kept?: Kept | null; bad: string } = { name: "", bad: "" };
