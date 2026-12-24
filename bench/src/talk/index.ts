// What the rest of the page uses of the chat. (data/state.ts has a useTalk of its own, for the lines of the terminal.)
import "./about.css";
import { side } from "../app/side.ts";
import { about, talk } from "./store.ts";
export { AskAbout } from "./AskAbout.tsx";
export { useFilled, type Mark } from "./filled.ts";
export { begin, pageOf, type Why } from "./store.ts";
export const useTalk = () => ({ about, /** The column is open. */ open: side.use((s) => s.open), /** The message being answered. */ working: talk.use((s) => s.live?.set) });
