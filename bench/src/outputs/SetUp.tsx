import { nameOf, platform } from "../data/state.ts";
import { Copy, CopyLine } from "../ui/Copy.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Mark } from "../ui/Mark.tsx";
import type { Login, Out, Written } from "./shapes.ts";
import { PROVED } from "./ways.ts";

const Out = ({ page, says }: { page: string; says: string }) => <a className="text out-page" href={page} target="_blank" rel="noreferrer">{says}<Icon name="out" size={14} /></a>;
const host = (page: string) => { try { return new URL(page).host.replace(/^www\./, ""); } catch { return page; } };
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export function Logins({ all, where }: { all: Login[]; where: string }) {
  if (!all.length) return <p className="out-none">It needs no login.</p>;
  return <div className="out-logins" role="table" aria-label={`Logins to make in ${where}`}><div role="row" className="out-login out-login-head"><span role="columnheader">Platform</span><span role="columnheader">Name it exactly</span><span role="columnheader">Kind and what to allow</span><span role="columnheader">Whose it is</span></div>{all.map((l, i) => <div role="row" className="out-login" key={i}>
    <span role="cell" className="out-login-who"><Mark logo={platform(l.platform)?.logo} name={nameOf(l.platform)} size={20} beside /><b>{nameOf(l.platform)}</b></span><span role="cell" className="out-login-name"><span>{l.name}</span><Copy text={l.name} what={`the name ${l.name}`} /><small>{l.where}</small></span><span role="cell">{l.kind}{l.scopes.length > 0 && <span className="out-scopes">{l.scopes.map((s) => <code key={s}>{s}</code>)}<Copy text={l.scopes.join(" ")} what={`what to allow in ${nameOf(l.platform)}`} /></span>}</span><span role="cell" className={l.whose === "one for all" ? "out-all" : undefined}>{l.whose === "one for all" ? <><b>One for everybody</b><small>Whoever talks to the agent works with this account's rights.</small></> : <>Each person's own<small>They sign in the first time they need it.</small></>}</span></div>)}</div>;
}
export const Next = ({ all }: { all: Written["next"] }) => <ol className="out-next">{all.map((n, i) => <li key={i}><div><p>{n.says}</p>{n.command && <CopyLine text={n.command} what={`step ${i + 1}`} />}{n.page && <Out page={n.page} says={host(n.page)} />}</div></li>)}</ol>;
/** How far it was tried, in the words of what was done and nothing more. */
export const Checks = ({ all, out }: { all: Written["checked"]; out: Out }) => <ul className="out-checks">{all.map((c, i) => <li key={i}><b>{PROVED[c.how]}</b><p>{c.says}</p></li>)}<li><b>The way it is written</b><p>{PROVED[out.proved.level]}, {out.proved.version}, {day(out.proved.on)}.{out.taken[0] && <> <Out page={out.taken[0].page} says={out.taken[0].says} /></>}</p></li></ul>;
