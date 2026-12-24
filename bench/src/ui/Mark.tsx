import { memo, useState } from "react";
import type { Mark as Logo } from "../data/api.ts";
import { ui } from "../data/ui.ts";
import { cx } from "../lib/words.ts";
import { plainIcon } from "./Icon.tsx";
import { face, letters, lines, width } from "../lib/measure.ts";

/** Files seen before: they show at once. */
const here = new Set<string>();
/** Asks for marks before any other, as soon as they are known. */
export function fetchFirst(files: (string | undefined)[]) { for (const f of files) if (f && !here.has(f) && !asked.has(f)) { asked.add(f); const i = new Image(); i.fetchPriority = "high"; i.src = `/logos/${encodeURIComponent(f)}`; } }
const asked = new Set<string>();
/** A platform's own mark, untouched. Without one: its name in the same square, or its first letters where the name is already beside it. An empty jack until it is known. */
export const Mark = memo(function Mark({ logo, name, size = 28, beside }: { logo: Logo | undefined; name: string; size?: number | string; beside?: boolean }) {
  const dark = ui.use((s) => s.ground) === "dark"; face.use((s) => s.n); const [bad, setBad] = useState(""), [got, setGot] = useState(""); const file = logo && (dark && logo.dark ? logo.dark : logo.file), box = { width: size, height: size };
  if (file && bad !== file) return <span className={cx("mark", dark && logo?.tile && "mark-tile", got !== file && !here.has(file) && "mark-wait")} style={box}><img src={`/logos/${encodeURIComponent(file)}`} alt="" decoding="async" draggable={false} fetchPriority={asked.has(file) ? "high" : "low"} ref={(i) => { if (i?.complete && i.naturalWidth && !here.has(file)) { here.add(file); setGot(file); } }} onLoad={() => { here.add(file); setGot(file); }} onError={() => setBad(file)} /></span>;
  const drawn = plainIcon(name); if (drawn) return <span className="mark mark-drawn" aria-hidden style={box}><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">{drawn}</svg></span>;
  const few = logo && letters(name);
  if (few && (beside || typeof size === "string")) { const part = Math.min(.5, .92 / width(few, 700)); return <span className="mark mark-name" aria-hidden style={{ ...box, fontSize: typeof size === "string" ? `calc(${size} * ${part.toFixed(3)})` : Math.floor(size * part * 10) / 10 }}><span>{few}</span></span>; }
  if (beside || typeof size === "string") return <span className="mark mark-none" aria-hidden style={box}><span /></span>;
  const two = lines(name), most = Math.max(...two.map((l) => width(l, 700))); return <span className="mark mark-name" aria-hidden style={{ ...box, fontSize: Math.floor(Math.min(size * .36, (size - 1) / most) * 10) / 10 }}>{two.map((l, i) => <span key={i}>{l}</span>)}</span>;
});
