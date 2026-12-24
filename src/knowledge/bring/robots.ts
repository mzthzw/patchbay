// What a site asks of programs that read it, as RFC 9309 says to read it: the longest rule that fits wins, and allow wins a tie.

export interface Robots { may(path: string): boolean; /** Seconds between requests, where it asks for that. */ delay: number; maps: string[] }

export function robots(text: string, agent = "patchbay"): Robots {
  const groups: { agents: string[]; rules: { allow: boolean; path: string; r: RegExp }[]; delay: number }[] = [], maps: string[] = [];
  let open: (typeof groups)[number] | undefined, naming = false;
  for (const raw of text.slice(0, 512 * 1024).split(/\r\n?|\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(raw);
    if (!m) continue;
    const key = m[1]!.toLowerCase(), value = m[2]!.trim();
    if (key === "user-agent") { if (!naming || !open) groups.push((open = { agents: [], rules: [], delay: 0 })); open.agents.push(value.toLowerCase()); naming = true; continue; }
    if (key === "sitemap") { maps.push(value); continue; }
    naming = false;
    if (!open) continue;
    if (key === "allow" || key === "disallow") { if (value) open.rules.push({ allow: key === "allow", path: value, r: new RegExp(`^${value.replace(/\$$/, "").split("*").map((p) => tidy(p).replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}${value.endsWith("$") ? "$" : ""}`) }); }
    else if (key === "crawl-delay") open.delay = Math.min(60, Number(value) || 0);
  }
  const own = groups.filter((g) => g.agents.some((a) => a !== "*" && agent.toLowerCase().startsWith(a) && a)), use = own.length ? own : groups.filter((g) => g.agents.includes("*"));
  const rules = use.flatMap((g) => g.rules).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return { delay: Math.max(0, ...use.map((g) => g.delay)), maps, may: (path) => path === "/robots.txt" || (rules.find((r) => r.r.test(tidy(path)))?.allow ?? true) };
}
/** One way of writing letters that may be written as they are or as %.. */
const tidy = (p: string) => { try { return encodeURI(decodeURI(p)); } catch { return p; } };
