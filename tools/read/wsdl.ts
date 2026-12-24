// WSDL 1.1 with the XML Schemas it holds or imports.
import { FIELD_NOTE, NOTE, plain, type Draft, type Fault, type Files, type Reading, type Stored } from "./kit.ts";
import { kid, kids, parseXml, qname, walk, type Node } from "./xml.ts";
import { words } from "../name.ts";

const XSD = "http://www.w3.org/2001/XMLSchema";
const WSDL = "http://schemas.xmlsoap.org/wsdl/";
const local = (q: string) => q.slice(q.indexOf("}") + 1);
const doc = (node: Node | undefined, most: number) => plain((kid(kid(node, "annotation"), "documentation") ?? kid(node, "documentation"))?.text, most);

function builtin(name: string): Stored {
  if (/^(decimal|double|float)$/.test(name)) return { type: "number" };
  if (/^(int|integer|long|short|byte|unsigned\w+|(non)?(positive|negative)Integer)$/.test(name)) return { type: "integer" };
  if (name === "boolean") return { type: "boolean" };
  if (/^any(Type|SimpleType)$/.test(name)) return { type: "any" };
  const format = { date: "date", dateTime: "date-time", time: "time", base64Binary: "byte", anyURI: "uri" }[name];
  return format ? { type: "string", format } : { type: "string" };
}

export interface Service {
  wsdl: Node;
  shapes: Record<string, Stored>;
  /** Shape of a named type or element, "{namespace}Name". */
  type(q: string): Stored;
  element(q: string): Stored;
  types: Map<string, Node>;
  /** The type a complex type extends, if any. */
  base(q: string): string | undefined;
  note(node: Node | undefined, most: number): string;
}

export function openWsdl(files: Files): Service {
  const types = new Map<string, Node>(), elements = new Map<string, Node>(), groups = new Map<string, Node>(), attributes = new Map<string, Node>();
  const wsdl = parseXml(files.text(files.main) ?? "");
  const seen = new Set<string>([files.main]);
  const parts: Node[] = [wsdl];

  const schema = (node: Node, url: string, space: string) => {
    const target = node.attrs.targetNamespace ?? space;
    for (const c of node.children) {
      const at = `{${target}}${c.attrs.name ?? ""}`;
      if (c.name === "complexType" || c.name === "simpleType") types.set(at, c);
      else if (c.name === "element") elements.set(at, c);
      else if (c.name === "group" || c.name === "attributeGroup") groups.set(at, c);
      else if (c.name === "attribute") attributes.set(at, c);
      else if ((c.name === "import" || c.name === "include" || c.name === "redefine") && c.attrs.schemaLocation) outside(c.attrs.schemaLocation, url, c.name === "include" ? target : "");
    }
  };
  const outside = (where: string, from: string, space: string) => {
    let url: string;
    try { url = new URL(where, from).href; } catch { return; }
    if (seen.has(url)) return;
    seen.add(url);
    const text = files.text(url);
    if (text === undefined) return;
    const node = parseXml(text);
    if (node.name === "schema") schema(node, url, space); else { parts.push(node); definitions(node, url); }
  };
  const definitions = (node: Node, url: string) => {
    for (const s of kids(kid(node, "types"), "schema")) schema(s, url, "");
    for (const i of kids(node, "import")) if (i.attrs.location) outside(i.attrs.location, url, "");
  };
  definitions(wsdl, files.main);
  for (const part of parts.slice(1)) wsdl.children.push(...part.children.filter((c) => c.space === WSDL && c.name !== "types"));

  const shapes: Record<string, Stored> = {};
  const names = new Map<string, string>();
  const nameOf = (q: string) => {
    let n = names.get(q);
    if (n === undefined) { n = local(q); const taken = new Set(names.values()); for (let i = 2; taken.has(n); i++) n = `${local(q)}~${i}`; names.set(q, n); }
    return n;
  };

  const type = (q: string): Stored => {
    if (q.startsWith(`{${XSD}}`)) return builtin(local(q));
    const node = types.get(q);
    if (!node) return { type: /^(string|int|integer|boolean|date|dateTime|decimal|double|float|long)$/.test(local(q)) ? builtin(local(q)).type : "any" };
    if (node.name === "simpleType") return simple(node);
    const name = nameOf(q);
    if (!(name in shapes)) { shapes[name] = { type: "object" }; shapes[name] = complex(node); const note = doc(node, FIELD_NOTE); if (note) shapes[name]!.note = note; }
    const shared = shapes[name]!;
    if (shared.type !== "object" && shared.type !== "array") { const { note: _, ...rest } = shared; return rest; }
    return { type: shared.type, ref: name };
  };
  const simple = (node: Node): Stored => {
    const limit = kid(node, "restriction");
    if (limit) {
      const base = limit.attrs.base ? type(qname(limit, limit.attrs.base)) : kid(limit, "simpleType") ? simple(kid(limit, "simpleType")!) : { type: "string" as const };
      const choices = kids(limit, "enumeration").map((e) => e.attrs.value ?? "").filter(Boolean);
      return choices.length ? { ...base, choices: choices.slice(0, 100), ...(choices.length > 100 ? { more: true as const } : {}) } : base;
    }
    const list = kid(node, "list");
    if (list) return { type: "array", items: list.attrs.itemType ? type(qname(list, list.attrs.itemType)) : { type: "string" } };
    return { type: "string" };
  };
  const complex = (node: Node): Stored => {
    const out: Stored = { type: "object" };
    const need: string[] = [];
    const put = (name: string, shape: Stored, required: boolean) => { (out.fields ??= {})[name] = shape; if (required) need.push(name); };
    const attribute = (a: Node) => {
      const real = a.attrs.ref ? attributes.get(qname(a, a.attrs.ref)) ?? a : a;
      const name = real.attrs.name ?? local(qname(a, a.attrs.ref ?? ""));
      if (!name || a.attrs.use === "prohibited") return;
      const shape = real.attrs.type ? type(qname(real, real.attrs.type)) : kid(real, "simpleType") ? simple(kid(real, "simpleType")!) : { type: "string" as const };
      const note = doc(a, FIELD_NOTE) || doc(real, FIELD_NOTE);
      put("@" + name, note ? { ...shape, note } : shape, a.attrs.use === "required");
    };
    const content = (n: Node, sure: boolean) => {
      for (const c of n.children) {
        if (c.name === "sequence" || c.name === "all") content(c, sure && c.attrs.minOccurs !== "0");
        else if (c.name === "choice") content(c, false);
        else if (c.name === "group" && c.attrs.ref) { const g = groups.get(qname(c, c.attrs.ref)); if (g) content(g, sure && c.attrs.minOccurs !== "0"); }
        else if (c.name === "attributeGroup" && c.attrs.ref) { const g = groups.get(qname(c, c.attrs.ref)); if (g) content(g, sure); }
        else if (c.name === "attribute") attribute(c);
        else if (c.name === "any") out.other = { type: "any" };
        else if (c.name === "element") {
          const name = c.attrs.name ?? local(qname(c, c.attrs.ref ?? ""));
          if (!name) continue;
          let shape = c.attrs.ref ? element(qname(c, c.attrs.ref)) : declared(c);
          const note = doc(c, FIELD_NOTE);
          if (note) shape = { ...shape, note };
          const many = c.attrs.maxOccurs !== undefined && c.attrs.maxOccurs !== "1" && c.attrs.maxOccurs !== "0";
          put(name, many ? { type: "array", items: shape } : shape, sure && c.attrs.minOccurs !== "0");
        } else if (c.name === "complexContent" || c.name === "simpleContent") {
          const how = kid(c, "extension") ?? kid(c, "restriction");
          if (!how) continue;
          const base = how.attrs.base ? qname(how, how.attrs.base) : "";
          const array = how.name === "restriction" ? [...walk(how)].find((x) => x.attrs["wsdl:arrayType"])  : undefined;
          if (array) { out.type = "array"; out.items = type(qname(array, array.attrs["wsdl:arrayType"]!.replace(/\[.*$/, ""))); continue; }
          const under = base ? type(base) : undefined;
          const laid = under?.ref ? shapes[under.ref] : under;
          if (c.name === "simpleContent") put("#text", under && !under.ref ? under : { type: "string" }, false);
          else if (laid && how.name === "extension") { for (const [k, v] of Object.entries(laid.fields ?? {})) put(k, v, laid.required?.includes(k) ?? false); if (laid.other) out.other = laid.other; }
          content(how, sure);
        }
      }
    };
    content(node, true);
    if (out.type === "array") { delete out.fields; return out; }
    if (need.length) out.required = [...new Set(need)];
    const keys = Object.keys(out.fields ?? {});
    return keys.length === 1 && keys[0] === "#text" ? { ...out.fields!["#text"]! } : out;
  };
  const declared = (node: Node): Stored => {
    if (node.attrs.type) return type(qname(node, node.attrs.type));
    const inner = kid(node, "complexType");
    if (inner) return complex(inner);
    const plainType = kid(node, "simpleType");
    return plainType ? simple(plainType) : { type: "any" };
  };
  const open = new Set<string>();
  const element = (q: string): Stored => {
    const node = elements.get(q);
    if (!node) return { type: "any" };
    if (node.attrs.type) return declared(node);
    // An element with its own nameless type is shared under its own name, so that loops end.
    const name = nameOf("{element}" + local(q));
    if (!(name in shapes)) { if (open.has(q)) return { type: "object", more: true }; open.add(q); shapes[name] = { type: "object" }; shapes[name] = declared(node); open.delete(q); }
    const shared = shapes[name]!;
    return shared.type === "object" || shared.type === "array" ? { type: shared.type, ref: name } : shared;
  };
  const base = (q: string) => { const how = kid(kid(types.get(q), "complexContent"), "extension"); return how?.attrs.base ? qname(how, how.attrs.base) : undefined; };
  return { wsdl, shapes, type, element, types, base, note: doc };
}

export function readWsdl(files: Files): Reading {
  const service = openWsdl(files);
  const { wsdl } = service;
  const space = wsdl.attrs.targetNamespace ?? "";
  const messages = new Map(kids(wsdl, "message").map((m) => [`{${space}}${m.attrs.name}`, m]));
  const find = <T>(map: Map<string, T>, q: string) => map.get(q) ?? [...map].find(([k]) => local(k) === local(q))?.[1];
  const bindings = kids(wsdl, "binding"), portTypes = kids(wsdl, "portType");
  const operations: Draft[] = [];
  const skipped: Fault[] = [];
  const done = new Set<string>();

  const shapeOf = (message: Node | undefined): { shape?: Stored; element?: string } => {
    const parts = kids(message, "part");
    const only = parts.length === 1 || parts[0]?.attrs.element ? parts.find((p) => p.attrs.element && !/header/i.test(p.attrs.name ?? "")) ?? parts.find((p) => p.attrs.element) : undefined;
    if (only) { const q = qname(only, only.attrs.element!); return { shape: service.element(q), element: q }; }
    if (!parts.length) return {};
    return { shape: { type: "object", fields: Object.fromEntries(parts.map((p) => [p.attrs.name ?? "", p.attrs.type ? service.type(qname(p, p.attrs.type)) : { type: "any" as const }])), required: parts.map((p) => p.attrs.name ?? "") } };
  };

  // SOAP bindings first and 1.1 before 1.2: a service that offers the same call in several ways is one call here.
  const ports = kids(wsdl, "service").flatMap((s) => kids(s, "port")).map((port) => {
    const address = port.children.find((c) => c.name === "address");
    const binding = bindings.find((b) => b.attrs.name === (port.attrs.binding ?? "").replace(/^.*:/, ""));
    const how = binding?.children.find((c) => c.name === "binding");
    return { address: address?.attrs.location ?? "", binding, soap: how ? (/soap12/.test(how.space) ? 1 : /soap/.test(how.space) ? 0 : 2) : 2 };
  }).sort((a, b) => a.soap - b.soap);
  const uses = ports.length ? ports : bindings.map((binding) => ({ address: "", binding, soap: 0 }));
  for (const { address, binding, soap } of uses) {
    if (!binding) { skipped.push({ where: address || "a port", why: "its binding is missing" }); continue; }
    if (soap === 2) { for (const o of kids(binding, "operation")) if (!done.has(o.attrs.name ?? "")) skipped.push({ where: `${binding.attrs.name}.${o.attrs.name}`, why: "offered over plain HTTP only" }); continue; }
    const port = portTypes.find((p) => p.attrs.name === (binding.attrs.type ?? "").replace(/^.*:/, ""));
    for (const bound of kids(binding, "operation")) {
      const name = bound.attrs.name ?? "";
      if (done.has(name)) continue;
      const op = kids(port, "operation").find((o) => o.attrs.name === name);
      const input = kid(op, "input");
      if (!op || !input) { skipped.push({ where: name || "a call with no name", why: "no port type or input" }); continue; }
      try {
        const asked = shapeOf(find(messages, qname(input, input.attrs.message ?? "")));
        const output = kid(op, "output");
        const answered = output ? shapeOf(find(messages, qname(output, output.attrs.message ?? ""))) : {};
        let path = "/", server: string | undefined;
        try { const url = new URL(address.replace(/^http:/, "https:")); path = decodeURIComponent(url.pathname) + url.search; server = url.origin; } catch { path = address || "/"; }
        const [verb, ...noun] = words(name);
        done.add(name);
        operations.push({
          name, protocol: "soap", method: "POST", path, ...(server ? { server } : {}), noun, verb: verb ?? "call",
          action: bound.children.find((c) => c.name === "operation")?.attrs.soapAction || name, element: asked.element ?? `{${space}}${name}`,
          summary: "", note: service.note(op, NOTE), params: [], media: soap === 1 ? "application/soap+xml" : "text/xml",
          ...(asked.shape ? { body: asked.shape } : {}), ...(answered.shape ? { result: answered.shape } : {}),
        });
      } catch (e) { skipped.push({ where: name, why: String((e as Error).message).slice(0, 160) }); }
    }
  }
  return { title: kid(wsdl, "service")?.attrs.name ?? wsdl.attrs.name, operations, shapes: service.shapes, skipped };
}
