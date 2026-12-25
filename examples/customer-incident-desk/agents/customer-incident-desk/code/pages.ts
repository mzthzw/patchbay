import { deskOf, list, sinceOf } from "./lib.ts";
// From when on PagerDuty has to be read to see every call that is still open.
export default (g: any) => ({ since: list(g.steps.open?.issues).map((i) => sinceOf(deskOf(i)?.page)).filter(Boolean).sort()[0] ?? "" });
