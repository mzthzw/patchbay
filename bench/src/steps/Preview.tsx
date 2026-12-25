// The first exchange with this agent, drawn as the app it is met in draws it. A picture: nothing in it can be pressed.
import { Fragment, type ReactNode } from "react";
import type { Blueprint, FrontId } from "../../../src/blueprint/types.ts";
import type { Exchange } from "../lib/exchange.ts";
import type { Mark as Logo } from "../data/api.ts";
import { nameOf, platform } from "../data/state.ts";
import { cx } from "../lib/words.ts";
import { Mark } from "../ui/index.ts";
import "./preview.css";

interface P { id: FrontId; b: Blueprint; ex: Exchange; set: Record<string, unknown> }
const first = (s: string) => s.trim().charAt(0).toUpperCase(), stop = (s: string) => /[.?!]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`;
/** An address breaks after its @ and its dots, never inside a word. */
export const Breaks = ({ says }: { says: string }) => <>{says.split(/(?<=[@.])(?=\S)/).map((x, i) => <Fragment key={i}>{i > 0 && <wbr />}{x}</Fragment>)}</>;
const DOT = /^\s*[•*-]\s+/;
export const Lines = ({ says }: { says: string }) => <>{says.split("\n").map((l, i) => <p key={i} className={DOT.test(l) ? "pv-dot" : undefined}>{DOT.test(l) ? l.replace(DOT, "") : l}</p>)}</>;
export const Face = ({ of, me }: { of: string; me?: boolean }) => <span className={cx("pv-face", me && "pv-face-me")} aria-hidden>{first(of) || "?"}</span>;
/** Which apps draw a line as a bubble, and which as a row with a name over it. */
export const BUBBLES = new Set<string>(["teams", "google-chat", "telegram", "whatsapp", "sms", "zoom", "web", "widget"]), PLAIN = new Set<string>(["sms"]), SAYS: Partial<Record<FrontId, string>> = { slack: "App", discord: "APP", "google-chat": "App", webex: "Bot" };

function Ask({ ex, cards, under }: { ex: Exchange; cards: boolean; under: boolean }) {
  const a = ex.ask!, p = platform(a.platform), name = nameOf(a.platform); if (!cards) return <><p>{stop(a.about)}</p>{a.facts.map((f) => <p key={f.name}>{f.name}: {f.is}</p>)}{a.words && <Lines says={a.words} />}<p>Answer yes or no.</p></>;
  const keys = <span className="pv-keys"><span className="pv-yes">Yes</span><span className="pv-no">No</span></span>;
  return <div className="pv-card"><p className="pv-in"><Mark logo={p?.logo as Logo | undefined} name={name} size={16} beside />{name}</p><p className="pv-about">{a.about.trim().replace(/\.$/, "")}</p>{a.facts.length > 0 && <dl>{a.facts.map((f) => <div key={f.name}><dt>{f.name}</dt><dd><Breaks says={f.is} /></dd></div>)}</dl>}{a.words && <blockquote className="pv-words"><Lines says={a.words} /></blockquote>}{!under && keys}</div>;
}
function Chat({ id, b, ex, set }: P) {
  const bubble = BUBBLES.has(id), cards = !PLAIN.has(id) && set.cards !== "text", under = id === "telegram" || id === "whatsapp", who = ex.who ?? "You", tag = SAYS[id];
  const line = (me: boolean, body: ReactNode, k: string) => <li key={k} className={cx("pv-line", me && "pv-me")}>{(!bubble || !me) && id !== "sms" && id !== "whatsapp" && id !== "telegram" && <Face of={me ? who : b.title} me={me} />}<div className="pv-said">{(!bubble || (!me && (id === "teams" || id === "google-chat"))) && <p className="pv-name"><b>{me ? who : b.title}</b>{!me && tag && <span className="pv-tag">{tag}</span>}<time>09:12</time>{!me && id === "teams" && set.label === true && <span className="pv-tag">AI generated</span>}</p>}<div className="pv-body">{body}</div>{k === "ask" && cards && under && <span className="pv-keys"><span>Yes</span><span>No</span></span>}</div></li>;
  return <ul className="pv-chat">{ex.says && line(true, <p>{ex.says}</p>, "said")}{ex.ask && line(false, <Ask ex={ex} cards={cards} under={under} />, "ask")}{ex.answer && line(false, <Lines says={ex.answer} />, "answer")}</ul>;
}
function Letter({ b, ex, set }: P) {
  const from = typeof set.from === "string" ? set.from : b.title, at = typeof set.address === "string" ? set.address : "", who = ex.who ?? "", a = ex.ask;
  return <div className="pv-letter"><h4>{ex.says ? `Re: ${ex.says}` : b.title}</h4><p className="pv-from"><Face of={from} /><span><b>{from}</b>{at && <span> &lt;{at}&gt;</span>}<br /><span>{who ? `to ${who}` : "to you"}</span></span><time>09:12</time></p>
    <div className="pv-body">{who && <p>{who.split(" ")[0]},</p>}{a && <><p>{stop(a.about)}</p>{a.facts.map((f) => <p key={f.name}>{f.name}: {f.is}</p>)}{a.words && <Lines says={a.words} />}<p>Answer yes and it goes ahead. Answer no and nothing is done.</p></>}{ex.answer && <Lines says={ex.answer} />}{ex.says && set.quote !== false && <div className="pv-quote"><p>{ex.says}</p></div>}</div></div>;
}
function Call({ b, ex }: P) {
  const a = ex.ask, say: [string, string][] = [...(ex.says ? [["Caller", ex.says] as [string, string]] : []), ...(a ? [[b.title, `${stop(a.about)} ${a.facts.map((f) => `${f.name}: ${f.is}.`).join(" ")} Shall I go ahead?`.replace(/\s+/g, " ")] as [string, string]] : []), ...(ex.answer ? [[b.title, ex.answer.replaceAll("• ", "")] as [string, string]] : [])];
  return <dl className="pv-call">{say.map(([who, says], i) => <div key={i}><dt>{who}</dt><dd><Lines says={says} /></dd></div>)}</dl>;
}
const short = (s: string) => s.length > 220 ? `${s.slice(0, s.lastIndexOf(" ", 220))} …` : s;
function Program({ id, b, ex, set }: P) {
  const text = ex.answer ?? (ex.ask ? `${stop(ex.ask.about)} It waits for a yes.` : ""), says = ex.says ?? "", json = (x: unknown) => JSON.stringify(x, null, 2);
  if (id === "cli") return <pre className="pv-code"><b>$ {b.name} {JSON.stringify(says)}</b>{"\n"}{set.output === "json" ? json({ text: short(text) }) : ex.ask && !ex.answer ? `${stop(ex.ask.about)}\n${ex.ask.facts.map((f) => `  ${f.name}: ${f.is}\n`).join("")}Go ahead? [y/n]` : text}</pre>;
  if (id === "mcp" || id === "a2a") { const whole = { name: b.name.replaceAll("-", "_"), description: short(b.job) }, each = b.tools.map((t) => ({ name: t.name, description: short(t.use) })), list = set.shows === "tools" ? each : set.shows === "both" ? [whole, ...each] : [whole]; return <pre className="pv-code"><b>{id === "mcp" ? "tools/list" : "What other agents see"}</b>{"\n"}{json(list.slice(0, 3))}{list.length > 3 ? `\n… ${list.length - 3} more` : ""}</pre>; }
  return <pre className="pv-code"><b>POST /say</b>{"\n"}{json({ text: says, ...(ex.who ? { person: { name: ex.who } } : {}) })}{"\n\n"}<b>200</b>{"\n"}{json({ text: short(text) })}</pre>;
}
/** The agent's own colour and what can be read on it, where it has one. */
export const own = (set: Record<string, unknown>) => { const colour = typeof set.colour === "string" && /^#[\da-f]{6}$/i.test(set.colour) ? set.colour : undefined, light = colour && [1, 3, 5].reduce((n, i, k) => n + parseInt(colour.slice(i, i + 2), 16) * [.299, .587, .114][k]!, 0) > 160; return colour ? { ["--pv-key" as string]: colour, ["--pv-on" as string]: light ? "#000" : "#fff" } : undefined; };
const HEAD = new Set<string>(["teams", "slack", "google-chat", "webex", "zoom", "discord", "telegram", "whatsapp", "sms", "web", "widget", "voice"]), CODE = new Set<string>(["api", "mcp", "a2a", "cli"]);
export function Preview(p: P & { name: string; place?: string | undefined }) {
  const { id, b, set } = p;
  return <figure className={cx("pv", `pv-${id}`)} data-corners={typeof set.corners === "string" ? set.corners : undefined} style={own(set)}><figcaption className="sr">{`The first exchange, as ${p.name} shows it`}</figcaption>
    {HEAD.has(id) && <p className="pv-head"><Face of={b.title} /><b>{b.title}</b>{id === "voice" && typeof set.number === "string" && <span>{set.number}</span>}</p>}
    {id === "email" ? <Letter {...p} /> : id === "voice" ? <Call {...p} /> : CODE.has(id) ? <Program {...p} /> : <Chat {...p} />}
    {(id === "web" || id === "widget") && <p className="pv-type"><span>Write a message</span></p>}{(id === "web" || id === "widget") && typeof set.notice === "string" && <p className="pv-small">{set.notice}</p>}</figure>;
}
