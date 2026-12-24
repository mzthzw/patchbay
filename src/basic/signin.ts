// Signing in, for somebody who has never heard of a key: each system it works in, what it will see and do there, and the one
// thing to press. Where only somebody who runs the system can open the door, what to ask them for is written out in full.
import type { Blueprint, PlatformUse } from "../blueprint/types.ts";
import type { Connection, SignIn } from "../server/connect.ts";
import { nameOf, tell } from "./sentences.ts";
import { text, type Known, type Sentence } from "./types.ts";
import { cap, open as bare, uniq } from "./words.ts";

/** practice: made-up records. alone: one press. app: something has to be made in the platform first. in, waiting, broken: as the connection says. */
export type Standing = "practice" | "waiting" | "in" | "broken";
export interface Door {
  /** Its name in this agent, and the platform's id. */
  n: string; platform: string; name: string;
  use: PlatformUse;
  /** What it sees and does there, in the sentences of the job. */
  here: Sentence[];
  standing: Standing; says: string;
  way?: SignIn;
  /** Whether one press is enough, or something has to be made in the platform first. */
  press: "one" | "made" | "none";
  /** Only somebody who runs the platform can do part of it. */
  administrator: boolean;
  connection?: Connection;
  /** What the person signing in should know: one account for everybody, rights as wide as the platform makes them. */
  mind?: string;
}

const EASY = new Set<SignIn["kind"]>(["mcp", "public", "device"]);
/** The first way that can be used here and is for whoever the agent works as; then any that can be used. */
export const wayFor = (c: Connection | undefined, as: PlatformUse["as"]) => { const can = c?.ways.filter((w) => !w.cannot) ?? []; return can.find((w) => w.as === as) ?? can[0]; };

export function doors(b: Blueprint, k: Known, all: Connection[]): Door[] {
  const said = tell(b, k);
  return b.platforms.map((use) => {
    const n = use.alias ?? use.id, name = nameOf(use, n, k), c = all.find((x) => x.platform === use.id && x.whose === use.as) ?? all.find((x) => x.platform === use.id), way = wayFor(c, use.as), whose = c?.whose === use.as;
    const here = said.filter((s) => /^(reads|does|reach)\./.test(s.id) && s.id.split(".")[1] === n || s.about === "signing" && s.id.endsWith(`.${n}`));
    const standing: Standing = use.on === "practice" ? "practice" : !c || !whose || c.state === "practice" ? "practice" : c.state === "connected" ? "in" : c.state;
    const press = !way ? "none" : EASY.has(way.kind) || (way.kind === "app" && !way.fields.some((f) => !c?.saved?.some((s) => s.name === f.name))) ? "one" : "made";
    const says = standing === "in" ? `${c!.as ? `Signed in as ${c!.as}` : "Signed in"}${c!.account ? `${c!.as ? ", " : " to "}${c!.account}` : ""}${c!.to === "sandbox" ? ", a trial copy" : ""}.` : standing === "waiting" ? `Waiting for the sign-in to be finished in ${name}.` : standing === "broken" ? `${bare(c!.says ?? "The sign-in has ended")}.` : "On practice: made-up records, and nothing real can change.";
    const mind = c?.apart ? `${bare(c.apart.says)}.` : use.as === "service" ? `It uses one account in ${name} for everybody, so it needs an account that sees only what they may all see.` : undefined;
    return { n, platform: use.id, name, use, here, standing, says, press, administrator: !!c?.needs.some((x) => x.who === "admin" && x.done !== "yes" && (!x.only || x.only === "live" || x.only === "write")), ...(way ? { way } : {}), ...(c ? { connection: c } : {}), ...(mind ? { mind } : {}) } satisfies Door;
  });
}
/** Using practice for now, or not any more. */
export const putOn = (d: Pick<Door, "n">, on: PlatformUse["on"] | null) => ({ platforms: { [d.n]: { on } } });

/** What is asked of the person who runs a platform. */
export interface Asked {
  subject: string;
  /** What it will do there, for them to judge. */
  does: string[];
  steps: { says: string; at?: string; copy: { label: string; value: string }[] }[];
  back: { label: string; secret: boolean; find: string }[];
  long: string;
  /** The vendor's own pages. */
  pages: string[];
  /** All of it as a letter. */
  text: string;
}

export function request(b: Blueprint, d: Door, from = ""): Asked {
  const c = d.connection, needs = c?.needs.filter((x) => x.done !== "yes" && x.who !== "vendor" && (!x.only || x.only === "live" || (x.only === "write" && d.here.some((s) => s.id.startsWith("does."))))) ?? [], way = d.way;
  // The steps of the way in come first, for they hold what has to be pasted; what must be in place and is not among them follows.
  const steps: Asked["steps"] = way?.steps.length ? way.steps.map((s) => ({ says: `${bare(s.says)}.`, ...(s.at ? { at: s.at } : {}), copy: s.copy ?? [] })) : [];
  for (const x of needs) if (!steps.some((s) => s.says === `${bare(x.says)}.`) && (!steps.length || x.who === "admin" || !way?.steps.length)) steps.push({ says: `${bare(x.says)}.`, ...(x.at ? { at: x.at } : {}), copy: [] });
  const back = way?.fields.map((f) => ({ label: f.label, secret: f.secret, find: bare(f.find) })) ?? [], takes = uniq(needs.flatMap((x) => x.takes ? [x.takes] : [])), long = takes.length ? `${d.name} says it can take ${takes.join(", and ")}.` : `How long it takes is not on the pages of ${d.name} that I have seen.`;
  const pages = uniq([...(way ? [way.from] : []), ...steps.flatMap((s) => s.at ? [s.at] : []), ...needs.map((x) => x.from)]), does = d.here.filter((s) => s.about !== "signing").map(text), title = b.title || cap(b.name.replaceAll("-", " ")), secret = back.some((x) => x.secret);
  const lines = [
    "Hello,", "",
    `I am setting up something called “${title}”. ${/^i\b/i.test(b.job.trim()) ? `This is what I asked for: “${b.job.trim()}”` : `This is what it is for: ${b.job.trim()}`}`, "",
    `It works in ${d.name}, and only somebody who runs ${d.name} can let it in. This is what it would do there:`, "", ...does.map((s) => `- ${s}`), ...(d.mind ? [`- ${d.mind}`] : []), "",
    ...(steps.length ? [way?.steps.length ? "What to do:" : "What has to be done or be in place:", "", ...steps.flatMap((s, i) => [`${i + 1}. ${/\bfields? here\b/i.test(s.says) ? /* said to whoever sits at this screen */ "Send back what it shows, as listed below." : s.says}${s.at ? ` It is done here: ${s.at}` : ""}`, ...s.copy.map((x) => `   ${x.label}: ${x.value}`)]), ""] : []),
    ...(back.length ? ["What I need back:", "", ...back.map((x) => `- ${x.label} (${x.find})${x.secret ? ". This one is a secret" : ""}`), ""] : []),
    ...(secret ? ["Please do not send a secret by email or chat. Come to my screen and type it in yourself, or read it to me. It is kept on this computer only, and is not shown again.", ""] : []),
    long, ...(pages[0] ? [`${d.name}'s own page about this: ${pages[0]}`] : []), "",
    "Thank you" + (from ? "," : "."), ...(from ? [from] : []),
  ];
  return { subject: `Letting “${title}” into ${d.name}`, does, steps, back, long, pages, text: lines.join("\n") };
}
/** For the person's own mail program. The address is theirs to fill in. */
export const mail = (a: Pick<Asked, "subject" | "text">) => `mailto:?subject=${encodeURIComponent(a.subject)}&body=${encodeURIComponent(a.text.replaceAll("\n", "\r\n"))}`;
