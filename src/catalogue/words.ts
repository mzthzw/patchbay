// Words, shared by the compiler (ids, titles, effects) and the search.

const JOINED: [RegExp, string][] = [[/\bo auth/g, "oauth"], [/\bs objects?\b/g, "sobject"], [/\bgit hub\b/g, "github"], [/\bgraph ql\b/g, "graphql"], [/\bi ds\b/g, "ids"], [/\bweb hook/g, "webhook"], [/\bpay pal\b/g, "paypal"], [/\be mail/g, "email"], [/\bpay run\b/g, "payrun"], [/\bpay slip/g, "payslip"], [/\btime sheet/g, "timesheet"]];

/** "getSupplierInvoices_v2" to ["get", "supplier", "invoices", "v2"]. */
export function words(name: string): string[] {
  let s = name.replace(/([\p{Ll}\d])(\p{Lu})/gu, "$1 $2").replace(/(\p{Lu}+)(\p{Lu}(?!s(?!\p{Ll}))\p{Ll})/gu, "$1 $2").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  for (const [from, to] of JOINED) s = s.replace(from, to);
  return s ? s.split(" ") : [];
}

export const kebab = (name: string) => words(name).join("-");

const ODD: Record<string, string> = { people: "person", quizzes: "quiz", dices: "dice", dice: "dice", children: "child", men: "man", women: "woman", indices: "index", indexes: "index", matrices: "matrix", vertices: "vertex", criteria: "criterion", data: "data", media: "media", news: "news", series: "series", species: "species", status: "status", statuses: "status", address: "address", addresses: "address", analytics: "analytics", analyses: "analysis", analysis: "analysis", access: "access", process: "process", processes: "process", business: "business", businesses: "business", sms: "sms", dns: "dns", aws: "aws", gas: "gas", taxes: "tax", sales: "sales", settings: "settings", credentials: "credentials", goods: "goods", canvas: "canvas", canvases: "canvas", bus: "bus", buses: "bus", lens: "lens", tls: "tls", https: "https", kubernetes: "kubernetes", bonus: "bonus", bonuses: "bonus", campus: "campus", corpus: "corpus", apis: "api", progress: "progress", ingress: "ingress", egress: "egress", success: "success", caches: "cache", expenses: "expense", databases: "database", licenses: "license", licences: "licence", purchases: "purchase", responses: "response", releases: "release", leaves: "leave", leases: "lease", phases: "phase", cases: "case", bases: "base", uses: "use", invoices: "invoice", courses: "course", warehouses: "warehouse", messages: "message", movies: "movie", cookies: "cookie", ties: "tie", archives: "archive", axes: "axis", alias: "alias", aliases: "alias", basis: "basis", bias: "bias", iris: "iris", this: "this", is: "is", has: "has", its: "its", as: "as", us: "us", previous: "previous", various: "various", os: "os", css: "css", js: "js", rss: "rss", sas: "sas", ios: "ios", tests: "test", detections: "detection" };

export function singular(word: string): string {
  if (Object.hasOwn(ODD, word)) return ODD[word]!;
  if (word.length < 4 || !word.endsWith("s") || /(ss|us|is)$/.test(word)) return word;
  if (word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (/(sses|shes|ches|xes|zzes)$/.test(word)) return word.slice(0, -2);
  return word.slice(0, -1);
}
export const isPlural = (word: string) => singular(word) !== word;
export function plural(word: string): string {
  const odd = { person: "people", child: "children", index: "indexes", criterion: "criteria", analysis: "analyses", tax: "taxes" }[word];
  if (odd) return odd;
  if (isPlural(word) || /^(data|media|news|series|settings|credentials|goods|analytics|sales|access|sms|dns|progress|metadata|information|info|history|content|software|hardware|feedback|staff|equipment|payroll|inventory|usage|time off|status)$/.test(word)) return word;
  if (/[^aeiou]y$/.test(word)) return word.slice(0, -1) + "ies";
  return /(s|sh|ch|x|z)$/.test(word) ? word + "es" : word + "s";
}

/** Joins the forms of a word: approve, approves, approved, approving. Rough on purpose; both sides go through it. */
export function stem(word: string): string {
  let w = singular(word);
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ied")) w = w.slice(0, -3) + "y";
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 6 && w.endsWith("oval")) w = w.slice(0, -2);
  if (w.length > 4 && /([bdgkmnprt])\1$/.test(w)) w = w.slice(0, -1);
  return w.length > 3 && w.endsWith("e") ? w.slice(0, -1) : w;
}
