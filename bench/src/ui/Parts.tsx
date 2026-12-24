import { useEffect, useRef } from "react";
import { Icon } from "./Icon.tsx";

export function Search({ value, onChange, label, slash = true }: { value: string; onChange: (v: string) => void; label: string; slash?: boolean }) {
  const el = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!slash) return; const on = (e: KeyboardEvent) => { if (e.key === "/" && !e.metaKey && !e.ctrlKey && !(e.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) { e.preventDefault(); el.current?.focus(); el.current?.select(); } }; addEventListener("keydown", on); return () => removeEventListener("keydown", on); }, [slash]);
  return <div className="search"><Icon name="search" /><input ref={el} className="field" type="search" value={value} aria-label={label} placeholder={label} autoComplete="off" spellCheck={false} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && value) { e.preventDefault(); e.stopPropagation(); onChange(""); } }} />{value ? <button type="button" className="quiet" aria-label="Clear" onClick={() => { onChange(""); el.current?.focus(); }}><Icon name="close" size={14} /></button> : slash && <kbd>/</kbd>}</div>;
}
export const Failed = ({ says, again }: { says: string; again?: () => void }) => <div className="failed" role="alert"><p>{says}</p>{again && <button type="button" className="button" onClick={again}>Try again</button>}</div>;
