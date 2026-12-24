import { memo, useState } from "react";
import type { Mark as Logo } from "../data/api.ts";
import { ui } from "../data/ui.ts";
import { cx } from "../lib/words.ts";
import { face, lines, width } from "../lib/measure.ts";

/** A platform's own mark, untouched. Without one: its name in the same square, or an empty jack where the name is already beside it. */
export const Mark = memo(function Mark({ logo, name, size = 28, beside }: { logo: Logo | undefined; name: string; size?: number | string; beside?: boolean }) {
  const dark = ui.use((s) => s.ground) === "dark"; face.use((s) => s.n); const [bad, setBad] = useState(""); const file = logo && (dark && logo.dark ? logo.dark : logo.file), box = { width: size, height: size };
  if (file && bad !== file) return <span className={cx("mark", dark && logo?.tile && "mark-tile")} style={box}><img src={`/logos/${encodeURIComponent(file)}`} alt="" decoding="async" draggable={false} onError={() => setBad(file)} /></span>;
  if (beside || typeof size === "string") return <span className="mark mark-none" aria-hidden style={box}><span /></span>;
  const two = lines(name), most = Math.max(...two.map((l) => width(l, 700))); return <span className="mark mark-name" aria-hidden style={{ ...box, fontSize: Math.floor(Math.min(size * .36, (size - 1) / most) * 10) / 10 }}>{two.map((l, i) => <span key={i}>{l}</span>)}</span>;
});
