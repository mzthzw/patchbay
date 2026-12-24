import type { Source } from "../../src/catalogue/types.ts";
import { repoint, type Files, type Reader, type Reading } from "./kit.ts";
import { readDiscovery } from "./discovery.ts";
import { readGraphql } from "./graphql.ts";
import { readMeta } from "./meta.ts";
import { readGraph } from "./microsoft-graph.ts";
import { readOdata } from "./odata.ts";
import { readNetsuiteRest, readNetsuiteSoap } from "./netsuite.ts";
import { readOpenapi } from "./openapi.ts";
import { readPostman } from "./postman.ts";
import { readSalesforce } from "./salesforce.ts";
import { readServicenow } from "./servicenow.ts";
import { readSlack } from "./slack.ts";
import { readSmithy } from "./smithy.ts";
import { readTypescript } from "./typescript.ts";
import { readWsdl } from "./wsdl.ts";

const READERS: Partial<Record<Source["kind"], Reader>> = {
  openapi: readOpenapi, swagger: readOpenapi, discovery: readDiscovery, wsdl: readWsdl, graphql: readGraphql, odata: readOdata, smithy: readSmithy, postman: readPostman, typescript: readTypescript,
};
/** Sources that need more than their kind says. */
const SPECIAL: Record<string, Reader> = { "salesforce-objects": readSalesforce, "servicenow-rest": readServicenow, "netsuite-rest": readNetsuiteRest, "netsuite-soap": readNetsuiteSoap, "meta-graph": readMeta, slack: readSlack, "microsoft-graph": readGraph };

export function read(files: Files, source: Source): Reading {
  const special = SPECIAL[source.id], reader = special ?? READERS[source.kind];
  if (!reader) throw new Error(`there is no reader for ${source.kind}`);
  const mains = files.mains ?? [files.main];
  if (special || mains.length === 1) return reader({ ...files, main: mains[0]! }, source);
  // Side by side: each is read on its own, and a shape is told apart by the file it is in.
  const all: Reading = { operations: [], shapes: {}, skipped: [] };
  let good = 0;
  mains.forEach((main, i) => {
    let one: Reading;
    try { one = reader({ ...files, main }, source); } catch (e) { all.skipped.push({ where: main, why: `the file could not be read: ${(e as Error).message.slice(0, 160)}` }); return; }
    good++;
    const to = (ref: string) => `${i} ${ref}`;
    for (const [k, s] of Object.entries(one.shapes)) all.shapes[to(k)] = repoint(s, to);
    for (const d of one.operations) all.operations.push({ ...d, ...(d.body ? { body: repoint(d.body, to) } : {}), ...(d.result ? { result: repoint(d.result, to) } : {}) });
    all.skipped.push(...one.skipped);
  });
  if (!good) throw new Error(all.skipped[0]?.why ?? "none of its files could be read");
  return all;
}
export const canRead = (source: Source) => source.id in SPECIAL || source.kind in READERS;

/** What kind of file this is, from its first few thousand characters. For files people supply themselves. */
export function sniff(text: string): Source["kind"] | undefined {
  const head = text.replace(/^\uFEFF/, "").slice(0, 20_000);
  if (/^\s*</.test(head)) return /<(\w+:)?definitions[\s>]/.test(head) ? "wsdl" : /<(\w+:)?Edmx[\s>]/.test(head) ? "odata" : undefined;
  if (/^\s*[{[]/.test(head)) {
    if (/"discoveryVersion"/.test(text)) return "discovery";
    if (/"smithy"\s*:/.test(head)) return "smithy";
    if (/"__schema"/.test(head)) return "graphql";
    if (/"_postman_id"|schema\.getpostman\.com|schema\.postman\.com/.test(text)) return "postman";
    if (/"openapi"\s*:/.test(text)) return "openapi";
    if (/"swagger"\s*:/.test(text)) return "swagger";
    return undefined;
  }
  if (/^["']?openapi["']?\s*:/m.test(text)) return "openapi";
  if (/^["']?swagger["']?\s*:/m.test(text)) return "swagger";
  return /^\s*(extend\s+)?(type|schema|interface|input|enum|scalar|directive|union)\b/m.test(head) ? "graphql" : undefined;
}
