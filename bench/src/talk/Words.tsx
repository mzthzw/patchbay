// An answer, drawn. While it comes, it is poured out evenly; what is finished of it is not made again.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { calm } from "../lib/shown.ts";
import { Copy, CopyLine } from "../ui/Copy.tsx";
import { Link } from "../ui/Link.tsx";
import { flow, pour, upTo } from "./flow.ts";
import { bits, blocks, pieces, type Bit } from "./markdown.ts";

const Bits = ({ of }: { of: Bit[] }) => of.map((b, i) => b.is === "bold" ? <b key={i}>{b.text}</b> : b.is === "code" ? <code key={i}>{b.text}</code> : b.is === "link" ? <Link key={i} to={b.to} className="text">{b.text}</Link> : b.text);
const Piece = memo(function Piece({ text, whole }: { text: string; whole: boolean }) {
  return blocks(text).map((b, i) => b.is === "p" ? <p key={i}><Bits of={b.bits} /></p>
    : b.is === "list" ? b.numbered ? <ol key={i} start={b.from}>{b.items.map((x, k) => <li key={k}><Bits of={x} /></li>)}</ol> : <ul key={i}>{b.items.map((x, k) => <li key={k}><Bits of={x} /></li>)}</ul>
    : b.is === "code" ? whole && !b.text.includes("\n") ? <CopyLine key={i} text={b.text} what="this line" /> : <div key={i} className="tk-code"><pre tabIndex={0} aria-label="Code">{b.text}</pre>{whole && <Copy text={b.text} what="this" />}</div>
    : <div key={i} className="tk-table" tabIndex={0} role="group" aria-label="A table"><table><thead><tr>{b.head.map((h, k) => <th key={k} scope="col"><Bits of={bits(h)} /></th>)}</tr></thead><tbody>{b.rows.map((r, k) => <tr key={k}>{r.map((c, n) => n ? <td key={n}><Bits of={bits(c)} /></td> : <th key={n} scope="row"><Bits of={bits(c)} /></th>)}</tr>)}</tbody></table></div>);
});
export const Words = memo(function Words({ text, whole = true }: { text: string; whole?: boolean }) { const all = useMemo(() => pieces(text), [text]); return <div className="tk-words">{all.map((p, i) => <Piece key={i} text={p} whole={whole || i < all.length - 1} />)}</div>; });

/** `fresh`: it is coming now, and is to be seen coming. One that was there before is there at once. */
export function Coming({ text, whole, fresh }: { text: string; whole: boolean; fresh: boolean }) {
  const f = useRef(flow(fresh && !calm() ? 0 : text.length)), [n, set] = useState(f.current.shown), to = useRef({ text, whole }); to.current = { text, whole };
  const going = useRef(0);
  useEffect(() => {
    if (going.current || f.current.shown >= text.length) return; if (calm()) { f.current.shown = text.length; set(text.length); return; }
    let was = performance.now(); const go = (now: number) => { const more = pour(f.current, to.current.text.length, to.current.whole, Math.min(.05, (now - was) / 1000)); was = now; set(Math.floor(f.current.shown)); going.current = more ? requestAnimationFrame(go) : 0; }; going.current = requestAnimationFrame(go);
  }, [text, whole]);
  useEffect(() => () => { cancelAnimationFrame(going.current); going.current = 0; }, []);
  return <Words text={upTo(text, n)} whole={whole && n >= text.length} />;
}
