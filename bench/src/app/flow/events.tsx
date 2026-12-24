// What can happen in a platform: picked from its own list where there is one, typed where there is none.
import { useEffect, useMemo } from "react";
import { Label, Pick, SavedText, type Option } from "../../ui/index.ts";
import { eventSays } from "../../../../src/path/words.ts";
import { lists, want, type EventRow } from "./happen.ts";

/** Undefined while it is fetched. */
export function useEvents(platform: string): EventRow[] | undefined { useEffect(() => want(platform), [platform]); return lists.use((s) => s.of[platform]); }
/** Draws again when the lists of these come. */
export function useHappens(platforms: string[]) { const all = platforms.join(" "); useEffect(() => { for (const p of all.split(" ")) want(p); }, [all]); return lists.use((s) => s.of); }
/** `platform`: by its name in the catalogue. `name`: as people call it. */
export function EventPick({ id, says = "What happens", platform, name, value, save }: { id?: string; says?: string; platform: string; name: string; value: string; save: (event: string) => void }) {
  const list = useEvents(platform), options = useMemo((): Option[] => [...(value && list?.length && !list.some((x) => x.id === value) ? [{ id: value, says: eventSays(value) }] : []), ...(list ?? []).map((x): Option => ({ id: x.id, says: x.says, words: x.id, ...(x.record ? { group: x.record.charAt(0).toUpperCase() + x.record.slice(1) } : {}) }))], [list, value]);
  if (platform && !list?.length && list) return <SavedText {...(id ? { id } : {})} says={says} value={value} save={(v) => save(v.trim())} placeholder="invoice.overdue" note={value ? `Read as: ${eventSays(value)}` : `The name ${name} gives it. There is no list of them here to pick from.`} />;
  return <Label says={says} {...(id ? { id } : {})}>{(p) => <Pick {...p} value={value || null} options={options} busy={!!platform && !list} placeholder={platform ? "Choose what happens" : "Choose a platform first"} empty={platform ? "Nothing by that name." : "Choose a platform first."} onChange={save} />}</Label>;
}
