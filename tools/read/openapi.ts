// OpenAPI 3.x and Swagger 2.
import { hookNames } from "./hooks.ts";
import { parseDocument } from "yaml";
import type { Param, Source } from "../../src/catalogue/types.ts";
import { FIELD_NOTE, isObject, listStyle, NOTE, pagesFrom, plain, sample, TRYING, type Draft, type Fault, type Files, type Json, type Reading, type Stored } from "./kit.ts";
import { Shapes, topFields } from "./shape.ts";
import { upgrade } from "./swagger12.ts";
import { fromExtensions, fromSecurity, fromWords } from "../scopes.ts";

const VERBS = ["get", "post", "put", "patch", "delete"];
const OTHER_VERBS = ["head", "options", "trace"];
/** Headers every call has, which the runtime sets itself. */
const USUAL = /^(accept|accept-encoding|content-type|content-length|authorization|user-agent|host|connection)$/i;

/** Some descriptions are published as the template they are made from. What stands there where nothing is switched on is kept, and what has no other side. */
function plainOf(text: string): string {
  if (!/^\s*["']?\{\{[#/]|:\s*\{\{#/m.test(text)) return text;
  let out = text;
  for (let i = 0; i < 6; i++) {
    const next = out.replace(/\{\{#(\w+)[^{}]*\}\}((?:(?!\{\{[#/])[\s\S])*?)\{\{\/\1\s*\}\}/g, (_, _how, inner: string) => { const at = inner.search(/\{\{\s*else\s*\}\}/); return at < 0 ? inner : inner.slice(at).replace(/^\{\{\s*else\s*\}\}/, ""); });
    if (next === out) break;
    out = next;
  }
  return out;
}
/** Quoted text that goes on over lines set too far to the left, which most programs let pass. */
function setIn(text: string): string {
  let quote = "", pad = "", from = 0;
  const closed = (s: string) => (quote === "'" ? /'(?=\s*(#.*)?$)/.test(s.replace(/''/g, "")) : /(^|[^\\])(\\\\)*"(?=\s*(#.*)?$)/.test(s));
  return text.split("\n").map((line) => {
    if (quote) { const out = line.trim() && line.search(/\S/) <= from ? pad + line.trimStart() : line; if (closed(line)) quote = ""; return out; }
    const m = /^(\s*(?:- +)*)[^\s'"#][^:#]*:\s+(['"])(.*)$/.exec(line);
    if (m) { quote = m[2]!; if (closed(m[3]!)) quote = ""; else { from = m[1]!.length; pad = " ".repeat(from + 2); } }
    return line;
  }).join("\n");
}
/** `broken` is told where a file does not hold together. What could be read of it is still given. */
export function load(text: string, broken?: (why: string) => void): any {
  const clean = plainOf(text.replace(/^\uFEFF/, ""));
  if (/^\s*[{[]/.test(clean)) { try { return JSON.parse(clean); } catch { /* YAML may start with a brace too */ } }
  const yaml = (s: string) => parseDocument(s, { uniqueKeys: false, logLevel: "silent" });
  let doc = yaml(clean);
  if (doc.errors.length) { const again = yaml(setIn(clean)); if (again.errors.length < doc.errors.length) doc = again; }
  if (doc.errors.length) broken?.(`the file is broken and may have lost calls: ${doc.errors[0]!.message.split("\n")[0]!.replace(/:$/, "").slice(0, 120)}`);
  return doc.toJS({ maxAliasCount: -1 });
}

/** The address of a part. One written as a file on the writer's own machine is in the same place on the vendor's site. */
export const partAt = (ref: string, from: string): string => new URL(ref.trim().replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?=\/)/i, ""), from).href;

/** A blank standing for a whole address: one another call hands out, or one the customer runs. */
const NOT_THEIRS = /^\/(?:<([^<>]+)>|\{([^{}]+)\})(?=\/|$)/, ADDRESS = /(^|[-_ ])(url|uri|ip-address)([-_ ]\w)?$|^provider(base)?url$|^webhook_endpoint/i;
/** Every way vendors write a blank becomes {blank}. */
export function tidyPath(path: string, dollar = false): string {
  let out = path.trim().replace(/^.*<server-?name>/i, "").replace(/^\/\{server\}\/?/, "/").replace(/<<([^<>]+)>>|<([^<>]+)>|\{\{([^{}]+)\}\}/g, (_, a, b, c) => `{${(a ?? b ?? c).trim().replace(/^(insert|enter)[-_ ]?(your[-_ ]?(?=\w)|(?=[-_ A-Z]))/, "")}}`)
    // The server, written as a blank with nothing between it and the path; and a word about a copy the vendor kept.
    .replace(/^\/?\{(?:server|base|base_?ur[il]|host|url)\}(?=[a-z])/i, "/").replace(/\s*\(copy\)$/i, "");
  if (!dollar) out = out.replace(/\$\{/g, "{");
  // A rule for what may stand there, and an example where the blank should be.
  out = out.replace(/([\w-]+)\/\(\\[dw]\+\)/g, "$1/{$1_id}").replace(/(?<=\/)[\w.-]+@[\w-]+\.\w+(?=\/|$)/g, "{email}").replace(/(?<=\/)(?:[\w-]+\.)*example\.(?:domain\.)?(?:com|org|net)(?=\/|$)/g, "{domain}");
  // The rest of the path, however many steps it has.
  return out.replace(/\{\*\}|(?<=\/)\*$/g, "{+path}").replace(/\/{2,}/g, "/");
}

/** `elsewhere`: for a file in many pages, where what is not in this page may be. */
export function readOpenapi(files: Files, source?: Source, elsewhere?: (steps: string[]) => unknown): Reading {
  const skipped: Fault[] = [];
  let main = load(files.text(files.main) ?? "", (why) => skipped.push({ where: files.main, why }));
  if (!isObject(main)) throw new Error("not an OpenAPI file");
  if (main.swaggerVersion !== undefined) main = upgrade(main);
  const docs = new Map<string, any>([[files.main, main]]);
  const old = typeof main.swagger === "string" || typeof main.swagger === "number";
  if (!old && main.openapi === undefined && !isObject(main.paths)) throw new Error("not an OpenAPI file");

  // A reference is looked up in the file it is written in. Files other than the main one get their own name space.
  const document = (url: string): any => {
    if (!docs.has(url)) { const text = files.text(url); try { docs.set(url, text === undefined ? undefined : load(text)); } catch { docs.set(url, undefined); } }
    return docs.get(url);
  };
  const point = (ref: string): { value: any; name?: string } | undefined => {
    const hash = ref.indexOf("#");
    const file = hash < 0 ? ref : ref.slice(0, hash);
    const path = hash < 0 ? "" : ref.slice(hash + 1);
    let url = files.main;
    if (file) { try { url = partAt(file, source?.refs ?? files.main); } catch { return; } }
    let value = document(url);
    const steps = path.split("/").slice(1).map((s) => { try { return decodeURIComponent(s).replace(/~1/g, "/").replace(/~0/g, "~"); } catch { return s; } });
    for (const step of steps) { if ((!isObject(value) && !Array.isArray(value)) || !Object.hasOwn(value, step)) { value = undefined; break; } value = (value as any)[step]; }
    if (value === undefined && !file) value = elsewhere?.(steps);
    if (value === undefined) return;
    if (file && isObject(value)) value = absolute(value, url);
    const shared = (steps.length === 3 && steps[0] === "components" && steps[1] === "schemas") || (steps.length === 2 && steps[0] === "definitions");
    const name = shared ? (file ? `${file}#` : "") + steps.at(-1) : file ? ref : undefined;
    return name === undefined ? { value } : { value, name };
  };
  /** Rewrites the references of an outside file so that they can be read from the main one. */
  const done = new WeakMap<object, any>();
  function absolute(value: any, url: string): any {
    if (typeof value !== "object" || value === null || url === files.main) return value;
    if (done.has(value)) return done.get(value);
    const out: any = Array.isArray(value) ? [] : {};
    done.set(value, out);
    for (const [k, v] of Object.entries(value)) out[k] = k === "$ref" && typeof v === "string" ? partAt(v, url) : absolute(v, url);
    return out;
  }
  const follow = (value: any): any => {
    for (let i = 0; i < 12 && isObject(value) && typeof value.$ref === "string"; i++) {
      const next = point(value.$ref);
      if (!next) return undefined;
      value = next.value;
    }
    return value;
  };
  const shapes = new Shapes((ref) => { const p = point(ref); return p && { schema: p.value, ...(p.name === undefined ? {} : { name: p.name }) }; });

  const server = (list: any): Pick<Draft, "server" | "usual"> | undefined => {
    // "Not Available" is no address.
    const all = Array.isArray(list) ? list.filter((s) => typeof s?.url === "string" && !/\s/.test(s.url.trim().replace(/[{<[][^{}<>[\]]*[}>\]]/g, ""))) : [];
    // The first is the usual one, unless it is for trying things out and another is not.
    const one = all.find((s) => s.url && !TRYING.test(`${s.url} ${String(s.description ?? "").slice(0, 60)}`)) ?? all[0];
    if (!one) return;
    const usual: NonNullable<Draft["usual"]> = {};
    const url = one.url.trim().replace(/\{\{([^{}]+)\}\}/g, "{$1}").replace(/\{(\w[\w-]*)\}/g, (all: string, name: string) => {
      const v = one.variables?.[name], choices = Array.isArray(v?.enum) ? v.enum.map(String) : [];
      if (choices.length === 1) return choices[0]!;
      const value = v?.default === undefined || v.default === "" ? undefined : String(v.default);
      if (value !== undefined || choices.length) usual[name] = { ...(value === undefined ? {} : { value }), ...(choices.length ? { choices } : {}) };
      return all;
    });
    return { server: url, ...(Object.keys(usual).length ? { usual } : {}) };
  };
  const rootServer: Pick<Draft, "server" | "usual"> | undefined = old
    ? main.host || main.basePath ? { server: `${main.host ? `${(main.schemes ?? []).includes("https") || !main.schemes?.length ? "https" : main.schemes[0]}://${String(main.host).replace(/^[a-z]+:\/\//i, "")}` : ""}${main.basePath ?? ""}` } : undefined
    : server(main.servers);

  const oauth = new Set<string>();
  const kinds = (old ? main.securityDefinitions : main.components?.securitySchemes) ?? {};
  for (const [name, scheme] of Object.entries(kinds)) if (/^(oauth2|openidconnect)$/i.test(follow(scheme)?.type ?? "")) oauth.add(name);

  const param = (raw: any): Param | undefined => {
    const p = follow(raw);
    if (!isObject(p) || typeof p.name !== "string" || !["path", "query", "header"].includes(p.in)) return;
    if (p.in === "header" && USUAL.test(p.name)) return;
    const schema = old ? p : p.schema ?? (isObject(p.content) ? (Object.values(p.content)[0] as any)?.schema : undefined);
    const shape = shapes.from(old ? { ...schema, description: undefined } : schema);
    const inner = shape.type === "array" ? shape.items : undefined;
    const note = plain(p.description, FIELD_NOTE);
    const example = sample(p.example ?? (isObject(schema) ? schema.example : undefined));
    const choices = shape.choices ?? inner?.choices;
    const list = inner && listStyle(p, old);
    return {
      name: p.name, in: p.in, required: p.in === "path" || p.required === true,
      type: inner ? `${inner.type}[]` : shape.format && shape.type === "string" ? shape.format : shape.type,
      ...(list ? { list } : {}), ...(note ? { note } : {}), ...(choices ? { choices } : {}),
      ...(example === undefined ? {} : { example }),
    };
  };

  const media = (content: any): [string, any] | undefined => {
    const all = isObject(content) ? Object.entries(content) : [];
    const like = (test: (type: string) => boolean) => all.find(([type]) => test(type.toLowerCase().split(";")[0]!.trim()));
    return like((t) => t === "application/json") ?? like((t) => /[+/]json$/.test(t)) ?? like((t) => t === "application/x-www-form-urlencoded") ?? like((t) => t.startsWith("multipart/")) ?? like((t) => t === "*/*") ?? all[0];
  };

  const operations: Draft[] = [];
  // Azure's own addition: addresses told apart by what follows the question mark.
  const paths: Json = { ...(isObject(main.paths) ? main.paths : {}), ...(isObject(main["x-ms-paths"]) ? main["x-ms-paths"] : {}) };
  const under = /^(?:[a-z][a-z\d+.-]*:\/\/[^/]*)?(\/.*?)?\/*$/i.exec(source?.base ?? rootServer?.server ?? "")?.[1] ?? "";
  const written = new Set<string>();
  for (const [given, rawItem] of Object.entries(paths)) {
    if (given.startsWith("x-")) continue;
    // A whole address where only a path belongs: the server is said elsewhere.
    const whole = /^\/*[a-z][a-z\d+.-]*:\/\/[^/]+(\/.*)$/i.exec(given)?.[1];
    const path = tidyPath(whole === undefined ? given : under && whole.startsWith(under + "/") ? whole.slice(under.length) : whole, source?.platform === "azure-devops");
    const front = NOT_THEIRS.exec(given), own = front && ADDRESS.test((front[1] ?? front[2])!);
    const item = follow(rawItem);
    if (!isObject(item)) { skipped.push({ where: path, why: "the path has no readable description" }); continue; }
    for (const verb of OTHER_VERBS) if (item[verb]) skipped.push({ where: `${verb.toUpperCase()} ${path}`, why: "asks about a call, does no work" });
    for (const [key, raw] of Object.entries(item)) {
      const verb = key.toLowerCase();
      if (!VERBS.includes(verb)) continue;
      const where = `${verb.toUpperCase()} ${own ? given : path}`;
      if (own) { skipped.push({ where, why: "goes to an address of your own, or to one another call hands out" }); continue; }
      const op = follow(raw);
      if (!isObject(op)) { skipped.push({ where, why: "the call has no readable description" }); continue; }
      // Many calls to one address are told apart by blanks at the end, where nothing else would do.
      const place = where + (/\s+$/.exec(given)?.[0] ?? "");
      if (written.has(place)) { skipped.push({ where, why: "written twice in one file" }); continue; }
      written.add(place);
      try { operations.push(one(path, verb, item, op)); } catch (e) { skipped.push({ where, why: String((e as Error).message).slice(0, 160) }); }
    }
  }
  const hooks = hookNames(main, point);
  return { title: main.info?.title, version: main.info?.version === undefined ? undefined : String(main.info.version), operations, shapes: shapes.named, skipped: [...skipped, ...hooks.unsaid.map((where) => ({ where, why: "an event whose name as it arrives is not given" }))], ...(hooks.events.length ? { events: hooks.events } : {}) };

  function one(path: string, verb: string, item: Json, op: Json): Draft {
    const params = new Map<string, Param>();
    let body: Stored | undefined, type: string | undefined;
    const form: Json = { type: "object", properties: {}, required: [] };
    for (const raw of [...(Array.isArray(item.parameters) ? item.parameters : []), ...(Array.isArray(op.parameters) ? op.parameters : [])]) {
      const p = follow(raw);
      if (!isObject(p)) throw new Error(`a parameter points at nothing: ${raw?.$ref ?? "unreadable"}`);
      if (old && p.in === "body") { body = shapes.from(p.schema); continue; }
      if (old && p.in === "formData") { form.properties[p.name] = { ...p, required: undefined }; if (p.required === true) form.required.push(p.name); continue; }
      const read = param(p);
      if (read) params.set(`${read.in} ${read.name}`, read);
    }
    // A blank in the path is a parameter whether the vendor listed it or not.
    if (path.includes("{+path}")) for (const [k, p] of params) if (p.in === "path" && (p.name === "*" || p.name === "wildcard")) { params.delete(k); params.set("path path", { ...p, name: "path" }); }
    for (const [, name] of path.matchAll(/\{\+?([^{}]+)\}/g)) if (!params.has(`path ${name}`)) params.set(`path ${name}`, { name: name!, in: "path", required: true, type: "string" });
    for (const [k, p] of params) if (p.in === "path" && !path.includes(`{${p.name}}`) && !path.includes(`{+${p.name}}`)) params.delete(k);
    // What the address itself already says after the question mark is not asked for again.
    for (const k of new URLSearchParams(path.split("?")[1]?.replace(/\{[^{}]*\}/g, "") ?? "").keys()) if (!path.includes(`{${k}}`)) params.delete(`query ${k}`);

    if (old) {
      const consumes: string[] = op.consumes ?? main.consumes ?? [];
      if (Object.keys(form.properties).length) {
        body = shapes.from(form);
        type = consumes.find((c) => /form/.test(c)) ?? (Object.values(form.properties).some((p: any) => p.type === "file") ? "multipart/form-data" : "application/x-www-form-urlencoded");
      } else if (body && consumes.length && !consumes.some((c) => /json|\*\/\*/.test(c))) type = consumes[0];
    } else if (op.requestBody) {
      const request = follow(op.requestBody);
      if (!request) throw new Error("the body points at nothing");
      const found = media(request.content);
      if (found) { body = shapes.from(found[1]?.schema); if (found[0] !== "application/json" && found[0] !== "*/*") type = found[0]; }
    }

    const replies = isObject(op.responses) ? op.responses : {};
    const code = Object.keys(replies).filter((c) => /^2(\d\d|XX)$/i.test(c)).sort()[0] ?? ("default" in replies ? "default" : undefined);
    // The first 2xx that says something; 200 without words before 202 with them would lose the answer.
    let result: Stored | undefined;
    for (const c of [...Object.keys(replies).filter((c) => /^2(\d\d|XX)$/i.test(c)).sort(), ...(code === "default" ? ["default"] : [])]) {
      const reply = follow(replies[c]);
      if (!isObject(reply)) continue;
      const schema = old ? reply.schema : media(reply.content)?.[1]?.schema;
      if (schema !== undefined) { result = shapes.from(schema); break; }
    }
    if (result?.type === "any" && !result.ref) result = undefined;

    let scopes = fromSecurity(op.security ?? main.security, oauth);
    if (!scopes.length) scopes = fromExtensions(op);
    if (!scopes.length) scopes = fromWords(op.description);
    const tags = (Array.isArray(op.tags) ? op.tags : []).filter((t: unknown): t is string => typeof t === "string" && t.length > 1 && t.length < 60).slice(0, 2);
    const list = [...params.values()].sort((a, b) => Number(b.required) - Number(a.required));
    const pages = verb === "get" || verb === "post" ? pagesFrom(list, topFields(result, shapes.named)) : undefined;
    const at = server(op.servers) ?? server(item.servers) ?? rootServer;
    return {
      name: typeof op.operationId === "string" ? op.operationId : "", protocol: "rest", method: verb.toUpperCase(), path, ...(at ?? {}),
      ...(/^(action|function)$/.test(String(op["x-ms-docs-operation-type"] ?? "")) ? { acts: true as const } : {}),
      summary: plain(op.summary, 160), note: plain(op.description ?? op.summary, NOTE), params: list,
      ...(body ? { body } : {}), ...(type ? { media: type } : {}), ...(result ? { result } : {}),
      ...(tags.length ? { tags } : {}), ...(scopes.length ? { scopes } : {}), ...(pages ? { pages } : {}), ...(op.deprecated === true ? { deprecated: true as const } : {}),
    };
  }
}
