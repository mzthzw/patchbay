import { batchOf } from "./facts.ts";
export default function hand({ input, person }: any) {
  const b = batchOf(input.batch), head = `${input.urgent ? "Urgent: a" : "A"} person is needed${b ? `, recall ${b}` : ""}`;
  return { importance: input.urgent ? "urgent" : "high", subject: head, post: `${head}\n${input.what}${person?.name ? `\nAsked for by ${person.name}.` : ""}` };
}
