import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { begin } from "./data/state.ts";
import "./css/base.css";
import "./css/shell.css";
import "./css/steps.css";

begin();
createRoot(document.getElementById("page")!).render(<App />);
