// The column at the right belongs to the frame, not to a page. On Home it holds what needs a person, with the chat beside
// that as a tab. Anywhere else it is the chat, opened with one key from wherever somebody is, and the page moves over.
import type { ComponentType } from "react";
import { keep } from "../data/ui.ts";
import { store } from "../lib/store.ts";

/** `on`: it can be seen. `asked` goes up each time somebody opens it on purpose: put the cursor in its field then. It is taken off the page when the column closes, so what was typed and not sent has to be kept outside it. */
export interface ChatProps { on: boolean; asked: number }
/** Whoever builds the chat gives its file here. Until then there is no button for it, no key and no tab. */
export const chat: { load: (() => Promise<{ default: ComponentType<ChatProps> }>) | null } = { load: null };

const was = () => { try { return localStorage.getItem("patchbay.side") === "open"; } catch { return false; } };
export const side = store({ open: was(), tab: "needs" as "needs" | "chat", asked: 0, /** Home is on show and has its own use for the column. */ home: false });
export const setSide = (open: boolean) => { keep("side", open ? "open" : "shut"); side.set((s) => ({ open, ...(open ? { tab: "chat" as const, asked: s.asked + 1 } : { tab: "needs" as const }) })); };
/** The key and the button. On Home it goes between the two tabs. */
export const turnSide = () => { if (!chat.load) return; const { open, tab, home } = side.get(); setSide(home ? tab !== "chat" : !open); };
