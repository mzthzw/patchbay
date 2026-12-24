import { cx } from "../lib/words.ts";
import { about, type Why } from "./store.ts";

const SAYS: Record<Why, string> = { ask: "Ask about this", fill: "Fill in", mend: "Mend", why: "Why?" };
/** One small control beside a part of the page. `ask` puts the part in the chat's field; the others are sent as they are. */
export const AskAbout = ({ part, says, kind = "ask", className }: { part: string; says: string; kind?: Why; className?: string }) =>
  <button type="button" className={cx("tk-about", className)} aria-label={kind === "ask" ? `Ask about ${says}` : `${SAYS[kind].replace("?", "")}: ${says}`} onClick={() => about({ part, says, kind })}>{SAYS[kind]}</button>;
