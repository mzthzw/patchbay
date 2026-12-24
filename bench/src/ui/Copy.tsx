import { useEffect, useRef, useState } from "react";
import { cx } from "../lib/words.ts";
import { Icon } from "./Icon.tsx";

async function toClipboard(text: string) { try { await navigator.clipboard.writeText(text); return true; } catch { const t = document.createElement("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand("copy"); } catch { /* said below */ } t.remove(); return ok; } }
/** Copies a text, and says that it did. `what` names it for people who do not see the row it stands in. */
export function Copy({ text, what, says, className }: { text: string | (() => string); what: string; says?: string; className?: string }) {
  const [did, setDid] = useState<"" | "yes" | "no">(""), due = useRef<ReturnType<typeof setTimeout> | undefined>(undefined); useEffect(() => () => clearTimeout(due.current), []);
  const go = async () => { const ok = await toClipboard(typeof text === "string" ? text : text()); setDid(ok ? "yes" : "no"); clearTimeout(due.current); due.current = setTimeout(() => setDid(""), 1600); };
  return <button type="button" className={cx(says ? "button button-2 copy" : "quiet copy", did === "yes" && "copy-did", className)} aria-label={`Copy ${what}`} onClick={() => void go()}><span className="copy-icon"><Icon name="copy" /><Icon name="check" /></span>{says && <span>{did === "yes" ? "Copied" : did === "no" ? "Not copied" : says}</span>}<span className="sr" role="status">{did === "yes" ? "Copied" : did === "no" ? "Could not copy. Select it and copy it by hand." : ""}</span></button>;
}
/** A value to paste somewhere else, on one line, with its button. */
export const CopyLine = ({ text, what }: { text: string; what: string }) => <div className="copy-line"><code tabIndex={0} onFocus={(e) => { const r = document.createRange(); r.selectNodeContents(e.currentTarget); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r); }}>{text}</code><Copy text={text} what={what} /></div>;
