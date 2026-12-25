// Connecting an agent's platforms, or not. A login is never needed to build: without one, an agent is held to the vendor's
// description, the vendor's known rules and the practice platform, and the page says which calls have only that behind them.
// Secrets stay on this machine, in its own keychain. They are never in a file here, an event, a log, or the coding agent's view.
import type { Effect } from "../catalogue/types.ts";
import type { Need, Way } from "../catalogue/facts.ts";

/** GET /api/connections : every platform signed in to. ?agent=name : every platform that agent uses, signed in to or not. */
export interface Connection {
  platform: string;
  /** Whose rights it gives. One platform may have both: a person's own, and an account for work nobody is there for. The two are never mixed. */
  whose: "person" | "service";
  /** Agents that use it. */
  agents: string[];
  state: "practice" | "waiting" | "connected" | "broken";
  /** Absent on practice. */
  to?: "sandbox" | "live";
  way?: Way["name"];
  /** As the platform names it: "Northwind Demo Company". */
  account?: string;
  /** Who is signed in, as the platform says. */
  as?: string;
  /** When it runs out, and whether it is renewed by itself. */
  until?: string; renews?: boolean;
  checked?: string;
  /** Scopes given, and those the agent's calls need that were not. */
  given?: string[]; missing?: string[];
  /** Broken: why, in plain words, and what puts it right. */
  says?: string; fix?: string;
  /** Names of secrets saved and when. Never their values. */
  saved?: { name: string; at: string }[];
  needs: (Need & { done: "yes" | "no" | "ask"; /** How it was proved, when the server could. */ by?: string })[];
  ways: SignIn[];
  sandbox?: { name: string; get: string; free: boolean | "not stated" };
  /** The platform's token does not follow the rights of a person, so only what is set here holds the agent. With the vendor's page. */
  apart?: { says: string; from?: string };
}

/** One way in, best first. */
export interface SignIn {
  id: string;
  /**
   * mcp      the vendor's own MCP server, where an application can register itself: one press
   * public   a sign-in in the browser that needs no secret
   * device   a code typed at the vendor's page
   * app      an application of the customer's own, with an id and secret
   * account  an account or application of its own, with nobody signed in
   * key      a key, a name and password, or a signed request
   */
  kind: "mcp" | "public" | "device" | "app" | "account" | "key";
  /** The matching entry in the platform's `auth`. */
  auth: Way["auth"] | "mcp";
  name: string; as: "person" | "service";
  says: string;
  /** What to do at the vendor first, in order. `copy`: the exact text to paste there. */
  steps: { says: string; at?: string; copy?: { label: string; value: string }[] }[];
  fields: (Way["fields"][number] & { /** It can be left empty. */ optional?: true; /** Kept from before, so it need not be typed again. */ kept?: true })[];
  lasts?: string; from: string;
  /** Not possible here, and why: "Xero only sends people back to an https address". */
  cannot?: string;
}

/** POST /api/connections/:platform/start { way, to, whose, fields } : `way` is a SignIn's id. saves the fields, then answers with where to send the person, or tries it at once. */
export type Started = { open: string } | { code: string; at: string } | { connection: Connection };
/** GET /connect/back : the vendor sends the person here. State and PKCE are checked, the page hears of it as an event. */
/** POST /api/connections/:platform/check. POST /api/connections/:platform/confirm { need, done }. DELETE /api/connections/:platform?whose= : forgets the secrets, and revokes the token where the vendor allows it. */

/**
 * How far a call has been proved. Each level is stated only when it happened, with when and against what.
 *   described  the request fits the vendor's description
 *   rules      it also keeps the vendor's known rules (catalogue/facts)
 *   practised  a test ran it on the practice platform
 *   answers    the real address answered an unsigned request as the description says (401, not 404)
 *   read       a real account answered it
 *   written    a sandbox, or a live account with a person's yes, took it
 */
export type Proof = "described" | "rules" | "practised" | "answers" | "read" | "written";

/** GET /api/agents/:name/proof */
export interface ProofRow {
  call: string; platform: string; effect: Effect;
  proved: { level: Proof; at: string; against?: string }[];
  /** What is still a guess, in plain words: "Which tax codes this company uses". */
  open: string[];
  /** The least that would settle it: "Sign in to a sandbox and run the tests". */
  next?: string;
}

/** POST /api/agents/:name/test { on: "practice" | "sandbox" | "live", writes: boolean }. `writes` on live asks for every one. */
/** What was done in a real account: made, sent, changed, paid. `undo` where it can be taken back from here, else `cannot` says why not. GET /api/agents/:name/made, POST …/made/clear { ids } */
export interface Made { id: string; platform: string; to: "sandbox" | "live"; record: string; name: string; at: string; /** Missing on what was kept before changes were. */ effect?: Effect; undo?: string; cannot?: string; undone?: string }

/** Where a real answer differed from the description. Kept in ~/.patchbay/learned/<platform>.json with values removed, and used by the practice platform from then on. */
export interface Learned { platform: string; call: string; at: string; differs: "field missing" | "field added" | "type" | "refused" | "status"; where: string; described: string; found: string }

export type ConnectEvent =
  | { type: "connection"; platform: string; connection: Connection }
  | { type: "proof"; row: ProofRow }
  | { type: "learned"; learned: Learned };
