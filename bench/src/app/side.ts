// The column at the right belongs to the frame, not to a page. It is the chat's: closed until somebody opens it, with one key
// from wherever they are, and the page moves over.
import type { ComponentType } from "react";
import { keep } from "../data/ui.ts";
import { store } from "../lib/store.ts";

/** `on`: it can be seen. `asked` goes up each time somebody opens it on purpose: put the cursor in its field then. It is taken off the page when the column closes, so what was typed and not sent has to be kept outside it. */
export interface ChatProps { on: boolean; asked: number }
/** Whoever builds the chat gives its file here. Until then there is no button for it and no key. */
export const chat: { load: (() => Promise<{ default: ComponentType<ChatProps> }>) | null } = { load: null };

const was = () => { try { return localStorage.getItem("patchbay.side") === "open"; } catch { return false; } };
export const side = store({ open: was(), asked: 0 });
export const setSide = (open: boolean) => { keep("side", open ? "open" : "shut"); side.set((s) => ({ open, asked: s.asked + (open ? 1 : 0) })); };
/** The key and the button. */
export const turnSide = () => { if (chat.load) setSide(!side.get().open); };
