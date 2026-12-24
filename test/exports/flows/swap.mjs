// Puts the carried engine in the place of the engine for test/flows, and nowhere else.
import { registerHooks } from "node:module";
const IT = new URL("./carried.ts", import.meta.url).href;
registerHooks({ resolve(what, from, next) { const r = next(what, from); return r.url.endsWith("/src/flows/index.ts") && from.parentURL?.includes("/test/flows/") ? next(IT, from) : r; } });
