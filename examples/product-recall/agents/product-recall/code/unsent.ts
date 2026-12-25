// The orders still to be sent that are worth opening. The list itself does not say what is in them.
import { list } from "./facts.ts";
export default function unsent({ steps }: any) { return list(steps.f?.nodes).filter((f: any) => ["OPEN", "SCHEDULED", "ON_HOLD", "IN_PROGRESS"].includes(f.status)).map((f: any) => ({ id: f.id })); }
