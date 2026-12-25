// Whether handing over and telling somebody can work as written: that the place is there, that the tool can carry a message
// by code, and that nobody is waited for who does not exist.
import type { Blueprint, Tool } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import { working } from "../flows/time.ts";
import { inputFor, type Message } from "../runtime/telling.ts";
import { evaluate } from "../runtime/values.ts";
import { loosePlace } from "./place.ts";
import type { Desk, Known, Place } from "./types.ts";

type Say = (path: (string | number)[], level: "stop" | "note", says: string, fixes?: { label: string; patch: unknown }[]) => void;
const isObject = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);
const rows = <T>(v: unknown): T[] => (Array.isArray(v) ? v.filter(isObject) as T[] : []);
const called = (steps: Tool["steps"] | undefined): string[] => rows<Record<string, any>>(steps).flatMap((s) => (typeof s.call === "string" ? [s.call] : called(s.do)));
const SAMPLE: Message = { id: "1", about: "watch", title: "t", text: "t", who: "w", says: "s" };

/** `effects`: of a tool's calls. `effectOf`: of one call. `put`: the change that sets a value. */
export function takesProblems(b: Blueprint, say: Say, effects: (tool: Tool) => Effect[] = () => [], effectOf: (call: string) => Effect | undefined = () => undefined, put?: (path: (string | number)[], value: unknown, label: string) => { label: string; patch: unknown }): void {
  const tools = rows<Tool>(b.tools), fronts = rows<{ id: string }>(b.fronts).map((f) => f.id), names = tools.map((t) => t.name);
  /** The platform of this tool that each person signs in to themselves, so that nobody is signed in when it works alone. */
  const alone = (p: Place | undefined) => { const calls = isObject(p) && "tool" in p ? called(tools.find((t) => t.name === p.tool)?.steps) : []; return rows<{ id: string; alias?: string; as?: string }>(b.platforms).find((x) => x.as === "person" && calls.some((c) => c.startsWith(`${x.alias ?? x.id}.`))); };
  /** Whether a message would get there with nobody to say yes. */
  const gets = (p: Place | undefined) => isObject(p) && ("front" in p || ("tool" in p && p.always === true));
  const waits = (p: Place | undefined, path: (string | number)[], who: string, alone: boolean) => {
    if (!isObject(p) || !("tool" in p) || p.always === true || !tools.some((t) => t.name === p.tool)) return;
    say([...path], alone ? "stop" : "note", `on a real account "${p.tool}" waits for a yes, and nobody is there to give it, so ${who} ${alone ? "would never hear" : "would not hear of it here"}. Set always: true in it, which lets this one message go without a yes${fronts.length ? ", or name a channel of a front end" : ""}`, put ? [put([...path, "always"], true, "Let this message go without a yes")] : []);
  };
  const place = (p: Place | undefined, path: (string | number)[], who = "") => {
    if (!isObject(p)) return;
    if ("front" in p && typeof p.front === "string" && !fronts.includes(p.front as never)) say([...path, "front"], "stop", `it has no front end "${p.front}"${fronts.length ? `; it has ${fronts.join(", ")}` : "; add it under fronts, or name one of its tools here"}`);
    else if ("front" in p) say(path, "note", "written out as a project of its own, it cannot write to a channel by itself yet, and nobody would hear of it there. In n8n it can. Name one of its tools here to have it in both");
    if (!("tool" in p) || typeof p.tool !== "string") return;
    const tool = tools.find((t) => t.name === p.tool);
    if (!tool) return say([...path, "tool"], "stop", `there is no tool "${p.tool}"${names.length ? `; it has ${names.join(", ")}` : ""}`);
    const own = isObject(p.with) ? p.with : undefined;
    for (const k of Object.keys(own ?? {})) if (!tool.input?.[k]) say([...path, "with", k], "stop", `"${p.tool}" has no input "${k}"; it has ${Object.keys(tool.input ?? {}).join(", ") || "none"}`);
    let lacks: string[]; try { lacks = inputFor(tool, SAMPLE, own).lacks; } catch (e) { return say([...path, "with"], "stop", (e as Error).message); }
    if (lacks.length) say([...path, "with"], "stop", `"${p.tool}" needs ${lacks.join(" and ")}, and nothing gives it; write with: { ${Object.keys(tool.input).filter((k) => tool.input[k]!.required).map((k) => `${k}: "{text}"`).join(", ")} }`);
    const did = effects(tool);
    if (did.length && did.every((e) => e === "read")) say([...path, "tool"], "stop", `"${p.tool}" only reads, so nobody would hear of it`);
    if (p.always) for (const l of loosePlace(tool, p, who, effectOf)) say([...path, "always"], "stop", `it goes without a yes, so where it goes has to be written out, and tools.${p.tool}.steps.${l.at} comes from ${l.from}. Write the value there, or use a setting`);
  };
  const h = b.handover;
  if (isObject(h)) {
    const desks = rows<Desk>(h.to), topics = rows<{ name: string; words: string[] }>(h.topics);
    if (Array.isArray(h.to) && !h.to.length) say(["handover", "to"], "stop", "there is nobody to hand it to");
    const known: Known = { because: "asked", topic: "", rule: "", amount: 0, currency: "", front: "", person: { id: "", name: "", email: "", groups: [] }, said: "" };
    desks.forEach((d, i) => {
      const at = ["handover", "to", i];
      place(d.where, [...at, "where"], String(d.who ?? "")); waits(d.where, [...at, "where"], String(d.who ?? "nobody"), !desks.some((x) => gets(x.where)));
      if (typeof d.when === "string") {
        try { evaluate(d.when, known as never); } catch (e) { say([...at, "when"], "stop", (e as Error).message); }
        for (const [, name] of d.when.matchAll(/topic\s*(?:==|is)\s*"([^"]+)"/g)) if (!topics.some((t) => t.name === name)) say([...at, "when"], "stop", `there is no topic "${name}"${topics.length ? `; it has ${topics.map((t) => t.name).join(", ")}` : "; add it under handover.topics"}`);
        const odd = [...d.when.replace(/"[^"]*"/g, "").matchAll(/(?<![.\w])[a-z_]+/gi)].map((m) => m[0]).find((w) => !Object.hasOwn(known, w) && !/^(and|or|not|in|is|empty|contains|true|false|count|lower|upper|starts|ends|with|like)$/.test(w));
        if (odd) say([...at, "when"], "stop", `it cannot know "${odd}"; there is ${Object.keys(known).join(", ")}`);
      }
      if (isObject(d.hours)) try { working(d.hours as never); } catch (e) { say([...at, "hours"], "stop", (e as Error).message); }
      if (isObject(d.where) && "bench" in d.where) say([...at, "where"], "note", `nobody is told: it only stands in the record. Name a channel or a tool so that ${d.who} hears of it`);
    });
    if (desks.length && desks.every((d) => typeof d.when === "string")) say(["handover", "to"], "note", "every desk has a condition, so where none holds there is nobody to hand it to; leave the last one without");
    const on = Array.isArray(h.on) ? h.on : [];
    if (on.includes("topic") && !topics.length) say(["handover", "on"], "stop", "\"topic\" needs handover.topics, with the words that show each");
    if (on.includes("amount") && !isObject(h.over)) say(["handover", "on"], "stop", "\"amount\" needs handover.over, the most it may move itself");
    if (on.includes("rule") && !b.rules?.books?.length && !b.guards?.own?.length) say(["handover", "on"], "note", "it has no rule books, so no rule ever stops it");
    if (rows(h.after).some((a) => (a as { then?: string }).then === "next") && desks.length < 2) say(["handover", "after"], "note", "there is no other desk, so the person is told that it stays with the first");
  }
  const w = b.watch;
  if (isObject(w)) {
    const who = String(w.tell?.who ?? "nobody"), all = [w.tell?.where, w.tell?.or], none = !all.some(gets);
    place(w.tell?.where, ["watch", "tell", "where"], who); place(w.tell?.or, ["watch", "tell", "or"], who);
    waits(w.tell?.where, ["watch", "tell", "where"], who, none); waits(w.tell?.or, ["watch", "tell", "or"], who, none);
    for (const [k, p] of [["where", w.tell?.where], ["or", w.tell?.or]] as const) { const x = alone(p); if (x) say(["watch", "tell", k], [w.tell?.where, w.tell?.or].some((o) => gets(o) && !alone(o)) ? "note" : "stop", `each person signs in to ${x.alias ?? x.id} themselves, and nobody is there when this is told, so it would not be sent. Use as: service on that platform, or another place`); }
    say(["watch"], "note", w.alarm ? `when the agent itself is not running it can tell nobody; its host writes to ${w.alarm}, where that host has an alarm` : "when the agent itself is not running it can tell nobody, and nor does anything else unless its host does: give watch.alarm, an email address, and what is made for a host with an alarm of its own writes there");
    if (isObject(w.tell?.where) && "bench" in w.tell!.where) say(["watch", "tell", "where"], "note", `nobody is told: it only stands in the record. Name a channel or a tool so that ${w.tell!.who} hears of it`);
    if (isObject(w.about) && Object.values(w.about).filter((v) => v === false).length === 8) say(["watch", "about"], "note", "everything is turned off, so nobody is ever told");
    if (isObject(w.quiet) && typeof w.quiet.zone === "string") try { working({ zone: w.quiet.zone }); } catch (e) { say(["watch", "quiet", "zone"], "stop", (e as Error).message); }
  } else if (b.watch === undefined && rows<{ on: string }>(b.starts).some((s) => s.on !== "message" && s.on !== "agent")) say(["starts"], "note", "it begins by itself, and nobody is told when it cannot go on: name somebody under `watch`");
}
