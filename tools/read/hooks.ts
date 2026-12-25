// What a vendor tells the customer about by itself: the "webhooks" section of an OpenAPI file. What is wanted is the
// name as it arrives, for that is what a receiver compares; the heading in the file is often another.
const isObject = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);
/** A field of what is sent that holds the event's name. */
const HOLDS = /^(type|event|event_?type|event_?name|topic|webhook_?type|action|name|trigger)$/i;
/** One word or several joined by signs, as a program would write it. */
const NAME = /^[a-z][\w]*([.:/-][\w-]+)*$/i;
const ABOUT = /webhook|callback|payload|^(events?|new-?events?|notifications?|type|event)$|event$/i;

export interface HookNames { events: string[]; /** Headings whose name as it arrives the file does not give. */ unsaid: string[] }

export function hookNames(main: Record<string, any>, point: (ref: string) => { value: any } | undefined): HookNames {
  const out = new Set<string>(), unsaid: string[] = [];
  const follow = (v: any): any => { for (let i = 0; i < 8 && isObject(v) && typeof v.$ref === "string"; i++) v = point(v.$ref)?.value; return v; };
  /** The names a schema gives for the event: one constant, or a short list where one heading stands for several. */
  const named = (schema: any, deep: number, seen: Set<any>): string[] => {
    const s = follow(schema);
    if (!isObject(s) || seen.has(s)) return [];
    seen.add(s);
    const found: [number, string[]][] = [];
    for (const [key, raw] of Object.entries(isObject(s.properties) ? s.properties : {})) {
      const f = follow(raw);
      if (!isObject(f) || !HOLDS.test(key)) continue;
      const all = (Array.isArray(f.enum) ? f.enum : f.const !== undefined ? [f.const] : []).filter((x: unknown): x is string => typeof x === "string" && NAME.test(x) && !ABOUT.test(x));
      const example = [f.example, f.examples?.[0], f.default].find((x) => typeof x === "string" && NAME.test(x) && /[._:/-]/.test(x) && !ABOUT.test(x));
      if (all.length) found.push([/event|topic/i.test(key) ? 0 : key === "type" ? 1 : 2, all]); else if (example) found.push([3, [example]]);
    }
    if (found.length) return found.sort((a, b) => a[0] - b[0])[0]![1];
    for (const part of [...(s.allOf ?? []), ...(s.oneOf ?? []), ...(s.anyOf ?? [])]) { const n = named(part, deep, seen); if (n.length) return n; }
    if (deep > 0) for (const raw of Object.values(isObject(s.properties) ? s.properties : {})) { const n = named(raw, deep - 1, seen); if (n.length) return n; }
    return [];
  };
  const section = isObject(main.webhooks) ? main.webhooks : isObject(main["x-webhooks"]) ? main["x-webhooks"] : {};
  for (const [key, raw] of Object.entries(section)) {
    // Not told to anybody: lines for a store of what was done.
    if (/audit-?log/i.test(key)) continue;
    const at = follow(raw), op = isObject(at) ? Object.entries(at).find(([m, v]) => /^(post|put|get)$/.test(m) && isObject(v))?.[1] as Record<string, any> | undefined : undefined;
    const header = (op?.parameters ?? []).map(follow).find((p: any) => isObject(p) && p.in === "header" && /event|topic/i.test(String(p.name)) && !/id$/i.test(String(p.name)));
    // GitHub sends the event in a header and what was done to it in the body: "issues" with "opened".
    if (op?.["x-github"]) { const [what, did] = String(op.operationId).split("/"); out.add(`${what!.replace(/-/g, "_")}${did ? `.${did.replace(/-/g, "_")}` : ""}`); continue; }
    if (NAME.test(key) && /[.:]/.test(key)) { out.add(key); continue; }
    const content = follow(op?.requestBody)?.content, schema = isObject(content) ? (Object.values(content)[0] as any)?.schema : undefined;
    const sent = named(schema, 2, new Set()), told = [header?.schema?.const, ...(header?.schema?.enum?.length === 1 ? header.schema.enum : [])].find((x) => typeof x === "string");
    if (told) out.add(told);
    else if (sent.length && sent.length <= 40) for (const x of sent) out.add(x);
    else if (NAME.test(key) && !ABOUT.test(key)) out.add(key);
    else unsaid.push(key);
  }
  return { events: [...out], unsaid };
}
