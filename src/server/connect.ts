// Connecting an agent's platforms, or not. A login is never needed to build: without one, an agent is held to the vendor's
// description, the vendor's known rules and the practice platform, and the page says which calls have only that behind them.
// Secrets stay on this machine, in its own keychain. They are never in a file here, an event, a log, or the coding agent's view.
import type { Effect } from "../catalogue/types.ts";
import type { Need, Way } from "../catalogue/facts.ts";

/** GET /api/connections?agent=name */
export interface Connection {
  platform: string;
  state: "practice" | "waiting" | "connected" | "broken";
  /** Absent on practice. */
  to?: "sandbox" | "live";
  way?: Way["name"];
  /** As the platform names it: "Northwind Demo Company". */
  account?: string;
  checked?: string;
  /** Scopes given, and those the agent's calls need that were not. */
  given?: string[]; missing?: string[];
  /** Broken: why, in plain words, and what puts it right. */
  says?: string; fix?: string;
  /** Names of secrets saved and when. Never their values. */
  saved?: { name: string; at: string }[];
  needs: (Need & { done: "yes" | "no" | "ask"; /** How it was proved, when the server could. */ by?: string })[];
  ways: Way[];
  sandbox?: { name: string; get: string; free: boolean | "not stated" };
  /** To type at the vendor when making the app. */
  type?: { redirect?: string; scopes: string[] };
}

/** POST /api/connections/:platform/start { way, to, fields } : saves the fields, then answers with where to send the person, or tries it at once. */
export type Started = { open: string } | { code: string; at: string } | { connection: Connection };
/** GET /connect/back : the vendor sends the person here. State and PKCE are checked, the page hears of it as an event. */
/** POST /api/connections/:platform/check. POST /api/connections/:platform/confirm { need, done }. DELETE /api/connections/:platform : forgets the secrets, and revokes the token where the vendor allows it. */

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
/** What a test made in a real account, so it can be taken out again. GET /api/agents/:name/made, POST …/made/clear { ids } */
export interface Made { id: string; platform: string; to: "sandbox" | "live"; record: string; name: string; at: string; undo?: string; undone?: string }

/** Where a real answer differed from the description. Kept in ~/.patchbay/learned/<platform>.json with values removed, and used by the practice platform from then on. */
export interface Learned { platform: string; call: string; at: string; differs: "field missing" | "field added" | "type" | "refused" | "status"; where: string; described: string; found: string }

export type ConnectEvent =
  | { type: "connection"; platform: string; connection: Connection }
  | { type: "proof"; row: ProofRow }
  | { type: "learned"; learned: Learned };
