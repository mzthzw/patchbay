import type { Source } from "../../src/catalogue/types.ts";
import { sideBySide, type Files, type Reader, type Reading } from "./kit.ts";
import { readBullhorn } from "./bullhorn.ts";
import { readCanvas } from "./canvas.ts";
import { readDiscovery } from "./discovery.ts";
import { readDataverse } from "./dynamics-365-sales.ts";
import { readErpnext } from "./erpnext.ts";
import { readGraphql } from "./graphql.ts";
import { readMeta } from "./meta.ts";
import { readGraph } from "./microsoft-graph.ts";
import { readOdata } from "./odata.ts";
import { readNetsuiteRest, readNetsuiteSoap } from "./netsuite.ts";
import { readOpenapi } from "./openapi.ts";
import { readPages } from "./pages.ts";
import { readPostman } from "./postman.ts";
import { readQuickbooks } from "./quickbooks-online.ts";
import { readReference } from "./reference.ts";
import { readSalesforce } from "./salesforce.ts";
import { readServicenow } from "./servicenow.ts";
import { readSlack } from "./slack.ts";
import { readSmithy } from "./smithy.ts";
import { readTelegram } from "./telegram.ts";
import { readTypescript } from "./typescript.ts";
import { readWordpress } from "./wordpress.ts";
import { readWsdl } from "./wsdl.ts";
import { readZendeskEvents } from "./zendesk.ts";

const READERS: Partial<Record<Source["kind"], Reader>> = {
  openapi: readOpenapi, swagger: readOpenapi, discovery: readDiscovery, wsdl: readWsdl, graphql: readGraphql, odata: readOdata, smithy: readSmithy, postman: readPostman, typescript: readTypescript, pages: readPages, reference: readReference,
};
/** Sources that need more than their kind says. */
const SPECIAL: Record<string, Reader> = { canvas: readCanvas, "telegram-bot": readTelegram, wordpress: readWordpress, "salesforce-objects": readSalesforce, "servicenow-rest": readServicenow, "netsuite-rest": readNetsuiteRest, "netsuite-soap": readNetsuiteSoap, "meta-graph": readMeta, slack: readSlack, "microsoft-graph": readGraph, "quickbooks-online": readQuickbooks, erpnext: readErpnext, "dynamics-365-sales": readDataverse, bullhorn: readBullhorn, "zendesk-events": readZendeskEvents };

export function read(files: Files, source: Source): Reading {
  const special = SPECIAL[source.id], reader = special ?? READERS[source.kind];
  if (!reader) throw new Error(`there is no reader for ${source.kind}`);
  const mains = files.mains ?? [files.main];
  // References are read page after page by the reader itself.
  if (special || mains.length === 1 || source.kind === "reference") return reader({ ...files, main: mains[0]! }, source);
  return sideBySide(mains, (main) => reader({ ...files, main }, source));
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
    if (/"swagger(Version)?"\s*:/.test(text)) return "swagger";
    return undefined;
  }
  if (/^["']?openapi["']?\s*:/m.test(text)) return "openapi";
  if (/^["']?swagger["']?\s*:/m.test(text)) return "swagger";
  return /^\s*(extend\s+)?(type|schema|interface|input|enum|scalar|directive|union)\b/m.test(head) ? "graphql" : undefined;
}
