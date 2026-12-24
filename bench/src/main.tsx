import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { watch } from "./app/load.ts";
import "./app/travel.ts";
import { begin } from "./data/state.ts";
import "./css/base.css";
import "./css/kit.css";
import "./css/shell.css";
import "./css/board.css";
import "./css/steps.css";
import "./css/app.css";

begin(); watch();
createRoot(document.getElementById("page")!).render(<App />);
