// One rule book, read through: every rule as the company would say it, what it does, and the clause it comes from.
import { useDeferredValue, useEffect, useState } from "react";
import type { Act, Per, Rule, Who } from "../../../src/rules/types.ts";
import { Refused } from "../data/api.ts";
import { where, useParam } from "../lib/route.ts";
import { many } from "../lib/words.ts";
import { Sheet } from "../ui/Float.tsx";
import { Link } from "../ui/Link.tsx";
import { Failed, Search } from "../ui/Parts.tsx";
import { Table, type Column } from "../ui/Table.tsx";
import { from, type RuleBook } from "./api.ts";
import { fits } from "./finder.ts";
import { Slow } from "./Pages.tsx";
import { loadShelf, shelf } from "./state.ts";
import { homeOf } from "./way.ts";
import { Who as Agent } from "./Who.tsx";

type Named = Record<string, { about: string }> | undefined;
const plain = (s: string) => s.replace(/[-_.]/g, " "), cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1),
  /** "Invoices.DueDate" as a person would say it: the due date. */ field = (s: string) => `the ${s.split(".").at(-1)!.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]/g, " ").toLowerCase()}`, who = (w: Who, groups: Named): string => w === "person" ? "the person asking" : Array.isArray(w) ? w.map((x) => who(x, groups)).join(", then ") : "group" in w ? plain(w.group) : "table" in w ? "whoever a table names" : "somebody looked up";
const per = (p: Per | Per[]) => [p].flat().sort((a, b) => Number(a === "person") - Number(b === "person")).map((x) => x === "conversation" ? "in one conversation" : x === "person" ? "for each person" : `a ${x}`).join(" ");
/** What a rule does, short enough for a column. */
export function acts(a: Act, groups?: Named): string {
  switch (a.do) {
    case "stop": return "Stops it"; case "allow": return "Goes ahead without asking"; case "ask": return `Asks ${who(a.who, groups)}`; case "need": return "Something must come first";
    case "limit": return `At most ${a.currency ? a.most.toLocaleString("en-GB", { style: "currency", currency: a.currency, maximumFractionDigits: 0 }) : `${a.most.toLocaleString("en-GB")} ${plain(a.of)}`} ${per(a.per)}`; case "set": return `Fills in ${field(a.field)}`; case "hide": return `Keeps back ${a.fields.map(field).join(", ")}`;
    case "only": return "Shows only some of them"; case "look": return "By a table"; case "say": return "Says something";
  }
}
const told = (a: Act) => a.do === "stop" || a.do === "need" ? a.tell : a.do === "say" ? a.text : "", held = (r: Rule) => (r.held ?? (r.when ? "code" : [r.on].flat().every((o) => o === "answer") ? "read" : "code")) === "code" ? "By code, every time" : "By the model, which reads it";
const day = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** One rule may stand twice, for before a day and from it on. */
export const keyOf = (r: Pick<Rule, "id" | "starts">) => r.starts ? `${r.id} ${r.starts}` : r.id;

export default function Book() {
  const name = where.use((s) => s.route.part.book ?? ""), [got, set] = useState<RuleBook | null>(null), [bad, setBad] = useState<Error | null>(null), [n, again] = useState(0), [q, setQ] = useState(""), words = useDeferredValue(q.trim()), [rule, setRule] = useParam("rule"), uses = shelf.use((s) => s.at?.books.find((b) => b.name === name)?.agents);
  useEffect(() => { let on = true; void loadShelf(); from.book(name).then((b) => { if (on) { set(b); setBad(null); } }, (e: Error) => on && setBad(e)); return () => { on = false; }; }, [name, n]);
  const all = <Link className="button button-2" to="/library?show=rules">All rule books</Link>;
  if (!got) return bad instanceof Refused && bad.status === 404 ? <><h1>No rule book called “{name}”</h1><p className="lead">It may have been renamed or removed.</p>{all}</> : <><h1>Rule book</h1>{bad ? <Failed says={bad.message} again={() => again(n + 1)} /> : <Slow />}</>;
  const rows = got.rules.filter((r) => !words || fits(words, r.says, `${r.id} ${r.from?.at ?? ""} ${acts(r.then, got.groups)}`) > 0);
  const open = got.rules.find((r) => keyOf(r) === rule) ?? got.rules.find((r) => r.id === rule) ?? null, setOpen = (r: Rule | null) => setRule(r ? keyOf(r) : undefined, r ? "push" : "replace");
  const columns: Column<Rule>[] = [
    { id: "id", head: "Rule", width: "104px", mono: true, cell: (r) => r.id, by: (r) => r.id }, { id: "says", head: "What it says", width: "minmax(280px, 2fr)", cell: (r) => <span title={r.says}>{r.says}</span>, by: (r) => r.says },
    { id: "acts", head: "What happens", width: "minmax(200px, 1fr)", cell: (r) => `${acts(r.then, got.groups)}${r.starts && Date.parse(r.starts) > Date.now() ? `, from ${day(r.starts)}` : r.ends ? `, until ${day(r.ends)}` : ""}`, by: (r) => acts(r.then, got.groups) }, { id: "from", head: "Clause", width: "84px", cell: (r) => r.from?.at ?? "", by: (r) => r.from?.at ?? "" }, { id: "tests", head: "Tests", width: "72px", end: true, cell: (r) => r.tests?.length ?? 0, by: (r) => r.tests?.length ?? 0 }];
  return <><div className="place-top"><div><h1>{got.title}</h1><p className="place-says">{got.about}</p></div>{all}</div>
    <dl className="facts book-facts"><div><dt>Rules</dt><dd>{many(got.rules.length, "rule")}{!!got.tables?.length && <small>{many(got.tables.length, "table")} they look things up in</small>}</dd></div>
      <div><dt>Taken from</dt><dd>{[...new Set(got.rules.flatMap((r) => r.from ? [r.from.file.split("/").at(-1)!] : []))].join(", ") || "Written here"}</dd></div>
      <div><dt>Who says yes</dt><dd>{Object.entries(got.groups ?? {}).map(([id, g]) => <span key={id}>{cap(plain(id))}<small>{g.about}</small></span>)}{!got.groups && "The person asking"}</dd></div>
      <div><dt>Used by</dt><dd>{uses?.length ? uses.map((a) => <Link key={a} className="text" to={homeOf(a)}><Agent name={a} /></Link>) : "No agent yet"}</dd></div></dl>
    {rule && !open && <p className="place-says" role="alert">There is no rule {rule.split(" ")[0]} in this book now.</p>}
    <div className="shelf-find book-find"><Search value={q} onChange={setQ} label="Find a rule" /></div>
    <Table label="Rules" rows={rows} columns={columns} id={keyOf} open={setOpen} opens={(r) => `Open rule ${r.id}`} phone={(r) => <><b>{r.says}</b><small>{r.id}. {acts(r.then, got.groups)}</small></>} empty="No rule has those words." />
    <One r={open} groups={got.groups} close={() => setOpen(null)} /></>;
}
function One({ r, groups, close }: { r: Rule | null; groups: Named; close: () => void }) {
  const [last, keep] = useState(r); useEffect(() => { if (r) keep(r); }, [r]); const x = r ?? last; if (!x) return null; const rows: [string, React.ReactNode][] = [
    ["What happens", <>{acts(x.then, groups)}{told(x.then) && <small>It says: {told(x.then)}</small>}</>], ["Looks at", <code>{[x.on].flat().join(", ")}</code>], ...(x.when ? [["Only when", <code>{x.when}</code>] as [string, React.ReactNode]] : []), ["Held to", held(x)],
    ...(x.starts || x.ends ? [["Holds", [x.starts && `from ${day(x.starts)}`, x.ends && `to ${day(x.ends)}`].filter(Boolean).join(" ")] as [string, React.ReactNode]] : []), ...(x.owner ? [["Kept by", x.owner] as [string, React.ReactNode]] : []), ...(x.beats?.length ? [["Goes before", x.beats.join(", ")] as [string, React.ReactNode]] : []), ["Tests", x.tests?.length ? many(x.tests.length, "test") : "None"]];
  return <Sheet open={!!r} close={close} title={x.id} note={x.says}><dl className="signin-gives">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="book-dd">{v}</dd></div>)}</dl>{x.from && <figure className="book-from"><figcaption>{x.from.file.split("/").at(-1)}, {x.from.at}</figcaption>{x.from.quote && <p>“{x.from.quote}”</p>}</figure>}</Sheet>;
}
