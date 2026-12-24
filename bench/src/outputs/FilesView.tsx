import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { bytes, cx } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Pick } from "../ui/Pick.tsx";
import { Code } from "./Code.tsx";
import type { FileText } from "./shapes.ts";

interface Leaf { path: string; name: string; deep: number; file?: FileText; }
/** Folders first at each level, then files, each in the order of the alphabet. */
export function treeOf(files: FileText[]): Leaf[] {
  const out: Leaf[] = [], walk = (own: FileText[], under: string, deep: number) => { const dirs = new Map<string, FileText[]>(), flat: FileText[] = []; for (const f of own) { const rest = f.path.slice(under.length), i = rest.indexOf("/"); if (i < 0) flat.push(f); else { const d = rest.slice(0, i); dirs.set(d, [...dirs.get(d) ?? [], f]); } }
    for (const [d, inside] of [...dirs].sort((a, b) => a[0].localeCompare(b[0]))) { out.push({ path: `${under}${d}/`, name: d, deep }); walk(inside, `${under}${d}/`, deep + 1); } for (const f of flat.sort((a, b) => a.path.localeCompare(b.path, "en", { numeric: true }))) out.push({ path: f.path, name: f.path.slice(under.length), deep, file: f }); }; walk(files, "", 0); return out;
}
const size = (t: string) => bytes(new Blob([t]).size);
/** The files as they will stand on disk, and one of them open. */
export function FilesView({ files, at, open, small }: { files: FileText[]; at: string; open: (path: string) => void; small: boolean }) {
  const all = useMemo(() => treeOf(files), [files]), [shut, setShut] = useState<Record<string, boolean>>({}), box = useRef<HTMLUListElement>(null), file = files.find((f) => f.path === at) ?? files.find((f) => /^README/i.test(f.path)) ?? files[0], seen = all.filter((l) => !Object.keys(shut).some((d) => shut[d] && l.path !== d && l.path.startsWith(d)));
  if (!file) return <p className="out-none">No files were written.</p>;
  const keys = (e: KeyboardEvent) => { const btns = [...box.current!.querySelectorAll<HTMLElement>("button")], i = btns.indexOf(document.activeElement as HTMLElement), l = seen[i], dir = l && !l.file ? l.path : ""; if ((e.key === "ArrowLeft" && dir && !shut[dir]) || (e.key === "ArrowRight" && dir && shut[dir])) { e.preventDefault(); setShut((s) => ({ ...s, [dir]: e.key === "ArrowLeft" })); return; } const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? btns.length - 1 : -1; if (btns[to]) { e.preventDefault(); btns[to].focus(); } };
  return <div className="out-files">{small ? <Pick label="File" value={file.path} onChange={open} options={files.map((f) => ({ id: f.path, says: f.path, end: size(f.text) }))} /> : <nav className="out-tree" aria-label="Files"><ul ref={box} onKeyDown={keys}>{seen.map((l) => <li key={l.path}>{l.file ? <button type="button" className={cx(l.file === file && "out-here")} aria-current={l.file === file ? "true" : undefined} style={{ paddingLeft: 26 + l.deep * 16 }} onClick={() => open(l.path)}><span>{l.name}</span><small>{size(l.file.text)}</small></button> : <button type="button" aria-expanded={!shut[l.path]} style={{ paddingLeft: 6 + l.deep * 16 }} onClick={() => setShut((s) => ({ ...s, [l.path]: !s[l.path] }))}><Icon name={shut[l.path] ? "right" : "down"} size={14} /><span>{l.name}</span></button>}</li>)}</ul></nav>}<Code path={file.path} text={file.text} /></div>;
}
