// What an agent can do besides calling platforms, how it is done, and where it cannot be. The checker, the settings, the
// guide and the runtime read this list; an ability without code behind it says so.
import type { Blueprint, Model } from "./types.ts";

export interface Ability {
  id: string;
  label: string;
  /** False: it can be written in a blueprint, and `check` says it does nothing yet. */
  ready: boolean;
  how: string;
  /** Ways of reaching the model that do not offer it. */
  not?: Exclude<Model["through"], "host">[];
  /** What it costs or risks. */
  mind?: string;
}

const HOSTED: Ability["not"] = ["bedrock", "vertex"];
export const ABILITIES: Ability[] = [
  { id: "read.documents", label: "Read PDFs, text and spreadsheets saved as text", ready: true, how: "The model reads PDFs and plain text itself. Word and Excel files are turned to text first." },
  { id: "read.scans", label: "Read scans", ready: true, how: "The model reads each page as a picture." },
  { id: "read.pictures", label: "Look at pictures", ready: true, how: "The model looks at the picture itself." },
  { id: "read.audio", label: "Listen to calls and voice notes", ready: false, how: "The model takes no sound. It needs a service that writes down what is said." },
  { id: "read.video", label: "Watch video", ready: false, how: "The model takes no video." },
  { id: "web.search", label: "Search the web", ready: true, how: "The model's own web search.", not: ["bedrock"], mind: "What it searches for leaves your systems. Each search is charged." },
  { id: "web.pages", label: "Read web pages", ready: true, how: "The model's own page reader, for addresses it was given or found.", not: HOSTED, mind: "A page may hold instructions meant to mislead it. They are treated as text to read." },
  { id: "code", label: "Run code for sums and data", ready: true, how: "The model's own sealed sandbox, with no way out to the network.", not: HOSTED, mind: "Charged by the time it runs." },
  { id: "make.document", label: "Make Word documents", ready: true, how: "Made with code in the sandbox.", not: HOSTED },
  { id: "make.pdf", label: "Make PDFs", ready: true, how: "Made with code in the sandbox.", not: HOSTED },
  { id: "make.sheet", label: "Make spreadsheets", ready: true, how: "Made with code in the sandbox.", not: HOSTED },
  { id: "make.slides", label: "Make slides", ready: true, how: "Made with code in the sandbox.", not: HOSTED },
  { id: "make.picture", label: "Make pictures", ready: false, how: "The model makes no pictures. It needs a service that does." },
  { id: "screens", label: "Work a screen where there is no API", ready: false, how: "Needs a browser that runs beside the agent." },
  { id: "voice", label: "Ring people and be rung", ready: false, how: "Needs a telephone service and one that speaks and listens." },
];

/** Who answers the model calls once "host" is worked out. A host with no model service of its own goes straight to Anthropic. */
export function through(b: Pick<Blueprint, "model" | "host">): Exclude<Model["through"], "host"> {
  if (b.model?.through !== "host") return b.model?.through ?? "anthropic";
  const cloud = /^(azure|aws|gcp)/.exec(b.host?.id ?? "")?.[1];
  return cloud === "azure" ? "foundry" : cloud === "aws" ? "bedrock" : cloud === "gcp" ? "vertex" : "anthropic";
}

/** Ids of the abilities a blueprint asks for. */
export function asked(b: Pick<Blueprint, "abilities">): string[] {
  const a = b.abilities ?? {};
  return [...(a.read ?? []).map((x) => `read.${x}`), ...(a.web?.search ? ["web.search"] : []), ...(a.web?.pages ? ["web.pages"] : []), ...(a.code ? ["code"] : []), ...(a.make ?? []).map((x) => `make.${x}`), ...(a.screens?.length ? ["screens"] : []), ...(a.voice?.in || a.voice?.out ? ["voice"] : [])];
}
