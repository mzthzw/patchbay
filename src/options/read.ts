// Settings that code holds to, where the engine or an output reads them from the filled-in agent (`full`). A setting that is
// told to the model, or that stands in a part the engine had already, needs no line here. Anything else is kept from people
// until it has one: a switch that does nothing is worse than none. test/options/list.test.ts looks for each in the source.
export const READ: string[] = [
  // src/runtime/settings.ts, yeses.ts and who.ts
  "approvals.two", "approvals.not-own", "approvals.stand-in", "approvals.expires", "approvals.nobody",
  // src/runtime/caps.ts
  "limits.amount", "limits.writes", "limits.sends", "limits.same-person", "limits.record-day", "limits.person-day", "limits.talk",
  // src/runtime/quiet.ts
  "starts.quiet",
];

/**
 * Settings there are no more, by where they stood in agent.yaml. Nothing ever held to them, so an older file that still names
 * one loses nothing: it is passed over in a company's file, and `check` tells of it in an agent's.
 */
export const GONE: Record<string, string> = { "approvals.away": "approvals.away", "approvals.by-amount": "approvals.byAmount", "limits.warn": "limits.warn", "calls.share": "calls.share" };
