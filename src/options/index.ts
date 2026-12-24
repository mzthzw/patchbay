// The list of every setting, in the order the groups are shown.
import { answers } from "./list/answers.ts";
import { fronts, voice } from "./list/fronts.ts";
import { host, privacy, records, release, testing } from "./list/keeping.ts";
import { approvals, handover, knowledge, limits, memory, people, platforms, rules } from "./list/people.ts";
import { abilities, actions, calls, flow, model, starts, team } from "./list/work.ts";
import type { Group, Option } from "./types.ts";

export const GROUPS: { id: Group; title: string; about: string }[] = [
  { id: "answers", title: "Answers", about: "What it says and how" }, { id: "people", title: "People", about: "Who may use it, and how they show who they are" },
  { id: "starts", title: "When it starts", about: "Times, holidays, quiet hours" }, { id: "platforms", title: "Platforms", about: "Whose rights it has, and how freely it works there" },
  { id: "actions", title: "Actions", about: "How it writes to your systems" }, { id: "rules", title: "Rules", about: "What it asks first, and what it never does" },
  { id: "approvals", title: "Saying yes", about: "Who is asked, where, and what happens when nobody answers" }, { id: "limits", title: "Limits", about: "How much it may do before it stops" },
  { id: "knowledge", title: "Documents", about: "When it looks there, and what it does when they do not say" }, { id: "memory", title: "Memory", about: "What it keeps from one time to the next" },
  { id: "handover", title: "Handing over", about: "When a person takes over" }, { id: "abilities", title: "Abilities", about: "Files, the web, sums, screens" },
  { id: "front", title: "Where people meet it", about: "Slack, Teams, email, a page and the rest" }, { id: "voice", title: "Telephone", about: "Its voice, and how it holds a call" },
  { id: "privacy", title: "Privacy", about: "What is hidden, where it stays and for how long" }, { id: "records", title: "Record", about: "What it writes down about its work, and who hears" },
  { id: "flow", title: "Long work", about: "Work that takes days" }, { id: "team", title: "Several agents", about: "How they share work" },
  { id: "model", title: "Model", about: "Which one, and how hard it thinks" }, { id: "calls", title: "Calls", about: "Waiting, trying again, how many at once" },
  { id: "host", title: "Where it lives", about: "Region, size, network, keys" }, { id: "release", title: "New versions", about: "Who gets one first, and going back" },
  { id: "testing", title: "Tests", about: "What has to pass, and how often" },
];

const ALL: Option[] = [answers, people, starts, platforms, actions, rules, approvals, limits, knowledge, memory, handover, abilities, fronts, voice, privacy, records, flow, team, model, calls, host, release, testing].flat();
const BY = new Map(ALL.map((o) => [o.id, o]));

export const options = (group?: Group): Option[] => (group ? ALL.filter((o) => o.group === group) : ALL);
export const option = (id: string): Option | undefined => BY.get(id);
