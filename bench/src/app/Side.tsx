import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { lazy, Suspense, useEffect, useInsertionEffect, useMemo, useRef } from "react";
import { useSmall } from "../data/ui.ts";
import { cx } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { Needs } from "./Needs.tsx";
import { chat, setSide, side } from "./side.ts";
import { home } from "./state.ts";

const SPRING = { type: "spring", stiffness: 480, damping: 44 } as const;
export function Side({ at }: { at: string }) {
  const small = useSmall(), own = home.use((s) => !!s.at?.agents.length) && at === "home" && !small, open = side.use((s) => s.open) && !!chat.load, tab = side.use((s) => s.tab), on = own || open;
  // Said to the styles before anything on the page is measured.
  useInsertionEffect(() => { const page = document.documentElement; if (on && !small) page.dataset.beside = own ? "home" : "chat"; else delete page.dataset.beside; }, [on, own, small]);
  useEffect(() => side.set({ home: own }), [own]);
  return <AnimatePresence initial={false}>{on && <m.aside key="side" className={cx("side", small && "side-small")} aria-label={own ? "Beside home" : "Chat"} initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={SPRING}><Inside own={own} tab={own ? tab : "chat"} /></m.aside>}</AnimatePresence>;
}
function Inside({ own, tab }: { own: boolean; tab: "needs" | "chat" }) {
  const box = useRef<HTMLDivElement>(null), needs = home.use((s) => s.at?.needs), asked = side.use((s) => s.asked), met = useRef(false), load = chat.load, Chat = useMemo(() => load && lazy(load), [load]); met.current ||= tab === "chat"; const n = needs?.length ?? 0;
  return <><div className="side-top">{!own ? <><h2>Chat</h2><button type="button" className="quiet" aria-label="Close the chat" onClick={() => setSide(false)}><Icon name="close" /></button></>
    : Chat ? <Tabs label="Beside home" value={tab} onChange={(id) => side.set((s) => ({ tab: id, ...(id === "chat" ? { asked: s.asked } : {}) }))} tabs={[{ id: "needs", says: "Needs you", ...(n ? { n } : {}) }, { id: "chat", says: "Chat" }]} /> : <h2>Needs you{n > 0 && <span>{n}</span>}</h2>}</div>
    {own && needs && <div ref={box} className="side-in side-needs" role={Chat ? "tabpanel" : undefined} aria-label={Chat ? "Needs you" : undefined} hidden={tab !== "needs"}><Needs needs={needs} scroller={box} /></div>}
    {Chat && met.current && <div className="side-in" role={own ? "tabpanel" : undefined} aria-label={own ? "Chat" : undefined} hidden={tab !== "chat"}><Suspense fallback={null}><Chat on={tab === "chat"} asked={asked} /></Suspense></div>}</>;
}
