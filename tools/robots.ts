// Reads a site's robots.txt and says whether we may fetch an address. Follows RFC 9309: the longest matching rule wins,
// allow wins a tie, a missing file allows everything, and a server error allows nothing.

export interface Rule { allow: boolean; path: string }

/** The rules that apply to us: the group naming our agent, or else the group for everyone. */
export function rulesFor(text: string, agent: string): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let open: { agents: string[]; rules: Rule[] } | undefined;
  let naming = false;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (!open || !naming) { open = { agents: [], rules: [] }; groups.push(open); }
      open.agents.push(value.toLowerCase());
      naming = true;
    } else if (key === "allow" || key === "disallow") {
      naming = false;
      if (open && value) open.rules.push({ allow: key === "allow", path: value });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && a !== "" && agent.toLowerCase().includes(a)));
  return (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
}

function matches(pattern: string, path: string): boolean {
  const end = pattern.endsWith("$");
  const parts = (end ? pattern.slice(0, -1) : pattern).split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp("^" + parts.join(".*") + (end ? "$" : "")).test(path);
}

export function allowed(rules: Rule[], path: string): boolean {
  let best: Rule | undefined;
  for (const rule of rules) {
    if (!matches(rule.path, path)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best ? best.allow : true;
}

const seen = new Map<string, Promise<Rule[]>>();

/** Seconds a site asks us to leave between two requests. */
export function pauseFor(text: string): number {
  let everyone = false, naming = false, pause = 0;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const m = /^\s*(user-agent|crawl-delay|allow|disallow)\s*:\s*([^#]*)/i.exec(raw);
    if (!m) continue;
    if (/^user-agent$/i.test(m[1]!)) { everyone = (naming && everyone) || m[2]!.trim() === "*"; naming = true; continue; }
    naming = false;
    if (everyone && /^crawl-delay$/i.test(m[1]!)) pause = Math.max(pause, Number.parseFloat(m[2]!) || 0);
  }
  return Math.min(pause, 60);
}
export const pauses = new Map<string, number>();

/** Whether robots.txt lets `agent` fetch this address. Each site's file is read once per run. */
export async function mayFetch(address: string, agent: string): Promise<boolean> {
  const url = new URL(address);
  let rules = seen.get(url.origin);
  if (!rules) {
    rules = (async () => {
      const reply = await fetch(url.origin + "/robots.txt", { headers: { "user-agent": agent }, signal: AbortSignal.timeout(30_000) });
      // A site that will not even show its rules is taken to say no.
      if (reply.status >= 500 || reply.status === 401 || reply.status === 403) return [{ allow: false, path: "/" }];
      // Many sites answer with their home page or an error page instead of a 404. That is not a robots file.
      const text = reply.ok ? await reply.text() : "";
      if (/^\s*</.test(text)) return [];
      pauses.set(url.origin, pauseFor(text));
      return rulesFor(text, agent);
    })();
    seen.set(url.origin, rules);
  }
  return allowed(await rules, url.pathname + url.search);
}
