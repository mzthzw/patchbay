// One call as a node: n8n's own where it does the same thing, and otherwise its HTTP Request node with the platform's login,
// or with the small service that keeps each person's sign-in.
import type { Flow, Node } from "./draw.ts";
import type { Whole } from "../types.ts";
import type { Made } from "../tool.ts";
import type { Operation } from "../../catalogue/types.ts";
import type { PlatformUse } from "../../blueprint/types.ts";
import { speaks } from "../service/write.ts";
import { loginOf } from "./logins.ts";

export type Logins = "service" | "n8n" | "one";
export interface Ways { logins: Logins; /** Where the settings and the person are, in the workflow the node stands in. */ about: string }
/** What a node needs besides its place. `back`: how its answer becomes the platform's own, as code over the item `x`. */
export interface AsNode { kind: string; name: string; parameters: Record<string, unknown>; credentials?: Node["credentials"]; own: boolean; back?: string }
type OneCall = Pick<Made, "op" | "use" | "url" | "how">;

const nameOf = (u: PlatformUse) => u.alias ?? u.id;
const names = (how: Record<string, unknown>) => Object.keys({ ...(how.path as object ?? {}), ...(how.query as object ?? {}) }).concat((how.body as string[]) ?? []);
export const SERVICE = "Sign-in service";
export const loginName = (whole: Whole, use: PlatformUse) => `${whole.platforms[use.id]!.name}${use.alias ? ` (${use.alias})` : ""}`;
export const throughService = (whole: Whole, use: PlatformUse, logins: Logins) => (use.as === "person" && logins === "service") || speaks(whole, use) || !loginOf(use, whole.platforms[use.id]!).type;

/** Calls that n8n's own nodes make in the same way, each seen to by a run: `takes` is every field they pass on. */
const OWN: Record<string, { takes: string[]; op?: (v: (field: string) => string) => Record<string, unknown>; kind: string; back?: string }> = {
  "slack.chat.post-message": { kind: "slack", takes: ["channel", "text"], op: (v) => ({ select: "channel", channelId: { __rl: true, mode: "id", value: v("channel") }, text: v("text"), otherOptions: { includeLinkToWorkflow: false } }), back: "({ ok: x.ok ?? true, channel: x.channel, ts: x.message_timestamp ?? x.ts, message: x.message })" },
};

export function asNode(whole: Whole, c: OneCall, ways: Ways): AsNode {
  const platform = whole.platforms[c.use.id]!, login = loginOf(c.use, platform), service = throughService(whole, c.use, ways.logins), name = `${loginName(whole, c.use)}: ${c.op.title}`.slice(0, 100);
  const own = OWN[c.op.id];
  // A key by which the platform knows a second sending goes with a request only.
  if (own && !c.how.repeat && !service && login.own && names(c.how).every((n) => own.takes.includes(n)) && !c.how.open) {
    return { kind: own.kind, name, own: true, parameters: { ...(login.type.includes("OAuth2") ? { authentication: "oAuth2" } : {}), ...own.op!((f) => `={{ $json.body.${f} }}`) }, credentials: { [login.type]: { id: null, name: loginName(whole, c.use) } }, ...(own.back ? { back: own.back } : {}) };
  }
  const named = service && speaks(whole, c.use) ? c.op.id : undefined, heads = !!named || !!c.how.target || !!(c.how.headers as string[] | undefined)?.length || !!(c.how.repeat as { header?: string } | undefined)?.header, person = `$json.headers`;
  const fill = (s: string) => s.replace(/\{\+?([^{}]+)\}/g, (_, n: string) => (n in ((c.how.path as object) ?? {}) ? `{{ $json.path[${JSON.stringify(n)}] }}`.replace(/\["([A-Za-z_]\w*)"\]/, ".$1") : c.use.where?.[n] ?? `{{ ${ways.about}.setting.${settingOf(c.use, n)} }}`));
  const path = service ? `{{ ${ways.about}.setting.sign_in_service }}/${nameOf(c.use)}${fill(c.url.replace(/^https?:\/\/[^/]+/, ""))}` : fill(c.url);
  const who = `encodeURIComponent(JSON.stringify({ id: ${ways.about}.person?.id, name: ${ways.about}.person?.name, email: ${ways.about}.person?.email }))`, headers = `JSON.stringify(${service ? `{ ...${person}, "x-person": ${who}${named ? `, "x-write": ${JSON.stringify(named)}` : ""} }` : person})`;
  return {
    kind: "httpRequest", name, own: false,
    parameters: {
      method: c.op.call.method, url: `=${path}${c.how.query ? "{{ $json.query }}" : ""}`,
      ...(service ? { authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth" } : login.own ? { authentication: "predefinedCredentialType", nodeCredentialType: login.type } : { authentication: "genericCredentialType", genericAuthType: login.type }),
      ...(heads ? { sendHeaders: true, specifyHeaders: "json", jsonHeaders: `={{ ${headers} }}` } : service ? { sendHeaders: true, specifyHeaders: "keypair", headerParameters: { parameters: [{ name: "x-person", value: `={{ ${who} }}` }] } } : {}),
      // A file or a plain text goes to the service as JSON too, and n8n's own JSON field takes only what stands between brackets.
      ...(!c.how.body ? {} : named && c.op.body?.type !== "object" ? { sendBody: true, contentType: "raw", rawContentType: "application/json", body: "={{ JSON.stringify($json.body ?? null) }}" } : c.how.media ? { sendBody: true, contentType: "raw", rawContentType: c.how.media, body: "={{ $json.body }}" } : { sendBody: true, contentType: "json", specifyBody: "json", jsonBody: "={{ $json.body }}" }),
      options: { response: { response: { fullResponse: true, neverError: true } } },
    },
    credentials: service ? { httpHeaderAuth: { id: null, name: SERVICE } } : { [login.type]: { id: null, name: loginName(whole, c.use) } },
  };
}
/** A blank in a platform's address that nobody has filled in yet is a setting. */
export const settingOf = (use: PlatformUse, blank: string) => `${nameOf(use)}_${blank}`.replace(/\W+/g, "_");

export function addCall(flow: Flow, whole: Whole, c: OneCall, ways: Ways, at: [number, number], says?: string, name?: string): { name: string; back?: string } {
  const n = asNode(whole, c, ways);
  return { name: flow.add(name ?? n.name, n.kind, n.parameters, at, { credentials: n.credentials!, onError: "continueRegularOutput", ...(says ? { notes: says, notesInFlow: true } : {}) }), ...(n.back ? { back: n.back } : {}) };
}
export type { Operation };
