// OData metadata, versions 2 to 4: each set of records gives a list, a get, a create, a change and a delete, unless the file rules one out.
import type { Param } from "../../src/catalogue/types.ts";
import { FIELD_NOTE, plain, type Draft, type Fault, type Files, type Reading, type Stored } from "./kit.ts";
import { kid, kids, parseXml, walk, type Node } from "./xml.ts";

const SCALAR: Record<string, Stored> = {
  Boolean: { type: "boolean" }, Decimal: { type: "number" }, Double: { type: "number" }, Single: { type: "number" }, Byte: { type: "integer" }, SByte: { type: "integer" }, Int16: { type: "integer" }, Int32: { type: "integer" }, Int64: { type: "integer" },
  Guid: { type: "string", format: "uuid" }, Date: { type: "string", format: "date" }, DateTime: { type: "string", format: "date-time" }, DateTimeOffset: { type: "string", format: "date-time" }, TimeOfDay: { type: "string", format: "time" }, Binary: { type: "string", format: "byte" }, Stream: { type: "string", format: "binary" },
};

export function readOdata(files: Files): Reading {
  const root = parseXml(files.text(files.main) ?? "");
  const schemas = [...walk(root)].filter((n) => n.name === "Schema");
  if (!schemas.length) throw new Error("not OData metadata");
  const old = !/^4/.test(root.attrs.Version ?? "");
  const v2 = /^[123]/.test(root.attrs.Version ?? "") && [...walk(root)].some((n) => n.name === "Schema" && /\/200[689]\//.test(n.space));
  const types = new Map<string, Node>(), notes = new Map<string, Node[]>();
  for (const s of schemas) {
    for (const c of s.children) {
      if (["EntityType", "ComplexType", "EnumType", "TypeDefinition"].includes(c.name)) for (const under of [s.attrs.Namespace, s.attrs.Alias]) if (under) types.set(`${under}.${c.attrs.Name}`, c);
      if (c.name === "Annotations") notes.set(c.attrs.Target ?? "", [...(notes.get(c.attrs.Target ?? "") ?? []), ...kids(c, "Annotation")]);
    }
  }
  const spaces = schemas.flatMap((s) => [s.attrs.Namespace, s.attrs.Alias]).filter((n): n is string => !!n);
  const same = (name: string, target: string) => target === name || spaces.some((s) => target === `${s}.${name}` || target.endsWith(`.${name}`));
  const said = (node: Node, term: RegExp, target?: string) => [...kids(node, "Annotation"), ...(target ? [...notes].filter(([t]) => same(target, t)).flatMap(([, a]) => a) : [])].find((a) => term.test(a.attrs.Term ?? ""));
  const words = (node: Node, most: number, target?: string) => plain(said(node, /Core\.(V1\.)?(Long)?Description$/, target)?.attrs.String ?? kid(kid(node, "Documentation"), "Summary")?.text ?? node.attrs["sap:quickinfo"] ?? node.attrs["sap:label"], most);
  const barred = (node: Node, target: string, kind: string, flag: string) => {
    const limits = said(node, new RegExp(`Capabilities\\.(V1\\.)?${kind}Restrictions$`), target);
    return !!limits && [...walk(limits)].some((n) => n.attrs.Property === flag && (n.attrs.Bool === "false" || kid(n, "Bool")?.text.trim() === "false"));
  };

  const shapes: Record<string, Stored> = {};
  const shape = (name: string): Stored => {
    const many = /^Collection\((.+)\)$/.exec(name);
    if (many) return { type: "array", items: shape(many[1]!) };
    if (name.startsWith("Edm.")) return SCALAR[name.slice(4)] ?? { type: "string" };
    const node = types.get(name);
    if (!node) return { type: "any" };
    if (node.name === "EnumType") return { type: "string", choices: kids(node, "Member").map((m) => m.attrs.Name ?? "").slice(0, 100) };
    if (node.name === "TypeDefinition") return shape(node.attrs.UnderlyingType ?? "Edm.String");
    const key = name.slice(name.lastIndexOf(".") + 1);
    if (!(key in shapes)) {
      shapes[key] = { type: "object" };
      const fields: Record<string, Stored> = {}, need: string[] = [];
      const base = node.attrs.BaseType ? shape(node.attrs.BaseType) : undefined;
      if (base?.ref) { Object.assign(fields, shapes[base.ref]?.fields); need.push(...(shapes[base.ref]?.required ?? [])); }
      for (const p of kids(node, "Property")) {
        const one = { ...shape(p.attrs.Type ?? "Edm.String") };
        const note = words(p, FIELD_NOTE, `${key}/${p.attrs.Name}`);
        if (note) one.note = note;
        const fixed = p.attrs["sap:creatable"] === "false" && p.attrs["sap:updatable"] === "false";
        if (fixed || said(p, /Core\.(V1\.)?Computed$/)) one.readOnly = true;
        fields[p.attrs.Name ?? ""] = one;
        if (p.attrs.Nullable === "false" && !one.readOnly && p.attrs.DefaultValue === undefined) need.push(p.attrs.Name ?? "");
      }
      shapes[key] = { type: "object", ...(Object.keys(fields).length ? { fields } : {}), ...(need.length ? { required: need } : {}) };
    }
    return { type: "object", ref: key };
  };
  const keyOf = (type: string): { name: string; text: boolean; type: string }[] => {
    for (let node = types.get(type); node; node = types.get(node.attrs.BaseType ?? "")) {
      const refs = kids(kid(node, "Key"), "PropertyRef");
      if (refs.length) return refs.map((r) => { const t = kids(node, "Property").find((p) => p.attrs.Name === r.attrs.Name)?.attrs.Type ?? "Edm.String"; return { name: r.attrs.Name ?? "id", text: t === "Edm.String", type: shape(t).format ?? shape(t).type }; });
    }
    return [];
  };
  const linksOf = (type: string): string[] => { const node = types.get(type); return node ? [...(node.attrs.BaseType ? linksOf(node.attrs.BaseType) : []), ...kids(node, "NavigationProperty").map((n) => n.attrs.Name ?? "")] : []; };

  const operations: Draft[] = [];
  const skipped: Fault[] = [];
  const param = (name: string, type: string, note?: string, choices?: string[]): Param => ({ name, in: "query", required: false, type, ...(note ? { note } : {}), ...(choices?.length ? { choices: choices.slice(0, 60) } : {}) });
  const add = (d: Omit<Draft, "protocol" | "summary" | "params"> & { params?: Param[] }) => operations.push({ protocol: "rest", summary: "", params: [], ...d });

  const sets: { name: string; type: string; path: string; keys: Param[] }[] = [];
  for (const box of schemas.flatMap((s) => kids(s, "EntityContainer"))) {
    for (const set of kids(box, "EntitySet")) {
      const name = set.attrs.Name ?? "", type = set.attrs.EntityType ?? "";
      if (!types.has(type)) { skipped.push({ where: name, why: `its record type ${type || "is not given"} is not in the file` }); continue; }
      const target = `${box.attrs.Name}/${name}`;
      const keys = keyOf(type), record = shape(type), links = linksOf(type), note = words(set, 300, target) || words(types.get(type)!, 300);
      const blank = (k: { name: string; text: boolean }) => (k.text ? `'{${k.name}}'` : `{${k.name}}`);
      const path = `/${name}(${keys.length === 1 ? blank(keys[0]!) : keys.map((k) => `${k.name}=${blank(k)}`).join(",")})`;
      const keyParams: Param[] = keys.map((k) => ({ name: k.name, in: "path", required: true, type: k.type }));
      const expand = links.length ? [param("$expand", "string", "Linked records to bring along", links)] : [];
      const can = (flag: string, kind: string, prop: string) => set.attrs[`sap:${flag}`] !== "false" && !barred(set, target, kind, prop);
      const common = { path, noun: [name], note };
      const listed = (of: Stored): Stored => ({ type: "object", fields: { [v2 ? "d" : "value"]: v2 ? { type: "object", fields: { results: { type: "array", items: of } } } : { type: "array", items: of } } });
      if (can("readable", "Read", "Readable")) add({ ...common, name: `list ${name}`, verb: "list", method: "GET", path: `/${name}`, effect: "read", params: [param("$filter", "string", "Which records, e.g. Name eq 'x'"), param("$select", "string", "Fields to answer with"), ...expand, param("$orderby", "string"), param("$top", "integer"), param("$skip", "integer")], result: listed(record), pages: { how: "offset", ask: "$skip", size: "$top", ...(v2 ? {} : { next: "@odata.nextLink" }) } });
      if (keys.length && can("readable", "Read", "Readable")) add({ ...common, name: `get ${name}`, verb: "get", method: "GET", effect: "read", params: [...keyParams, param("$select", "string", "Fields to answer with"), ...expand], result: record });
      if (can("creatable", "Insert", "Insertable")) add({ ...common, name: `create ${name}`, verb: "create", method: "POST", path: `/${name}`, body: record, result: record });
      if (keys.length && can("updatable", "Update", "Updatable")) add({ ...common, name: `update ${name}`, verb: "update", method: old ? "MERGE" : "PATCH", params: keyParams, body: record });
      if (keys.length && can("deletable", "Delete", "Deletable")) add({ ...common, name: `delete ${name}`, verb: "delete", method: "DELETE", params: keyParams });
      if (keys.length) sets.push({ name, type, path, keys: keyParams });
    }
    for (const f of [...kids(box, "FunctionImport"), ...kids(box, "ActionImport")]) {
      const real = schemas.flatMap((s) => [...kids(s, "Function"), ...kids(s, "Action")]).find((x) => x.attrs.Name === (f.attrs.Function ?? f.attrs.Action ?? "").replace(/^.*\./, "")) ?? f;
      call(real, `/${f.attrs.Name}`, [], f.attrs.Name ?? "", f.name === "ActionImport" || (f.attrs["m:HttpMethod"] ?? "GET") !== "GET", undefined, f.attrs["m:HttpMethod"]);
    }
  }
  for (const s of schemas) for (const f of [...kids(s, "Function"), ...kids(s, "Action")]) {
    if (f.attrs.IsBound !== "true") continue;
    const on = kids(f, "Parameter")[0]?.attrs.Type ?? "";
    const many = /^Collection\((.+)\)$/.exec(on);
    const home = sets.find((x) => x.type === (many?.[1] ?? on));
    if (!home) { skipped.push({ where: `${s.attrs.Namespace}.${f.attrs.Name}`, why: `nothing in the service holds ${on || "its record"}` }); continue; }
    call(f, `${many ? `/${home.name}` : home.path}/${s.attrs.Namespace}.${f.attrs.Name}`, many ? [] : home.keys, f.attrs.Name ?? "", f.name === "Action", home.name);
  }
  function call(f: Node, path: string, keys: Param[], name: string, writes: boolean, on: string | undefined, method = writes ? "POST" : "GET") {
    const own = kids(f, "Parameter").slice(f.attrs.IsBound === "true" ? 1 : 0);
    const answer = kid(f, "ReturnType")?.attrs.Type ?? f.attrs.ReturnType;
    const note = words(f, 300, name);
    const inPath = f.name === "Function" && !old;
    const params: Param[] = own.map((p) => { const t = shape(p.attrs.Type ?? "Edm.String"); return { name: p.attrs.Name ?? "", in: inPath ? "path" as const : "query" as const, required: inPath || p.attrs.Nullable === "false", type: t.format ?? t.type, ...(t.choices ? { choices: t.choices } : {}) }; });
    const asBody = f.name === "Action" && own.length > 0;
    add({
      name, verb: name, noun: on ? [on] : [], method, note, ...(writes ? {} : { effect: "read" as const }),
      path: inPath && own.length ? `${path}(${own.map((p) => `${p.attrs.Name}=${p.attrs.Type === "Edm.String" ? `'{${p.attrs.Name}}'` : `{${p.attrs.Name}}`}`).join(",")})` : path,
      params: [...keys, ...(asBody ? [] : params)],
      ...(asBody ? { body: { type: "object" as const, fields: Object.fromEntries(own.map((p) => [p.attrs.Name ?? "", shape(p.attrs.Type ?? "Edm.String")])), required: own.filter((p) => p.attrs.Nullable === "false").map((p) => p.attrs.Name ?? "") } } : {}),
      ...(answer ? { result: shape(answer) } : {}),
    });
  }
  return { title: schemas[0]?.attrs.Namespace, version: root.attrs.Version, operations, shapes, skipped };
}
