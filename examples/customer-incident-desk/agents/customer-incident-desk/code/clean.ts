import guard from "./private.ts";
// The reason somebody gave, without patients.
export default function clean(g: any) { const p = guard(g), why = p.clean(g.input.why); return { why, taken: p.taken() }; }
