// A store that lasts as long as the program, for trying rules out.
import type { Store } from "../runtime/ports.ts";
export function memory(now: () => number = Date.now): Store {
  const all = new Map<string, { text: string; version: string; until?: number }>();
  let n = 0;
  const live = (key: string) => { const v = all.get(key); if (v?.until !== undefined && v.until <= now()) { all.delete(key); return undefined; } return v; };
  return {
    async get(key) { const v = live(key); return v && { value: JSON.parse(v.text), version: v.version }; },
    async set(key, value, options = {}) {
      if (options.if !== undefined && (options.if ?? undefined) !== live(key)?.version) return undefined;
      const version = String(++n);
      all.set(key, { text: JSON.stringify(value), version, ...(options.keep ? { until: now() + options.keep * 1000 } : {}) });
      return version;
    },
    async delete(key) { all.delete(key); },
    async list(prefix) { return [...all.keys()].filter((k) => k.startsWith(prefix) && live(k)).sort(); },
  };
}
