import { useMemo, useState } from "react";
import { data, nameOf as platform } from "../data/state.ts";
import { cx, many } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { changed, lines, near, type Changed } from "./diff.ts";
import type { Carry, FileText } from "./shapes.ts";
import { howName, nameOf, pairs } from "./ways.ts";

const HOW: Record<Changed["how"], string> = { new: "New", gone: "Gone", changed: "Changed" };
function Bits({ c }: { c: Changed }) {
  const [all, setAll] = useState(false), bits = useMemo(() => near(lines(c.before, c.now)), [c]), shown = all ? bits : bits.slice(0, 160); return <div className="df" tabIndex={0} role="region" aria-label={`What differs in ${c.path}`}><div>{shown.map((b, i) => typeof b === "number" ? <p key={i} className="df-skip">{many(b, "line")} the same</p> : <div key={i} className={cx("df-line", b.how !== "same" && `df-${b.how}`)}><span className="code-n">{b.a ?? ""}</span><span className="code-n">{b.b ?? ""}</span><i>{b.how === "new" ? "+" : b.how === "gone" ? "−" : ""}<span className="sr">{b.how === "new" ? "added" : b.how === "gone" ? "taken out" : ""}</span></i><code>{b.text}</code></div>)}</div>{shown.length < bits.length && <button type="button" className="text df-more" onClick={() => setAll(true)}>Show the other {many(bits.length - shown.length, "line")}</button>}</div>;
}
/** What is different from the time before, in how parts go and in the files. */
export function Changes({ before, now, carries, was }: { before: FileText[]; now: FileText[]; carries: Carry[]; was: Carry[] }) {
  const b = data.use((s) => s.agent?.blueprint), files = useMemo(() => changed(before, now), [before, now]), ways = useMemo(() => pairs(was, carries).filter((p) => !p.same), [was, carries]), [open, setOpen] = useState<Record<string, boolean>>({}), first = files[0]?.path;
  if (!files.length && !ways.length) return <p className="out-none">Nothing is different from the time before.</p>;
  return <div className="out-changes">{ways.length > 0 && <section><h3>Parts that go another way now</h3><ul className="out-ways">{ways.map((p) => <li key={p.at}><b>{/^(tools|flows)\.[^.]+\./.test(p.at) || p.at.startsWith("rules.books.") ? `${nameOf(p.at.split(".").slice(0, p.at.startsWith("rules.") ? 3 : 2).join("."), b, platform)}: ` : ""}{nameOf(p.at, b, platform)}</b><span>{p.a ? howName(p.a.how) : "Not in it"}</span><Icon name="right" size={14} /><span>{p.b ? howName(p.b.how) : "Taken out"}</span></li>)}</ul></section>}
    {files.length > 0 && <section><h3>{many(files.length, "file")} different</h3><ul className="out-differ">{files.map((f) => { const is = open[f.path] ?? f.path === first; return <li key={f.path}><button type="button" aria-expanded={is} onClick={() => setOpen((o) => ({ ...o, [f.path]: !is }))}><Icon name="right" size={14} /><span className="out-differ-path">{f.path}</span><span>{HOW[f.how]}</span><span className="time">{f.plus > 0 && `+${f.plus}`} {f.minus > 0 && `−${f.minus}`}</span></button>{is && <Bits c={f} />}</li>; })}</ul></section>}</div>;
}
