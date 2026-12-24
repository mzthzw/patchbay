// Whose sign-in a call is made with. A person's own is theirs alone: it is asked for by who they are, and never lent to
// another, to a group, or to work that runs with nobody there.
import type { PlatformUse } from "../blueprint/types.ts";
import type { Auth } from "../catalogue/types.ts";
import type { Person } from "./ports.ts";
import type { Credential } from "./signed.ts";
import type { Base } from "./wire.ts";

/** alone: the account for work that starts by itself. service: the one account a platform is used with whoever asks. */
export type Whose = { person: string } | "alone" | "service";
export interface Login {
  auth?: Auth; credential: Credential; base?: Base;
  /** Who that is, for the record: an email, or the account's name. */
  as: string;
}
export interface Logins {
  /** Ready to use, renewed if it was about to run out. Absent: nobody has signed in. */
  get(use: PlatformUse, whose: Whose): Promise<Login | undefined>;
  /** The platform no longer takes this one. A new one, or absent when they must sign in again. */
  renew?(use: PlatformUse, whose: Whose, old: Login): Promise<Login | undefined>;
  /** Where a person signs in. */
  link?(use: PlatformUse, person: Person): Promise<string | undefined>;
  /** Everything that must never be written down. */
  secrets(): Iterable<string>;
}

export const nameOf = (use: Pick<PlatformUse, "id" | "alias">) => use.alias ?? use.id;

/** Whose login a platform is used with for this work. `says` when there can be none. */
export function whoseFor(use: PlatformUse, person: Person | undefined): Whose | { says: string } {
  if (use.as === "service") return "service";
  if (person) return { person: person.id };
  return use.alone ? "alone" : { says: `${nameOf(use)} is used with each person's own sign-in, and this work began with nobody there. Give it an account of its own under platforms.${nameOf(use)}.alone.` };
}
