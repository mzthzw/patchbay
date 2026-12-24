import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { lazy, Suspense, useInsertionEffect, useMemo } from "react";
import { useSmall } from "../data/ui.ts";
import { cx } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { chat, setSide, side } from "./side.ts";

/** The chat's column. */
export function Side() {
  const small = useSmall(), on = side.use((s) => s.open) && !!chat.load;
  // Said to the styles before anything on the page is measured.
  useInsertionEffect(() => { const page = document.documentElement; page.toggleAttribute("data-beside", on && !small); }, [on, small]);
  return <AnimatePresence initial={false}>{on && <m.aside key="side" className={cx("side", small && "side-small")} aria-label="Chat" initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", stiffness: 480, damping: 44 }}><Inside /></m.aside>}</AnimatePresence>;
}
function Inside() {
  const asked = side.use((s) => s.asked), on = side.use((s) => s.open), load = chat.load, Chat = useMemo(() => load && lazy(load), [load]);
  return <><div className="side-top"><h2>Chat</h2><button type="button" className="quiet" aria-label="Close the chat" onClick={() => setSide(false)}><Icon name="close" /></button></div><div className="side-in">{Chat && <Suspense fallback={null}><Chat on={on} asked={asked} /></Suspense>}</div></>;
}
