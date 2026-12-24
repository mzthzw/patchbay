// The real model, through whichever service the blueprint names. The same request is built for all of them; what one of them
// lacks is left out here and nowhere else.
import type { Abilities, Blueprint, Model } from "../blueprint/types.ts";
import { asked, through } from "../blueprint/abilities.ts";
import { ModelError, schemaOf, type Answered, type Ask, type Block, type Message, type ModelPort } from "./model.ts";

type Through = Exclude<Model["through"], "host">;
export interface Keys {
  /** Absent: whatever the service's own kit finds in the environment. */
  key?: string;
  /** Another address, for a gateway of one's own and for tests. */
  base?: string;
  project?: string; region?: string; resource?: string;
}

const KIT: Record<Through, string> = { anthropic: "@anthropic-ai/sdk", bedrock: "@anthropic-ai/bedrock-sdk", vertex: "@anthropic-ai/vertex-sdk", foundry: "@anthropic-ai/foundry-sdk" };
/** Its id on that service. */
export const idThrough = (id: string, t: Through) => (t === "bedrock" && !id.includes("anthropic.") ? `global.anthropic.${id}` : id);
/** Models whose refusals can be tried again by another one. */
const AGAIN = /claude-(opus|sonnet|fable|mythos)-[5-9]/, SECOND = ["claude-opus-5", "claude-opus-4-8"];
const BETA = "server-side-fallback-2026-07-01";

async function kit(name: string): Promise<any> {
  try { return await import(name); } catch (e) { if ((e as { code?: string }).code === "ERR_MODULE_NOT_FOUND") throw new ModelError(`The kit ${name} is not installed.`, `npm install ${name}`); throw e; }
}

export async function claude(b: Pick<Blueprint, "model" | "host">, keys: Keys = {}): Promise<ModelPort> {
  const t = through(b), sdk = await kit("@anthropic-ai/sdk"), own = t === "anthropic";
  // Where the service itself cannot hand a refused request to another model, the kit does it on this side.
  const more = { maxRetries: 4, ...(keys.base ? { baseURL: keys.base } : {}), ...(!own && AGAIN.test(b.model.id) ? { middleware: [sdk.betaRefusalFallbackMiddleware(SECOND.map((m) => ({ model: idThrough(m, t) })))] } : {}) };
  let client: any;
  try {
    if (own) client = new sdk.default({ ...more, ...(keys.key ? { apiKey: keys.key } : {}) });
    else if (t === "bedrock") client = new (await kit(KIT.bedrock)).AnthropicBedrock({ ...more, ...(keys.region ? { awsRegion: keys.region } : {}), ...(keys.key ? { apiKey: keys.key } : {}) });
    else if (t === "vertex") client = new (await kit(KIT.vertex)).AnthropicVertex({ ...more, region: keys.region ?? "global", ...(keys.project ? { projectId: keys.project } : {}) });
    else client = new (await kit(KIT.foundry)).AnthropicFoundry({ ...more, ...(keys.resource ? { resource: keys.resource } : {}), ...(keys.key ? { apiKey: keys.key } : {}) });
  } catch (e) { if (e instanceof ModelError) throw e; throw new ModelError(`Claude could not be reached through ${NAME[t]}: ${(e as Error).message}`, NEXT[t]); }
  const states = new Map<string, unknown>();

  return {
    name: b.model.id,
    async turn(ask, say, signal) {
      const body = request(ask, t), options: Record<string, unknown> = { ...(signal ? { signal } : {}) };
      if (!own && AGAIN.test(ask.model.id)) { if (!states.has(ask.key)) states.set(ask.key, new sdk.BetaFallbackState()); options.fallbackState = states.get(ask.key); }
      for (let go = 0; ; go++) {
        let spoke = false;
        try {
          const stream = client.beta.messages.stream(body, options);
          stream.on("text", (s: string) => { spoke = true; say(s); });
          const m = await stream.finalMessage();
          const files = await made(client, m.content);
          return {
            content: mended(m.content.map(clean)), stop: m.stop_reason ?? "end_turn", model: m.model,
            used: { in: m.usage.input_tokens + (m.usage.cache_creation_input_tokens ?? 0), out: m.usage.output_tokens, cached: m.usage.cache_read_input_tokens ?? 0 },
            ...(m.stop_details ? { why: m.stop_details.explanation ?? m.stop_details.category ?? "no reason given" } : {}),
            ...(files.length ? { files } : {}), ...(m.container?.id ? { kept: { container: m.container.id } } : {}),
          } satisfies Answered;
        } catch (e) {
          if (signal?.aborted) throw e;
          // An answer that broke off on the way is asked for again, unless part of it has been seen.
          const broke = !(e instanceof sdk.APIError) || e instanceof sdk.APIConnectionError;
          if (broke && !spoke && go < 2) continue;
          throw told(e as Error & { status?: number }, t);
        }
      }
    },
  };
}

/** One request, as it is sent. */
export function request(ask: Ask, t: Through): Record<string, unknown> {
  const again = t === "anthropic" && AGAIN.test(ask.model.id), later = ask.tools.some((x) => x.later);
  const tools: unknown[] = ask.tools.map((x) => ({ name: x.name, description: x.description, input_schema: x.input_schema, eager_input_streaming: true, ...(x.later ? { defer_loading: true } : {}) }));
  if (later) tools.unshift({ type: "tool_search_tool_bm25_20251119", name: "tool_search_tool_bm25" });
  const { list, skills } = hosted(ask.abilities, t);
  tools.push(...list);
  const container = { ...(ask.kept?.container ? { id: ask.kept.container } : {}), ...(skills.length ? { skills } : {}) };
  return {
    model: idThrough(ask.model.id, t), max_tokens: /haiku/.test(ask.model.id) ? Math.min(ask.most ?? 64_000, 64_000) : ask.most ?? 64_000,
    system: [{ type: "text", text: ask.system, cache_control: { type: "ephemeral" } }], cache_control: { type: "ephemeral" },
    ...(tools.length ? { tools } : {}), messages: ask.messages as Message[],
    output_config: { effort: ask.model.effort ?? "medium", ...(ask.gives ? { format: { type: "json_schema", schema: strict(schemaOf(ask.gives)) } } : {}) },
    ...(Object.keys(container).length ? { container: skills.length ? container : ask.kept!.container } : {}),
    ...(again ? { betas: [BETA], fallbacks: "default" } : {}),
  };
}
/** Every field named, so that nothing is left out of the answer without saying so. */
const strict = (s: Record<string, unknown>) => ({ ...s, additionalProperties: false, required: Object.keys((s.properties ?? {}) as object) });

const SKILL: Record<string, string> = { document: "docx", pdf: "pdf", sheet: "xlsx", slides: "pptx" };
/** The model's own tools, where the service has them. */
function hosted(a: Abilities | undefined, t: Through): { list: unknown[]; skills: unknown[] } {
  const want = new Set(asked({ ...(a ? { abilities: a } : {}) })), list: unknown[] = [], full = t === "anthropic" || t === "foundry";
  const sites = { ...(a?.web?.only?.length ? { allowed_domains: a.web.only } : a?.web?.never?.length ? { blocked_domains: a.web.never } : {}), max_uses: a?.web?.most ?? 8 };
  if (want.has("web.search") && t !== "bedrock") list.push({ type: t === "vertex" ? "web_search_20250305" : "web_search_20260318", name: "web_search", ...sites });
  if (want.has("web.pages") && full) list.push({ type: "web_fetch_20260318", name: "web_fetch", ...sites });
  const skills = full ? (a?.make ?? []).filter((m) => SKILL[m]).map((m) => ({ type: "anthropic", skill_id: SKILL[m], version: "latest" })) : [];
  if (full && (want.has("code") || skills.length)) list.push({ type: "code_execution_20260521", name: "code_execution" });
  return { list, skills };
}

/**
 * Where another model took over in the middle of an answer, what the first one thought, and tools it had begun to call, are
 * dropped: the second did not see them through.
 */
export function mended(content: Block[]): Block[] {
  const at = content.findLastIndex((c) => c.type === "fallback");
  if (at < 0) return content;
  const answered = new Set(content.map((c) => (c as { tool_use_id?: string }).tool_use_id).filter(Boolean));
  return content.filter((c, i) => i > at || !(c.type === "thinking" || c.type === "redacted_thinking" || c.type === "tool_use" || (c.type === "server_tool_use" && !answered.has(String((c as { id?: unknown }).id)))));
}
/** Without what the kit adds for its own use, which the service would refuse to take back. */
const clean = (c: any): Block => { const { parsed_output: _, parsed: __, ...rest } = c; return rest; };

/** Files the model made in its sandbox. */
async function made(client: any, content: any[]): Promise<{ name: string; type: string; data: Uint8Array }[]> {
  const ids = content.flatMap((c) => (/code_execution_tool_result$/.test(c.type) && Array.isArray(c.content?.content) ? c.content.content.map((f: any) => f.file_id).filter(Boolean) : [])), out = [];
  for (const id of ids) {
    const about = await client.files.retrieveMetadata(id), got = await client.files.download(id);
    out.push({ name: String(about.filename).split(/[\\/]/).at(-1)!.replace(/^\.+/, "") || "file", type: about.mime_type ?? "application/octet-stream", data: new Uint8Array(await got.arrayBuffer()) });
  }
  return out;
}

const NAME: Record<Through, string> = { anthropic: "Anthropic", bedrock: "Amazon Bedrock", vertex: "Google Cloud", foundry: "Microsoft Foundry" };
const NEXT: Record<Through, string> = { anthropic: "Set ANTHROPIC_API_KEY, or sign in with `ant auth login`.", bedrock: "Sign in to AWS, and set AWS_REGION. The account needs access to this model.", vertex: "Sign in with `gcloud auth application-default login`, and set ANTHROPIC_VERTEX_PROJECT_ID.", foundry: "Set ANTHROPIC_FOUNDRY_RESOURCE and ANTHROPIC_FOUNDRY_API_KEY." };
function told(e: Error & { status?: number }, t: Through): ModelError {
  const s = e.status, w = NAME[t];
  if (s === 401 || s === 403 || /auth|credential|api.?key/i.test(e.message) && s === undefined) return new ModelError(`${w} did not accept the sign-in for the model.`, NEXT[t]);
  if (s === 404) return new ModelError(`${w} has no such model for this account.`, "Look at model.id in agent.yaml.");
  if (s === 429) return new ModelError(`${w} says there have been too many requests.`, "Wait a minute and try again.");
  if (s === 413) return new ModelError("This conversation has become too long for the model.", "Begin a new one.");
  if (s !== undefined && s >= 500) return new ModelError(`${w} is not able to answer now.`, "Try again in a while.");
  if (s !== undefined) return new ModelError(`${w} refused the request: ${e.message}`);
  return new ModelError(`${w} did not answer: ${e.message}`, "Look at the network, then try again.");
}
