// Small made-up descriptions of made-up companies, one of each kind, and what the tests share.
import { make } from "../../tools/compile.ts";
import { read } from "../../tools/read/index.ts";
import type { Files, Reading } from "../../tools/read/kit.ts";
import type { Platform, Source } from "../../src/catalogue/types.ts";
import type { KeptOperation } from "../../src/catalogue/store.ts";

export const platform = (more: Partial<Platform> = {}): Platform => ({
  id: "acorn", name: "Acorn", vendor: "Acorn", category: "CRM and sales", does: "Customers and orders", site: "https://acorn.example", host: "https://api.acorn-crm.com", blanks: [], auth: [], ...more,
});
export const source = (kind: Source["kind"], more: Partial<Source> = {}): Source => ({
  id: "acorn", platform: "acorn", api: "", name: "Acorn API", kind, url: "https://files.acorn-crm.com/api", docs: "https://acorn.example/docs", licence: "MIT", redistribute: true, ...more,
});
export const files = (main: string, others: Record<string, string> = {}, url = "https://files.acorn-crm.com/api"): Files => ({ main: url, text: (u) => (u === url ? main : others[u]) });

export const reading = (kind: Source["kind"], text: string | object, more: Partial<Source> = {}, others: Record<string, string> = {}): Reading =>
  read(files(typeof text === "string" ? text : JSON.stringify(text), others), source(kind, more));
/** Read, named and marked, as the compile step does it. */
export function compiled(kind: Source["kind"], text: string | object, more: Partial<Source> = {}, of: Partial<Platform> = {}, others: Record<string, string> = {}) {
  const s = source(kind, more), made = make(platform(of), [{ source: s, reading: reading(kind, text, more, others) }], "shippable");
  const by = new Map(made.operations.map((o) => [o.id, o]));
  return { ...made, by, ids: made.operations.map((o) => o.id), get: (id: string): KeptOperation => { const o = by.get(id); if (!o) throw new Error(`no ${id} in ${[...by.keys()].join(", ")}`); return o; } };
}

const ok = { 200: { description: "ok", content: { "application/json": { schema: { $ref: "#/components/schemas/Contact" } } } } };
export const OPENAPI = {
  openapi: "3.1.0", info: { title: "Acorn", version: "4" }, servers: [{ url: "https://api.acorn-crm.com/v4" }],
  tags: [{ name: "Contacts" }],
  components: {
    parameters: { Limit: { name: "limit", in: "query", schema: { type: "integer" } } },
    securitySchemes: { oauth: { type: "oauth2", flows: { authorizationCode: { scopes: {} } } }, key: { type: "apiKey", in: "header", name: "X-Key" } },
    schemas: {
      Contact: { type: "object", required: ["email"], properties: { id: { type: "string", readOnly: true }, email: { type: "string", description: "Where to write. See [the guide](https://x.example) for sys\\_id." }, company: { $ref: "#/components/schemas/Company" }, stage: { type: ["string", "null"], enum: ["lead", "won"] } } },
      Company: { type: "object", properties: { name: { type: "string" }, parent: { $ref: "#/components/schemas/Company" } } },
    },
  },
  paths: {
    "/contacts": {
      get: { operationId: "listContacts", tags: ["Contacts"], summary: "List contacts", security: [{ oauth: ["contacts.write"] }, { oauth: ["contacts.read"] }], parameters: [{ $ref: "#/components/parameters/Limit" }, { name: "after", in: "query", schema: { type: "string" } }, { name: "ids", in: "query", explode: false, style: "form", schema: { type: "array", items: { type: "string" } } }, { name: "tags", in: "query", schema: { type: "array", items: { type: "string" } } }, { name: "owners", in: "query", description: "Comma separated list of owners", schema: { type: "array", items: { type: "string" } } }], responses: ok },
      post: { operationId: "createContact", summary: "Create a contact", security: [{ oauth: ["contacts.write", "files.read"] }], requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Contact" } } } }, responses: ok },
    },
    "/contacts/{contactId}": {
      parameters: [{ name: "contactId", in: "path", required: true, schema: { type: "string" } }],
      get: { operationId: "getContact", responses: ok },
      delete: { operationId: "deleteContact", responses: { 204: { description: "gone" } } },
    },
    "/contacts/search": { post: { operationId: "searchContacts", summary: "Search contacts", requestBody: { content: { "application/json": { schema: { type: "object", properties: { query: { type: "string" } } } } } }, responses: ok } },
    "/contacts/{contactId}/merge": { post: { operationId: "mergeContact", summary: "Merge two contacts", deprecated: true, parameters: [{ name: "contactId", in: "path", required: true, schema: { type: "string" } }], responses: ok } },
    "/broken": { get: "not an operation" },
  },
};

export const SWAGGER = `
swagger: "2.0"
info: { title: Acorn, version: "1" }
host: api.acorn-crm.com
basePath: /v1
schemes: [https]
paths:
  /orders:
    get:
      operationId: orders.list
      parameters:
        - { name: ids, in: query, type: array, items: { type: string }, collectionFormat: multi }
        - { name: states, in: query, type: array, items: { type: string } }
        - { name: page, in: query, type: integer }
      responses: { 200: { description: ok, schema: { type: array, items: { $ref: "#/definitions/Order" } } } }
    post:
      operationId: orders.create
      parameters:
        - { name: order, in: body, required: true, schema: { $ref: "#/definitions/Order" } }
      responses: { 201: { description: ok, schema: { $ref: "#/definitions/Order" } } }
  /orders/{id}/files:
    post:
      operationId: orders.attach
      consumes: [multipart/form-data]
      parameters:
        - { name: id, in: path, required: true, type: string }
        - { name: file, in: formData, required: true, type: file }
      responses: { 200: { description: ok } }
definitions:
  Order: { type: object, required: [total], properties: { id: { type: string }, total: { type: number } } }
`;

export const DISCOVERY = {
  discoveryVersion: "v1", name: "acorn", version: "v2", rootUrl: "https://api.acorn-crm.com/", servicePath: "acorn/v2/",
  schemas: { Note: { id: "Note", type: "object", properties: { id: { type: "string" }, text: { type: "string", description: "What it says" } } }, NoteList: { id: "NoteList", type: "object", properties: { items: { type: "array", items: { $ref: "Note" } }, nextPageToken: { type: "string" } } } },
  parameters: { fields: { type: "string", location: "query" } },
  resources: { notes: { methods: {
    list: { id: "acorn.notes.list", path: "notes", httpMethod: "GET", description: "Lists notes.", parameters: { pageToken: { type: "string", location: "query" }, maxResults: { type: "integer", location: "query" } }, response: { $ref: "NoteList" }, scopes: ["https://auth.acorn-crm.com/notes", "https://auth.acorn-crm.com/notes.readonly"] },
    insert: { id: "acorn.notes.insert", path: "notes", httpMethod: "POST", description: "Creates a note.", request: { $ref: "Note" }, response: { $ref: "Note" }, scopes: ["https://auth.acorn-crm.com/notes"] },
  } } },
};

export const WSDL = `<?xml version="1.0"?>
<wsdl:definitions xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/" xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:a="urn:acorn" targetNamespace="urn:acorn" name="Leave">
  <wsdl:types><xs:schema targetNamespace="urn:acorn" elementFormDefault="qualified">
    <xs:element name="Request_Leave" type="a:LeaveType"/>
    <xs:element name="Request_Leave_Response"><xs:complexType><xs:sequence><xs:element name="Leave_ID" type="xs:string"/></xs:sequence></xs:complexType></xs:element>
    <xs:element name="Get_Leave"><xs:complexType><xs:sequence><xs:element name="Leave_ID" type="xs:string"/></xs:sequence></xs:complexType></xs:element>
    <xs:element name="Get_Leave_Response" type="a:LeaveType"/>
    <xs:simpleType name="Kind"><xs:restriction base="xs:string"><xs:enumeration value="Holiday"/><xs:enumeration value="Sick"/></xs:restriction></xs:simpleType>
    <xs:complexType name="LeaveType"><xs:sequence>
      <xs:element name="Worker_ID" type="xs:string"><xs:annotation><xs:documentation>The person who is away</xs:documentation></xs:annotation></xs:element>
      <xs:element name="Kind" type="a:Kind" minOccurs="0"/>
      <xs:element name="Day" type="xs:date" maxOccurs="unbounded"/>
    </xs:sequence></xs:complexType>
  </xs:schema></wsdl:types>
  <wsdl:message name="AskIn"><wsdl:part name="body" element="a:Request_Leave"/></wsdl:message><wsdl:message name="AskOut"><wsdl:part name="body" element="a:Request_Leave_Response"/></wsdl:message>
  <wsdl:message name="GetIn"><wsdl:part name="body" element="a:Get_Leave"/></wsdl:message><wsdl:message name="GetOut"><wsdl:part name="body" element="a:Get_Leave_Response"/></wsdl:message>
  <wsdl:portType name="LeavePort">
    <wsdl:operation name="Request_Leave"><wsdl:documentation>Asks for time away.</wsdl:documentation><wsdl:input message="a:AskIn"/><wsdl:output message="a:AskOut"/></wsdl:operation>
    <wsdl:operation name="Get_Leave"><wsdl:input message="a:GetIn"/><wsdl:output message="a:GetOut"/></wsdl:operation>
  </wsdl:portType>
  <wsdl:binding name="LeaveBinding" type="a:LeavePort"><soap:binding style="document" transport="http://schemas.xmlsoap.org/soap/http"/>
    <wsdl:operation name="Request_Leave"><soap:operation soapAction="urn:acorn/ask"/><wsdl:input><soap:body use="literal"/></wsdl:input><wsdl:output><soap:body use="literal"/></wsdl:output></wsdl:operation>
    <wsdl:operation name="Get_Leave"><soap:operation soapAction=""/><wsdl:input><soap:body use="literal"/></wsdl:input><wsdl:output><soap:body use="literal"/></wsdl:output></wsdl:operation>
  </wsdl:binding>
  <wsdl:service name="LeaveService"><wsdl:port name="Leave" binding="a:LeaveBinding"><soap:address location="https://api.acorn-crm.com/soap/Leave"/></wsdl:port></wsdl:service>
</wsdl:definitions>`;

export const GRAPHQL = `
"""A person we sell to"""
type Contact { id: ID! email: String! company: Company tags: [String!]! }
type Company { id: ID! name: String contacts(first: Int): [Contact!]! }
input ContactInput { email: String! "What they are called" name: String stage: Stage = LEAD }
enum Stage { LEAD WON }
type Query { contact(id: ID!): Contact contacts(first: Int, after: String): ContactConnection! }
type ContactConnection { nodes: [Contact!]! pageInfo: PageInfo! }
type PageInfo { endCursor: String hasNextPage: Boolean! }
type Mutation { "Creates a contact" contactCreate(input: ContactInput!): Contact contactDelete(id: ID!): Boolean @deprecated(reason: "old") }
`;

export const ODATA = `<?xml version="1.0"?>
<edmx:Edmx Version="4.0" xmlns:edmx="http://docs.oasis-open.org/odata/ns/edmx"><edmx:DataServices><Schema Namespace="Acorn" xmlns="http://docs.oasis-open.org/odata/ns/edm">
  <EntityType Name="Parcel"><Key><PropertyRef Name="Id"/></Key><Property Name="Id" Type="Edm.Guid" Nullable="false"/><Property Name="Weight" Type="Edm.Decimal"/><NavigationProperty Name="Driver" Type="Acorn.Driver"/></EntityType>
  <EntityType Name="Driver"><Key><PropertyRef Name="Id"/></Key><Property Name="Id" Type="Edm.Int32" Nullable="false"/><Property Name="Name" Type="Edm.String"/></EntityType>
  <Action Name="Deliver" IsBound="true"><Parameter Name="parcel" Type="Acorn.Parcel"/><Parameter Name="At" Type="Edm.DateTimeOffset"/></Action>
  <EntityContainer Name="Container"><EntitySet Name="Parcels" EntityType="Acorn.Parcel"/><EntitySet Name="Drivers" EntityType="Acorn.Driver"/></EntityContainer>
</Schema></edmx:DataServices></edmx:Edmx>`;

export const SMITHY = {
  smithy: "2.0", shapes: {
    "acorn#Store": { type: "service", version: "2026", operations: [{ target: "acorn#ListBoxes" }, { target: "acorn#DeleteBox" }], traits: { "aws.protocols#restJson1": {}, "smithy.api#title": "Acorn Store" } },
    "acorn#ListBoxes": { type: "operation", input: { target: "acorn#ListBoxesIn" }, output: { target: "acorn#ListBoxesOut" }, traits: { "smithy.api#http": { method: "GET", uri: "/boxes" }, "smithy.api#documentation": "<p>Lists your boxes.</p>", "smithy.api#readonly": {} } },
    "acorn#ListBoxesIn": { type: "structure", members: { nextToken: { target: "smithy.api#String", traits: { "smithy.api#httpQuery": "next-token" } }, maxResults: { target: "smithy.api#Integer", traits: { "smithy.api#httpQuery": "max" } } } },
    "acorn#ListBoxesOut": { type: "structure", members: { boxes: { target: "acorn#Boxes" }, nextToken: { target: "smithy.api#String" } } },
    "acorn#Boxes": { type: "list", member: { target: "acorn#Box" } },
    "acorn#Box": { type: "structure", members: { name: { target: "smithy.api#String", traits: { "smithy.api#required": {} } } } },
    "acorn#DeleteBox": { type: "operation", input: { target: "acorn#DeleteBoxIn" }, traits: { "smithy.api#http": { method: "DELETE", uri: "/boxes/{name}" } } },
    "acorn#DeleteBoxIn": { type: "structure", members: { name: { target: "smithy.api#String", traits: { "smithy.api#required": {}, "smithy.api#httpLabel": {} } } } },
  },
};

export const POSTMAN = {
  info: { name: "Acorn", _postman_id: "1", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
  variable: [{ key: "baseUrl", value: "https://api.acorn-crm.com" }],
  item: [{ name: "Deals", item: [
    { name: "Create deal", request: { method: "POST", url: { raw: "{{baseUrl}}/v1/deals", host: ["{{baseUrl}}"], path: ["v1", "deals"] }, body: { mode: "raw", raw: '{ "name": "Big one", "value": 100, "open": true }' } } },
    { name: "Get deal", request: { method: "GET", url: { raw: "{{baseUrl}}/v1/deals/:dealId?expand=owner", host: ["{{baseUrl}}"], path: ["v1", "deals", ":dealId"], query: [{ key: "expand", value: "owner" }], variable: [{ key: "dealId", value: "12" }] } } },
  ] }],
};
