import type { FileText } from "./shapes.ts";
interface Tool { name: string; about: string; fields: [string, string][] }
export interface Script { first: string; told: string; tools: Tool[]; set: [string, string][] }
type Any = Record<string, unknown>;
const get = (v: unknown, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (o as Any | undefined)?.[k], v), text = (v: unknown) => typeof v === "string" ? v : v === undefined || v === null ? "" : typeof v === "object" ? "" : String(v);
/** A voice agent, out of its settings file: ElevenLabs, Vapi and Retell each keep the same things under other names. */
export function scriptOf(files: FileText[]): Script | null {
  for (const f of files) {
    if (!f.path.endsWith(".json")) continue; let v: Any; try { v = JSON.parse(f.text) as Any; } catch { continue; } const pick = (...at: string[]) => { for (const a of at) { const t = text(get(v, a)); if (t) return t; } return ""; };
    const told = pick("conversation_config.agent.prompt.prompt", "response_engine.general_prompt", "general_prompt") || text((get(v, "model.messages") as { role: string; content: string }[] | undefined)?.find((m) => m.role === "system")?.content); if (!told) continue;
    const raw = (get(v, "conversation_config.agent.prompt.tools") ?? get(v, "model.tools") ?? get(v, "general_tools") ?? []) as Any[], shape = (t: Any) => (get(t, "api_schema.request_body_schema.properties") ?? get(t, "function.parameters.properties") ?? get(t, "parameters.properties") ?? {}) as Record<string, { description?: string; type?: string }>;
    const set = ([["Model", pick("conversation_config.agent.prompt.llm", "model.model", "model")], ["Voice", pick("conversation_config.tts.voice_id", "voice.voiceId", "voice_id")], ["Speech", pick("conversation_config.tts.model_id")], ["Language", pick("conversation_config.agent.language", "transcriber.language", "language")], ["Waits for an answer", ((n) => n && `${n} seconds`)(pick("conversation_config.turn.turn_timeout"))], ["Longest call", ((n) => n && `${Math.round(Number(n) / 60)} minutes`)(pick("conversation_config.conversation.max_duration_seconds", "maxDurationSeconds"))]] as [string, string][]).filter(([, s]) => s).map(([k, s]): [string, string] => [k, s === "choose-a-voice" ? "To be chosen there" : s]);
    return { first: pick("conversation_config.agent.first_message", "firstMessage", "begin_message"), told, set, tools: raw.map((t) => ({ name: text(t.name) || text(get(t, "function.name")), about: text(t.description) || text(get(t, "function.description")), fields: Object.entries(shape(t)).map(([k, s]): [string, string] => [k, s.description ?? s.type ?? ""]) })) };
  } return null;
}
/** What callers hear first, what it is told, and what it can do while they are on the line. */
export const Voice = ({ s }: { s: Script }) => <div className="vo"><div className="vo-main">{s.first && <section><h3>It says first</h3><p className="vo-first">{s.first}</p></section>}<section><h3>It is told</h3><div className="vo-told">{s.told.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div></section></div>
  <div className="vo-side"><section><h3>What it can do on the line</h3><ul>{s.tools.map((t) => <li key={t.name}><b>{t.name}</b><p>{t.about}</p>{t.fields.length > 0 && <dl>{t.fields.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}</li>)}</ul></section>{s.set.length > 0 && <section><h3>Its voice and its limits</h3><dl className="vo-set">{s.set.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>}</div></div>;
