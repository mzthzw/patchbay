// Blueprints as Make takes them in: a list of modules, each with its place, what it is set to and what it leads to. The names,
// versions and fields are those of blueprints that people exported from Make and published (akashjadon04/schema-forge,
// SlavaWagner/50-ai-asset-pipelines-google-ads, AscendRyan/make_automations, YahyaHajji/automation-portfolio on GitHub), held
// against Make's own examples in integromat/make-skills. Anything not seen there is not written: it is asked of the program
// beside it through Make's HTTP module.
export interface Module {
  id: number; module: string; version: number; parameters: Record<string, unknown>; mapper: Record<string, unknown> | null; filter?: Filter;
  metadata: { designer: { x: number; y: number; name?: string }; restore?: Record<string, unknown>; parameters?: unknown[]; expect?: unknown[]; interface?: unknown[] };
  routes?: { flow: Module[] }[]; tools?: { name: string; description: string; flow: Module[] }[]; onerror?: Module[];
}
export interface Filter { name: string; conditions: { a: string; o: string; b?: string }[][] }
export interface Scenario { name: string; flow: Module[]; metadata: Record<string, unknown> }

/** Every module that may be written, with the version it was seen with. */
export const MODULES: Record<string, number> = {
  "gateway:CustomWebHook": 1, "http:ActionSendDataAPIKeyAuth": 3, "ai-local-agent:RunLocalAIAgent": 0, "builtin:BasicFeeder": 1, "builtin:Ignore": 1, "google-email:ActionSendEmail": 2, "google-email:triggerWatchNewEmails": 4,
};
const WIDE = 300, HIGH = 220;

/** Counts the ids of one scenario, which are how its modules name each other. */
export class Draw {
  n = 0; name: string;
  constructor(name: string) { this.name = name; }
  add(module: string, name: string, at: [number, number], parameters: Record<string, unknown>, mapper: Record<string, unknown> | null, more: Partial<Pick<Module, "filter" | "routes" | "tools" | "onerror">> & { restore?: Record<string, unknown>; asks?: unknown[]; expect?: unknown[]; /** What it gives, for the ones after it. */ gives?: unknown[] } = {}): Module {
    const version = MODULES[module]; if (version === undefined) throw new Error(`${module} is no module that Make is known to have`);
    const { restore, asks, expect, gives, filter, ...rest } = more;
    return { id: ++this.n, module, version, parameters, ...(filter ? { filter } : {}), mapper, metadata: { designer: { x: at[0] * WIDE, y: at[1] * HIGH, name }, ...(restore ? { restore } : {}), ...(asks ? { parameters: asks } : {}), ...(expect ? { expect } : {}), ...(gives ? { interface: gives } : {}) }, ...rest };
  }
  /** A request to the program beside it. Its key is one of Make's own keys, so it is in no field that others can read. */
  ask(name: string, at: [number, number], o: { method?: "get" | "post"; path: string; qs?: Record<string, string>; headers?: Record<string, string>; data?: string; json?: boolean; help?: Record<string, unknown> }, more: Parameters<Draw["add"]>[5] = {}): Module {
    return this.add("http:ActionSendDataAPIKeyAuth", name, at, { handleErrors: true }, {
      ca: "", qs: Object.entries(o.qs ?? {}).map(([k, value]) => ({ name: k, value })), url: SERVICE + o.path, gzip: true, method: o.method ?? "post", headers: Object.entries(o.headers ?? {}).map(([k, value]) => ({ name: k, value })), timeout: "300", useMtls: false,
      ...(o.data !== undefined ? { bodyType: "raw", contentType: o.json === false ? "text/plain" : "application/json", data: o.data } : { bodyType: "" }), serializeUrl: false, shareCookies: false, parseResponse: true, followRedirect: false, useQuerystring: false, followAllRedirects: false, rejectUnauthorized: true,
    }, { asks: [{ name: "auth", type: "keychain:apikeyauth", label: "Credentials", required: true }], ...(o.help ? { restore: { expect: { data: { extra: o.help } } } } : {}), ...more });
  }
  scenario(flow: Module[], instant: boolean): Scenario {
    return { name: this.name, flow, metadata: { version: 1, instant, scenario: { roundtrips: 1, maxErrors: 3, autoCommit: true, autoCommitTriggerLast: true, sequential: false, confidential: false, dataloss: false, dlq: false, freshVariables: false, slots: null }, designer: { orphans: [] } } };
  }
}
/** Stands for the address of the program until address.mjs puts the real one in. */
export const SERVICE = "https://agent-service.example";

export const flat = (flow: Module[]): Module[] => flow.flatMap((m) => [m, ...(m.routes ?? []).flatMap((r) => flat(r.flow)), ...(m.tools ?? []).flatMap((t) => flat(t.flow)), ...flat(m.onerror ?? [])]);
