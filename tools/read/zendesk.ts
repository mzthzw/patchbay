// Zendesk's events for webhooks: a page for each domain, with the name of every event as it arrives in `type`.
// Its files of calls take any name there, so the pages are the only list. There are no calls on them.
import type { Files, Reading } from "./kit.ts";

export function readZendeskEvents(files: Files): Reading {
  const events = new Set<string>();
  for (const url of files.all?.() ?? [files.main]) for (const m of (files.text(url) ?? "").matchAll(/\bzen:event-type:[a-z_]+(?:\.[a-z_]+)+/g)) events.add(m[0]);
  if (!events.size) throw new Error("none of its pages names an event");
  return { operations: [], shapes: {}, events: [...events], skipped: [] };
}
