// Sixty agents made from what people ask for, two from every area, the way the guide makes them.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { patched } from "../../src/blueprint/file.ts";
import { shelfAt, type Shelf } from "../../src/blueprint/shelf.ts";
import { lay, whole } from "../../src/guide/lay.ts";
import { plan } from "../../src/guide/plan.ts";
import type { Want } from "../../trials/types.ts";

export const ROOT = join(import.meta.dirname, "../..");
export const shelf: Shelf = shelfAt(ROOT);
export const NOW = "2026-12-24T09:00:00.000Z";

export function made(each = 2): { id: string; b: Blueprint }[] {
  const out: { id: string; b: Blueprint }[] = [];
  for (const file of readdirSync(join(ROOT, "trials/asks")).filter((f) => f.endsWith(".json")).sort()) {
    const wants = JSON.parse(readFileSync(join(ROOT, "trials/asks", file), "utf8")) as Want[];
    // The first and the one half way, so that small and very large ones are both in.
    for (let i = 0; i < each; i++) {
      const want = wants[Math.floor((i * wants.length) / each)]!, empty = whole({ name: want.id.split("/")[1]! });
      out.push({ id: want.id, b: patched(empty, lay(plan(want.ask, shelf, { zone: "Europe/London" }), shelf, { base: empty, zone: "Europe/London", now: NOW })) as Blueprint });
    }
  }
  return out;
}
