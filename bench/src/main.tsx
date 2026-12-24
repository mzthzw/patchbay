import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { watch } from "./app/load.ts";
import { start } from "./app/start/start.ts";
import "./app/travel.ts";
import { begin } from "./data/state.ts";
import { spots } from "./lib/filled.ts";
import { where } from "./lib/route.ts";
import { begin as talk } from "./talk/index.ts";
import "./css/base.css";
import "./css/kit.css";
import "./css/shell.css";
import "./css/board.css";
import "./css/steps.css";
import "./css/app.css";

begin(); talk(); watch(); spots(where.on);
createRoot(document.getElementById("page")!).render(<App />); start();
// Installed or not, a closed Patchbay says so in its own words. Nothing of the application is kept, so an old one is never shown.
if (import.meta.env.PROD && "serviceWorker" in navigator) addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
