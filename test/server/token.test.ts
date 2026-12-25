// A token goes under the name the platform reads it by.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Platform } from "../../src/catalogue/types.ts";
import { extrasOf } from "../../src/server/ways.ts";

const read = (file: string) => JSON.parse(readFileSync(new URL(`../../catalogue/${file}`, import.meta.url), "utf8"));
test("Shopify's token goes in the header Shopify reads, however it was given", () => {
  const p = (read("platforms.json") as Platform[]).find((x) => x.id === "shopify")!;
  assert.deepEqual(extrasOf(p, read("facts/shopify.json")).token, { kind: "key", in: "header", name: "X-Shopify-Access-Token" });
});
