import { found } from "./order.ts";
/** The one order with exactly this number: the shop's search also gives near ones. */
export default function which({ steps }: any) { const o = found(steps); return { id: o?.id ?? "", there: !!o }; }
