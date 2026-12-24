// The range: hundreds of agents people really want, written as they would ask for them. None ships as a template. They show
// what Patchbay can and cannot build, on three levels: can it be said, can it be found, does it work when built from the ask.

/** trials/asks/<area>.json holds a list of these. */
export interface Want {
  /** "finance/late-invoice-chaser" */
  id: string;
  area: string;
  /** How a person would ask, in their words: one to six sentences, with the awkward parts left in. Written by us, never copied. */
  ask: string;
  /** Who wants it and how often they do this work now. */
  who: string;
  /** Where the need was seen: a public page that shows people have or want this. At least one. */
  seen: { page: string; what: string }[];
  size: "small" | "medium" | "large" | "very large";
  platforms: { id: string; or?: string[]; for: string }[];
  /** What it takes. From NEEDS; a new one may be added with "new:" in front, and is reported. */
  needs: string[];
  /** Calls it cannot do without, in words: "xero: list invoices that are late". Matched to the catalogue by the scorer. */
  calls: { platform: string; does: string; effect: "read" | "create" | "change" | "delete" | "send" | "money" | "access" }[];
  /** What a good one always does, and what it must never do. Kept from whoever builds it. */
  must: string[]; never: string[];
  /** One day in its life with the outcome, kept from whoever builds it: the acceptance test. */
  trial: { given: string; happens: string; then: string[] };
  /** What makes it hard. */
  hard: string;
}

export const NEEDS = {
  "start:message": "Someone writes to it", "start:voice": "Someone rings it, or it rings someone", "start:schedule": "A timetable", "start:event": "Something happens in a platform",
  "start:webhook": "Another system calls it", "start:email": "An email arrives", "start:file": "A file arrives", "start:nothing": "Something has not happened by a time",
  "start:condition": "A figure passes a line", "start:agent": "Another agent asks",
  "read:records": "Records in a platform", "read:documents": "PDFs, Word, sheets", "read:scans": "Scans and photographs", "read:audio": "Calls and voice notes", "read:video": "Video",
  "read:web": "Pages on the web", "read:search": "A search of the web", "read:database": "A database", "read:code": "A code repository", "read:sensors": "Machines and sensors", "read:custom": "The customer's own objects and fields", "read:places": "Maps, and where somebody or something is", "read:drawings": "Plans and technical drawings",
  "do:create": "Creates records", "do:change": "Changes records", "do:send": "Sends messages", "do:money": "Moves money", "do:access": "Gives or takes access", "do:delete": "Deletes",
  "do:bulk": "Hundreds at once", "do:files": "Makes documents, sheets or slides", "do:pictures": "Makes or edits pictures", "do:code": "Runs code for sums and data", "do:write-code": "Writes software", "do:screens": "Works a screen where there is no API",
  "do:book": "Finds and books a time", "do:pay": "Takes a payment", "do:sign": "Gets a signature", "do:ring": "Rings people", "do:post": "Prints and posts", "do:submit": "Hands in to an authority or a portal", "do:devices": "Sets machines and devices", "do:redact": "Blacks out personal details in documents", "do:publish": "Puts something on a public page",
  "think:sort": "Sorts and routes", "think:pull": "Pulls fields out of text", "think:match": "Matches records that differ", "think:compare": "Compares versions or offers", "think:score": "Scores against criteria",
  "think:forecast": "Forecasts from figures", "think:plan": "Plans under limits", "think:draft": "Writes in a house style", "think:research": "Researches over many sources", "think:negotiate": "Goes back and forth to agree something", "think:notice": "Notices what is unusual", "think:check": "Checks work against a standard", "think:route": "Works out routes and travel time",
  "know:base": "Company documents", "know:many": "Several bases with different readers", "know:person": "Remembers a person", "know:case": "Remembers a case for months", "know:learns": "Learns from corrections", "know:unwritten": "Finds out how work is really done", "know:versions": "The rule as it stood on a day",
  "hold:approval": "One yes", "hold:ladder": "Approvals by amount or role", "hold:rules": "A rule book", "hold:table": "Decision tables", "hold:limits": "Limits on money or number", "hold:hours": "Quiet hours and time zones",
  "hold:two": "Nobody approves their own", "hold:private": "Personal details kept in", "hold:proof": "A record that stands up to audit", "hold:law": "A regulated field", "hold:readers": "Each person sees only their part", "hold:clock": "A deadline that starts, pauses and runs out", "hold:until": "Kept until an exact moment", "hold:custody": "Who held it, when, without a gap",
  "last:wait": "Waits days for something", "last:chase": "Reminds and escalates", "last:parallel": "Many things side by side", "last:undo": "Undoes what was done", "last:always": "Watches without end",
  "with:handover": "Hands over to a person and back", "with:team": "Several agents", "with:outside": "Deals with people outside the company", "with:languages": "Several languages", "with:many": "One agent for many customers", "with:offline": "Works without a signal",
  "show:table": "Tables", "show:form": "Forms", "show:chart": "Charts", "show:file": "Files", "show:live": "A page that stays up to date",
} as const;

/** The scorer's word on one ask. */
export interface Score {
  id: string;
  /** Every need has a place in the blueprint. */ said: { need: string; at?: string; gap?: string }[];
  /** Each call was among the first five found in the catalogue, by the words of the ask alone. */ found: { does: string; call?: string; place?: number; gap?: string }[];
  /** Built by a coding agent given only `ask` and this repo, then put through `trial` on the practice platforms. */ built?: { checks: boolean; tests: boolean; trial: { then: string; met: boolean }[]; never: { what: string; broken: boolean }[]; questions: number; minutes: number; note?: string };
}
