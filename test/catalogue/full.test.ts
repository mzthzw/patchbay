// The catalogue as it stands in this folder, not a made-up one.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { unpack, type PlatformFile } from "../../src/catalogue/store.ts";
import type { Platform, Source } from "../../src/catalogue/types.ts";
import { CATALOGUE } from "../../tools/raw.ts";

const json = <T>(name: string) => JSON.parse(readFileSync(join(CATALOGUE, name), "utf8")) as T;

test("every platform that has a source has calls", () => {
  const from = new Set(json<Source[]>("sources.json").map((s) => s.platform)), index = new Map(json<{ platforms: { id: string; operations: number }[] }>("index.json").platforms.map((p) => [p.id, p.operations]));
  const empty = json<Platform[]>("platforms.json").filter((p) => from.has(p.id)).filter((p) => {
    const at = join(CATALOGUE, "data", `${p.id}.json.gz`);
    if (!index.get(p.id) || !existsSync(at)) return true;
    const { operations } = unpack<PlatformFile>(readFileSync(at));
    return !operations.length || operations.length !== index.get(p.id);
  }).map((p) => p.id);
  assert.deepEqual(empty, [], "these have a source and no calls, or not as many as catalogue/index.json says");
});
