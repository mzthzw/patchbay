// Salesforce's standard objects. The file holds one type per object with its fields; the calls are the same five for each,
// as in the REST API guide: /sobjects/Account, /sobjects/Account/{id} and a SOQL query.
import { kebab } from "../../src/catalogue/words.ts";
import type { Draft, Reader, Stored } from "./kit.ts";

/** Set by Salesforce, never sent. */
const SET = /^(Id|IsDeleted|CreatedDate|CreatedById|LastModifiedDate|LastModifiedById|SystemModstamp|LastActivityDate|LastViewedDate|LastReferencedDate|MasterRecordId|PhotoUrl|IsClosed|IsWon|HasOpportunityLineItem|HasOpenActivity|HasOverdueTask|Fiscal|FiscalQuarter|FiscalYear|ForecastCategory|ExpectedRevenue|IsArchived|IsConverted|Converted\w+|\w+GeocodeAccuracy|CaseNumber|OrderNumber|ContractNumber|QuoteNumber|SolutionNumber|WorkOrderNumber|AssetLevel|RootAssetId|ClosedDate|Jigsaw\w*|CleanStatus|IsPriorityRecord|LastCURequestDate|LastCUUpdateDate|EmailBounced\w+|IsEmailBounced|NumberOf(Leads|ConvertedLeads|Contacts|Responses|Opportunities|WonOpportunities)|AmountAll\w+|AmountWon\w+|Hierarchy\w+)$/;
/** Never needed on a new record though the file does not call it empty: it has a value of its own unless one is sent. */
const FILLED = /^(OwnerId|CurrencyIsoCode|Status|Language|Visibility|ShareType|Priority|.*Type|.*Count|.*Order|CommunityNickname|DeveloperName|NamespacePrefix)$/;
/** Side tables that follow another object, and records of the past. */
const SIDE = /(History|Share|Feed|ChangeEvent|OwnerSharingRule|Tag|ViewStat|VoteStat|DataTypeUsage)$/;

export const readSalesforce: Reader = (files) => {
  const text = files.text(files.main);
  if (!text) throw new Error("the main file is missing");
  const operations: Draft[] = [], shapes: Record<string, Stored> = {};
  const links = new Map<string, Record<string, string>>();
  for (const m of text.matchAll(/type ParentReferences\$(\w+) = \{([^}]*)\}/g)) links.set(m[1]!, Object.fromEntries([...m[2]!.matchAll(/(\w+): SObjectDefinition\$(\w+)/g)].map((x) => [x[1]!, x[2]!])));
  for (const m of text.matchAll(/type Fields\$(\w+) = \{([^}]*)\}/g)) {
    const object = m[1]!;
    if (SIDE.test(object)) continue;
    const fields: Record<string, Stored> = {}, required: string[] = [];
    const all = [...m[2]!.matchAll(/(\w+): (\w+)( \| null)?;/g)];
    const names = new Set(all.map((f) => f[1]!));
    const person = names.has("LastName");
    for (const [, field, type, empty] of all as unknown as string[][]) {
      const s: Stored = type === "string" ? { type: "string" } : type === "number" ? { type: "number" } : type === "boolean" ? { type: "boolean" } : type === "DateString" ? { type: "string", format: "date-time" } : type === "BlobString" ? { type: "string", format: "byte" } : { type: "object", fields: Object.fromEntries(["street", "city", "state", "postalCode", "country"].map((k) => [k, { type: "string" }])) };
      if (/Date$/.test(field!) && !/^(Created|LastModified|LastViewed|LastReferenced|SystemMod)/.test(field!) && s.format) s.format = "date";
      const to = field!.endsWith("Id") && field !== "Id" ? links.get(object)?.[field!.slice(0, -2)] : undefined;
      if (to && to !== "Name") s.note = `Id of the ${to}`;
      const readOnly = SET.test(field!) || type === "Address" || (field === "Name" && person);
      if (readOnly) s.readOnly = true;
      else if (!empty && type !== "boolean" && !FILLED.test(field!) && (type !== "number" || /^(Quantity|UnitPrice)$/.test(field!))) required.push(field!);
      fields[field!] = s;
    }
    shapes[object] = { type: "object", fields };
    const path = `/${object}`, noun = [object === "Product2" ? "product" : object === "Pricebook2" ? "pricebook" : kebab(object)];
    const record: Stored = { type: "object", ref: object };
    const name = object.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/2$/, "").toLowerCase();
    const an = /^[aeiou]/.test(name) ? "an" : "a";
    const id = { name: "id", in: "path" as const, required: true, type: "string" };
    const base = { protocol: "rest" as const, noun, params: [], note: "", server: "/services/data/v66.0/sobjects" };
    const pick = [...names].filter((n) => /^(Id|Name|FirstName|LastName|Email|Subject|Status|StageName|Amount|CloseDate|CaseNumber|Industry|Company)$/.test(n)).slice(0, 5);
    operations.push(
      { ...base, server: "/services/data/v66.0", name: `query ${object}`, method: "GET", path: "/query", verb: "query", effect: "read", summary: `Find ${name.replace(/y$/, "ie").replace(/s$/, "se")}s with a SOQL query`,
        params: [{ name: "q", in: "query", required: true, type: "string", note: "The query", example: `SELECT ${pick.join(", ") || "Id"} FROM ${object}${pick.includes("Email") ? " WHERE Email = 'ana@example.com'" : ""} LIMIT 50` }],
        result: { type: "object", fields: { totalSize: { type: "integer" }, done: { type: "boolean" }, nextRecordsUrl: { type: "string", note: "Where the rest is, if done is false" }, records: { type: "array", items: record } } }, pages: { how: "link", ask: "nextRecordsUrl", next: "nextRecordsUrl" } },
      { ...base, name: `get ${object}`, method: "GET", path: `${path}/{id}`, verb: "get", effect: "read", summary: `Get ${an} ${name}`, params: [id, { name: "fields", in: "query", required: false, type: "string", note: "Field names with commas between; all of them if left out" }], result: record });
    // Objects without both of these are kept by Salesforce itself or by set-up, not by people's work.
    const open = names.has("LastModifiedById") && names.has("IsDeleted"), link = /^(PermissionSetAssignment|GroupMember|UserPackageLicense|ContentDocumentLink)$/.test(object), user = /^(User|PermissionSet|Group|UserRole|Profile)$/.test(object);
    if (!open && !link && !user) continue;
    const made: Stored = { type: "object", fields: { id: { type: "string" }, success: { type: "boolean" }, errors: { type: "array", items: { type: "object", fields: { statusCode: { type: "string" }, message: { type: "string" }, fields: { type: "array", items: { type: "string" } } } } } } };
    const access = link && object !== "ContentDocumentLink" || user;
    if (object !== "Profile") operations.push({ ...base, name: `create ${object}`, method: "POST", path, verb: "create", ...(access ? { effect: "access" as const } : {}), summary: `Create ${an} ${name}`, body: { ...record, ...(required.length ? { required } : {}) }, result: made });
    if (!link) operations.push({ ...base, name: `update ${object}`, method: "PATCH", path: `${path}/{id}`, verb: "update", ...(access ? { effect: "access" as const } : {}), summary: `Change ${an} ${name}`, params: [id], body: record });
    if (object !== "User" && object !== "Profile") operations.push({ ...base, name: `delete ${object}`, method: "DELETE", path: `${path}/{id}`, verb: "delete", ...(access ? { effect: "access" as const } : {}), summary: `Delete ${an} ${name}`, params: [id] });
  }
  if (!operations.length) throw new Error("no objects found in it");
  return { operations, shapes, skipped: [] };
};
