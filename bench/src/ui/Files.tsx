import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { bytes, cx, many as count } from "../lib/words.ts";
import { Icon } from "./Icon.tsx";
import type { Named } from "./Pick.tsx";

export interface Taken { file: File; /** Its place in a dropped folder. */ path: string }
export interface Shown { id: string; name: string; size?: number; /** How far it is, from 0 to 1. */ done?: number; bad?: string; note?: ReactNode }
async function inside(item: FileSystemEntry, under = ""): Promise<Taken[]> {
  if (item.name.startsWith(".") || item.name === "node_modules") return [];
  if (item.isFile) return [{ file: await new Promise<File>((yes, no) => (item as FileSystemFileEntry).file(yes, no)), path: under + item.name }];
  const read = (item as FileSystemDirectoryEntry).createReader(), out: Taken[] = []; for (;;) { const some = await new Promise<FileSystemEntry[]>((yes, no) => read.readEntries(yes, no)); if (!some.length) return out; for (const x of some) out.push(...await inside(x, `${under}${item.name}/`)); }
}
const kindOf = (name: string) => name.includes(".") ? `.${name.split(".").at(-1)!.toLowerCase()}` : "";
/** Why a file is not taken, or nothing. */
export const refuses = (f: { name: string; size: number }, kinds?: string[], most?: number) => !f.size ? "empty" : kinds && !kinds.includes(kindOf(f.name)) ? `${kindOf(f.name) || "this kind"} cannot be read here` : most && f.size > most ? `larger than ${bytes(most)}` : "";

/** Files dropped or picked, with those not taken and why. A folder can be dropped too. */
export function FileDrop({ says = "Drop files here", note, kinds, most, many = true, take, files, remove, off, label, ...p }: Named & { says?: string; note?: ReactNode; /** ".pdf", ".csv" and so on. */ kinds?: string[]; /** Largest size of one file, in bytes. */ most?: number; many?: boolean; take: (files: Taken[]) => void; files?: Shown[]; remove?: (id: string) => void; off?: boolean }) {
  const input = useRef<HTMLInputElement>(null), own = useId(), [over, setOver] = useState(false), [left, setLeft] = useState<{ name: string; why: string }[]>([]), [reading, setReading] = useState(false), depth = useRef(0);
  const got = (all: Taken[]) => { const no = all.map((t) => ({ name: t.path, why: refuses(t.file, kinds, most) })).filter((x) => x.why), ok = all.filter((t) => !refuses(t.file, kinds, most)), some = many ? ok : ok.slice(0, 1); setLeft([...no, ...many ? [] : ok.slice(1).map((t) => ({ name: t.path, why: "one file only" }))]); if (some.length) take(some); };
  const drop = async (e: DragEvent) => { e.preventDefault(); depth.current = 0; setOver(false); if (off) return; const items = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter((x) => !!x); if (!items.length) return got([...e.dataTransfer.files].map((file) => ({ file, path: file.name }))); setReading(true); try { const all: Taken[] = []; for (const i of items) all.push(...await inside(i)); got(all); } catch { setLeft([{ name: "The folder", why: "could not be opened" }]); } setReading(false); };
  return <div className="files" {...(label ? { role: "group", "aria-label": label } : {})}>
    <div className={cx("files-in", over && "files-over", off && "files-off")} onDragEnter={(e) => { e.preventDefault(); depth.current++; if (!off) setOver(true); }} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = off ? "none" : "copy"; }} onDragLeave={() => { if (--depth.current <= 0) { depth.current = 0; setOver(false); } }} onDrop={(e) => void drop(e)}>
      <span className="files-tray"><Icon name="tray" size={20} /></span><p>{reading ? "Opening the folder" : over ? "Let go to add" : says}</p><button type="button" className="button button-2" {...(p.id ? { id: p.id } : {})} disabled={off} aria-describedby={cx(!!note && `${own}-n`, p["aria-describedby"]) || undefined} onClick={() => input.current?.click()}>{many ? "Choose files" : "Choose a file"}</button>{note && <small id={`${own}-n`}>{note}</small>}
      <input ref={input} type="file" hidden multiple={many} accept={kinds?.join(",")} onChange={(e) => { const all = [...e.target.files ?? []].map((file) => ({ file, path: file.name })); e.target.value = ""; if (all.length) got(all); }} />
    </div>
    {left.length > 0 && <div className="files-left" role="alert"><p>{count(left.length, "file")} not added</p><ul>{left.slice(0, 6).map((x, i) => <li key={i}><span>{x.name}</span> {x.why}</li>)}{left.length > 6 && <li>and {left.length - 6} more</li>}</ul><button type="button" className="quiet" aria-label="Hide" onClick={() => setLeft([])}><Icon name="close" size={14} /></button></div>}
    {files && files.length > 0 && <ul className="files-list">{files.map((f) => <li key={f.id} className={cx(f.bad && "files-bad")}><Icon name="file" /><span className="option-says"><span>{f.name}</span>{(f.bad || f.note) && <small>{f.bad ?? f.note}</small>}</span>{f.size !== undefined && <span className="option-end">{bytes(f.size)}</span>}{remove && <button type="button" className="quiet" aria-label={`Remove ${f.name}`} onClick={() => remove(f.id)}><Icon name="close" size={14} /></button>}{f.done !== undefined && f.done < 1 && <span className="files-done" role="progressbar" aria-label={f.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f.done * 100)}><span style={{ transform: `scaleX(${f.done})` }} /></span>}</li>)}</ul>}
  </div>;
}
