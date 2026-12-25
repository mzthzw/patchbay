// Fields customers add for themselves. No vendor can describe them, but most platforms name them in one way.
import type { Operation } from "./types.ts";

/** What to say of a name the description does not have, where it looks like a field the customer added. Undefined: it does not. */
export function ownField(op: Pick<Operation, "own">, name: string): string | undefined {
  const rule = op.own?.find((o) => new RegExp(`^(?:${o.like})$`).test(name));
  return rule && `"${name}" ${rule.says}. It is not in the description, so nothing here can check it`;
}
