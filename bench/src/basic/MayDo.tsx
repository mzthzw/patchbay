// What it may do: by itself, after asking, never. A line that is changed goes over to the list where it now belongs.
import { useMemo, useRef, useState, type FormEvent } from "react";
import { forbid, mayDo, type Line, type Way } from "../../../src/basic/may.ts";
import { listed } from "../../../src/basic/words.ts";
import { text, type Bit } from "../../../src/basic/types.ts";
import { change } from "../data/state.ts";
import { useTravel } from "../lib/travel.ts";
import { paths } from "../path/data.ts";
import { Label } from "../ui/index.ts";
import type { Said } from "./known.ts";
import { useBooks } from "./known.ts";
import { Sentence } from "./Sentence.tsx";

const HEAD: Record<Way, { says: string; none: string }> = {
  own: { says: "By itself", none: "Nothing yet." },
  asks: { says: "Asks first", none: "Nothing. All it can do, it does by itself." },
  never: { says: "Never", none: "Nothing is written down that it must never do." },
};
const Plain = ({ bits }: { bits: Bit[] }) => <>{bits.map((b, i) => typeof b === "string" ? b : <span key={i} className="theirs">{"own" in b && typeof b.own === "string" ? b.own : text({ bits: [b] })}</span>)}</>;

function Row({ l }: { l: Line }) {
  const held = l.held === "told" ? "It is told this in words. Nothing holds it back by force." : l.held === "off" ? "This is switched off. It cannot be talked into it." : "";
  return <li className="may-row" data-key={l.id}><Sentence s={l} />{(l.shows.length > 0 || held) && <div className="may-shows">{held && <p>{held}</p>}{l.shows.map((bits, i) => <p key={i}><Plain bits={bits} /></p>)}</div>}</li>;
}

export function MayDo({ said }: { said: Said }) {
  const books = useBooks(said.b.name), m = useMemo(() => mayDo(said.b, said.k, books, said.all), [said, books]), box = useRef<HTMLDivElement>(null), wait = paths.use((s) => !!s.bad && !!said.b.rules.books?.length);
  useTravel(box, (["own", "asks", "never"] as const).map((w) => m[w].map((l) => l.id + text(l)).join()).join("|"));
  return <><h1>What it may do</h1>
    <div className="basic-top"><p className="basic-lead">{m.only.length ? `In ${listed(m.only)} it can do what stands here and nothing else.` : "What it can do stands here. It may also find out some things for itself; those are under How far it may go."} Press what is underlined to change it.</p>{wait && <p className="note" role="status">The company’s own rules could not be read, so they are missing below.</p>}</div>
    <div ref={box}>{(["own", "asks", "never"] as const).map((w) => <section key={w} className="basic-group may" data-key={w} aria-labelledby={`may-${w}`}><h2 id={`may-${w}`}>{HEAD[w].says}</h2><div>
      {w === "asks" && m.who && m.asks.length > 0 && <div className="may-who"><Sentence s={m.who} /><p className="note">Until then nothing happens. If the answer is no, it is left undone.</p></div>}
      {m[w].length ? <ul className="may-list">{m[w].map((l) => <Row key={l.id} l={l} />)}</ul> : <p className="note may-none">{HEAD[w].none}</p>}
      {w === "never" && <Never said={said} />}
    </div></section>)}
      {m.bounds.length > 0 && <section className="basic-group" data-key="bounds" aria-labelledby="may-far"><h2 id="may-far">How far it may go</h2><div>{m.bounds.map((s) => <Sentence key={s.id} s={s} />)}</div></section>}
    </div>
  </>;
}

/** One more thing it must never do. */
function Never({ said }: { said: Said }) {
  const [v, set] = useState(""), [bad, setBad] = useState("");
  const add = (e: FormEvent) => { e.preventDefault(); const p = forbid(said.b, v); if (!p) { setBad(v.trim() ? "That stands here already." : "Write what it must never do."); document.getElementById("may-more")?.focus(); return; } change(p, "Written down"); set(""); setBad(""); };
  return <form className="may-add" onSubmit={add} noValidate><Label id="may-more" says="Something else it must never do" {...(bad ? { bad } : {})}>{(p) => <input {...p} className="field" value={v} autoComplete="off" placeholder="Write to a customer after 6 in the evening" onChange={(e) => { set(e.target.value); setBad(""); }} />}</Label><button type="submit" className="button">Add</button></form>;
}
