// The way through on one line: only the steps a person would name, and how far a case got. Nothing in it is pressed.
import "../css/path-short.css";
import { useMemo } from "react";
import { alters, GLYPH, wanted, type Path, type Play } from "../../../src/path/index.ts";
import { data, platform } from "../data/state.ts";
import { Mark } from "../ui/index.ts";
import { named } from "./data.ts";
import { shortOf } from "./short.ts";

/** `at` is the place of the beat it has got to; without it the whole case is there at once. */
export function PathShort({ path, play, at }: { path: Path; play?: Play | undefined; at?: number | undefined }) {
  data.use((s) => s.platforms); const stops = useMemo(() => shortOf(path, play, at), [path, play, at]); if (!stops.length) return null;
  return <div className="path-short" data-played={play ? "" : undefined}><ol aria-label={play ? `How the case went through ${path.title}` : `The way through ${path.title}`}>{stops.map((s) => {
    const g = GLYPH[s.station.kind], logo = s.station.platform ? platform(named(s.station.platform))?.logo : undefined, bad = s.state === "failed" || s.state === "refused";
    return <li key={s.station.id} data-went={s.went || undefined} data-here={s.here || undefined} data-on={s.on || undefined} data-person={wanted(s.station) || undefined} data-alters={alters(s.station) || undefined} data-bad={bad || undefined} aria-current={s.here ? "step" : undefined}>
      <i aria-hidden><b /></i><span className="path-short-mark" aria-hidden>{logo ? <Mark logo={logo} name="" size={18} beside /> : <svg viewBox="-15 -15 30 30" width="30" height="30">{g.line && <path d={g.line} className="line" />}{g.fill && <path d={g.fill} className="fill" />}</svg>}</span>
      <span className="path-short-words"><span>{s.name}</span>{s.says && <small>{s.says}</small>}{play && !s.went && <span className="sr">, not gone through</span>}</span></li>; })}</ol></div>;
}
