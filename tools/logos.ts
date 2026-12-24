// Gathers each platform's logo into catalogue/logos/. First hit wins: a hand choice in chosen.json, then the open logo
// sets, then the mark on the vendor's own site. No logo is ever drawn or redrawn; with no match the platform is listed.
//
//   node tools/logos.ts [--found <folder of *.json with platforms[]>] [--sheet <file.html>] [--only id,id]
//
// Needs git, and macOS with the command line tools: the system's own SVG reader measures and checks every mark.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs, promisify } from "node:util";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { mayFetch } from "./robots.ts";

const run = promisify(execFile);
const root = join(import.meta.dirname, "..");
const out = join(root, "catalogue", "logos");
const raw = join(root, "catalogue", "raw", "logos");
const AGENT = "patchbay";
const LIMIT = 20 * 1024;

interface Platform { id: string; name: string; vendor?: string; site?: string }
interface Logo { owner?: true; tile?: true; file: string; dark?: string; colour: string; from: string; licence: string; kind: "vector" | "picture" }
/** A hand choice: a named entry of a set, an address, nothing at all, or only a colour for whatever is found. */
interface Choice { set?: string; name?: string; url?: string; site?: string; darkUrl?: string; licence?: string; colour?: string; skip?: boolean; why?: string }

/** The front ends, hosts and model services, which are not in the catalogue. No site: a kind of channel, not a product. */
const EXTRAS: Platform[] = [
  ["teams", "Microsoft Teams", "https://www.microsoft.com/microsoft-teams"], ["slack", "Slack", "https://slack.com"],
  ["google-chat", "Google Chat", "https://workspace.google.com/products/chat/"], ["webex", "Webex", "https://www.webex.com"],
  ["zoom", "Zoom", "https://zoom.us"], ["discord", "Discord", "https://discord.com"], ["telegram", "Telegram", "https://telegram.org"],
  ["whatsapp", "WhatsApp", "https://www.whatsapp.com"], ["sms", "SMS"], ["email", "Email"], ["web", "Web"],
  ["mcp", "Model Context Protocol", "https://modelcontextprotocol.io"], ["azure", "Microsoft Azure", "https://azure.microsoft.com"],
  ["aws", "AWS", "https://aws.amazon.com"], ["google-cloud", "Google Cloud", "https://cloud.google.com"],
  ["cloudflare", "Cloudflare", "https://www.cloudflare.com"], ["vercel", "Vercel", "https://vercel.com"],
  ["kubernetes", "Kubernetes", "https://kubernetes.io"], ["docker", "Docker", "https://www.docker.com"],
  ["claude", "Claude", "https://claude.ai"], ["amazon-bedrock", "Amazon Bedrock", "https://aws.amazon.com/bedrock/"],
  ["vertex-ai", "Vertex AI", "https://cloud.google.com/vertex-ai"], ["microsoft-foundry", "Microsoft Foundry", "https://ai.azure.com"],
  // What an agent can be written out to, or run by.
  ["elevenlabs", "ElevenLabs", "https://elevenlabs.io"], ["vapi", "Vapi", "https://vapi.ai"], ["retell", "Retell AI", "https://www.retellai.com"],
  ["dify", "Dify", "https://dify.ai"], ["flowise", "Flowise", "https://flowiseai.com"], ["langflow", "Langflow", "https://www.langflow.org"],
  ["langgraph", "LangGraph", "https://www.langchain.com/langgraph"], ["langchain", "LangChain", "https://www.langchain.com"],
  ["crewai", "CrewAI", "https://www.crewai.com"], ["node-red", "Node-RED", "https://nodered.org"],
  ["activepieces", "Activepieces", "https://www.activepieces.com"], ["windmill", "Windmill", "https://www.windmill.dev"],
  ["workato", "Workato", "https://www.workato.com"], ["openapi", "OpenAPI", "https://www.openapis.org"],
  ["copilot-studio", "Microsoft Copilot Studio", "https://www.microsoft.com/microsoft-copilot/microsoft-copilot-studio"],
  ["power-automate", "Microsoft Power Automate", "https://www.microsoft.com/power-platform/products/power-automate"],
  ["microsoft-365", "Microsoft 365", "https://www.microsoft.com/microsoft-365"],
  ["azure-logic-apps", "Azure Logic Apps", "https://azure.microsoft.com/products/logic-apps"],
  ["aws-step-functions", "AWS Step Functions", "https://aws.amazon.com/step-functions/"],
  ["agentforce", "Salesforce Agentforce", "https://www.salesforce.com/agentforce/"],
  // Names people use for a part of a platform.
  ...["outlook:Outlook", "microsoft-outlook:Outlook", "microsoft-teams:Teams", "sharepoint:SharePoint", "excel:Excel", "word:Word", "onedrive:OneDrive"]
    .map((part) => part.split(":")).map(([id, name]) => [id!, `Microsoft ${name}`, "https://www.microsoft.com/microsoft-365"]),
].map(([id, name, site]) => ({ id: id!, name: name!, site }));

// ---------------------------------------------------------------- names

const norm = (s: string) => s.toLowerCase().replace(/\+/g, "plus").replace(/&/g, "and").replace(/\./g, "dot")
  .normalize("NFD").replace(/[^a-z0-9]/g, "");

/** The registrable part of an address, near enough to tell two companies apart. */
function domain(address: string | undefined): string {
  if (!address) return "";
  try {
    const parts = new URL(address).hostname.split(".");
    const two = parts.length > 2 && parts.at(-1)!.length === 2 && parts.at(-2)!.length <= 3;
    return parts.slice(two ? -3 : -2).join(".");
  } catch { return ""; }
}

/** Sites where many companies keep their brand files, so the address says nothing about who owns the mark. */
const SHARED = new Set(["github.com", "githubusercontent.com", "wikipedia.org", "wikimedia.org", "figma.com", "brandfetch.com", "worldvectorlogo.com", "npmjs.com",
  "gitlab.com", "bitbucket.org", "github.io", "readthedocs.io", "postman.com", "swaggerhub.com"]);

// ---------------------------------------------------------------- the open sets

interface Entry {
  set: string; name: string; also: string[]; url?: string; path: string; dark?: string; from: string; darkFrom?: string;
  licence: string; hex?: string; wordy?: boolean;
}

const SETS = [
  { name: "gilbarbara", repo: "gilbarbara/logos", licence: "CC0-1.0" },
  { name: "svgl", repo: "pheralb/svgl", licence: "MIT" },
  { name: "devicon", repo: "devicons/devicon", licence: "MIT" },
  { name: "simple-icons", repo: "simple-icons/simple-icons", licence: "CC0-1.0" },
];

async function loadSets(): Promise<Entry[]> {
  await mkdir(raw, { recursive: true });
  const commits: Record<string, string> = {};
  for (const set of SETS) {
    const dir = join(raw, set.name);
    if (!existsSync(dir)) await run("git", ["clone", "-q", "--depth", "1", `https://github.com/${set.repo}`, dir], { maxBuffer: 1 << 24 });
    commits[set.name] = (await run("git", ["-C", dir, "rev-parse", "HEAD"])).stdout.trim();
  }
  const from = (set: string, path: string) => `https://raw.githubusercontent.com/${SETS.find((s) => s.name === set)!.repo}/${commits[set]}/${path}`;
  const json = async (path: string) => JSON.parse(await readFile(join(raw, path), "utf8"));
  const entries: Entry[] = [];
  const add = (set: string, path: string, rest: Omit<Entry, "set" | "path" | "from" | "licence" | "darkFrom">) => {
    if (!existsSync(join(raw, set, path))) return;
    entries.push({ ...rest, set, path: join(raw, set, path), from: from(set, path), darkFrom: rest.dark && from(set, rest.dark),
      dark: rest.dark && join(raw, set, rest.dark), licence: SETS.find((s) => s.name === set)!.licence });
  };

  for (const e of await json("gilbarbara/logos.json") as { name: string; shortname: string; url?: string; files: string[] }[]) {
    const icon = e.files.find((f) => /-icon\.svg$/.test(f));
    const file = icon ?? e.files.find((f) => f === `${e.shortname}.svg`) ?? e.files[0];
    if (file) add("gilbarbara", `logos/${file}`, { name: e.name, also: [e.shortname.replace(/-icon$/, "")], url: e.url, wordy: !/-icon\.svg$/.test(file) });
  }

  // svgl keeps its list in a TypeScript file. It is read as text: nothing downloaded is ever run.
  const listing = await readFile(join(raw, "svgl/src/data/svgs.ts"), "utf8");
  for (const block of listing.split(/\n {2}\{\n/).slice(1)) {
    const title = /\btitle:\s*"([^"]+)"/.exec(block)?.[1];
    const route = /\broute:\s*(?:"([^"]+)"|\{\s*light:\s*"([^"]+)",\s*dark:\s*"([^"]+)")/.exec(block);
    if (!title || !route) continue;
    const light = `static${route[1] ?? route[2]}`;
    add("svgl", light, { name: title, also: [], url: /\burl:\s*"([^"]+)"/.exec(block)?.[1], dark: route[3] && `static${route[3]}` });
  }

  for (const e of await json("devicon/devicon.json") as { name: string; altnames?: string[]; color?: string; versions: { svg: string[] } }[]) {
    const version = ["original", "plain"].find((v) => e.versions.svg.includes(v));
    if (version) add("devicon", `icons/${e.name}/${e.name}-${version}.svg`, { name: e.name, also: e.altnames ?? [], hex: e.color });
  }

  type Simple = { title: string; hex: string; slug?: string; source?: string; aliases?: { aka?: string[] }; license?: { type: string; url?: string } };
  for (const e of await json("simple-icons/data/simple-icons.json") as Simple[]) {
    const slug = e.slug ?? norm(e.title);
    add("simple-icons", `icons/${slug}.svg`, { name: e.title, also: [slug, ...(e.aliases?.aka ?? [])], url: e.source, hex: `#${e.hex}` });
  }
  return entries;
}

/** Addresses that are one owner's, so that a set's mark for a product is not refused for using another of them. */
const SAME_OWNER = [
  ["google.com", "gmail.com", "gstatic.com", "about.google", "withgoogle.com", "youtube.com"],
  ["microsoft.com", "azure.com", "office.com", "live.com", "outlook.com"],
  ["atlassian.com", "atlassian.net"], ["zoho.com", "zohowebstatic.com"],
];
const sameOwner = (a: string, b: string) => a === b || SAME_OWNER.some((group) => group.includes(a) && group.includes(b));

interface Match { entry: Entry; loose?: string; score: number }

/** The entries that could be this platform, best first. A name alone is trusted only when it is the whole name. */
function matches(p: Platform, entries: Entry[]): Match[] {
  const exact = new Set([norm(p.name)]);
  const near = new Set<string>();
  near.add(norm(p.id));
  near.add(norm(p.name.replace(/\(.*?\)/g, "")));
  const vendor = p.vendor ?? p.name.split(" ")[0]!;
  if (p.name.toLowerCase().startsWith(vendor.toLowerCase() + " ")) near.add(norm(p.name.slice(vendor.length)));
  for (const lead of ["Microsoft", "Google", "Amazon", "Oracle", "SAP", "Adobe", "Atlassian", "Zoho", "Cisco"]) {
    if (p.name.startsWith(lead + " ")) near.add(norm(p.name.slice(lead.length)));
    else near.add(norm(`${lead} ${p.name}`));
  }
  near.add(norm(`${vendor} ${p.name}`));
  near.delete("");
  // A project whose only address is on a code host has no site of its own to compare.
  const site = SHARED.has(domain(p.site)) ? "" : domain(p.site);
  const found: Match[] = [];
  for (const entry of entries) {
    const names = [entry.name, ...entry.also].map(norm);
    const whole = exact.has(names[0]!);
    const hit = whole || names.some((n) => exact.has(n) || near.has(n));
    if (!hit) continue;
    const theirs = domain(entry.url);
    const known = theirs !== "" && !SHARED.has(theirs) && site !== "";
    // Another of the owner's addresses counts only for the whole name.
    const same = known && (theirs === site || (whole && sameOwner(theirs, site)));
    // A part of a name ("Teams", "Foundry") is another company's mark unless the address agrees.
    if (!whole && !same) continue;
    const loose = !whole ? `"${entry.name}" for "${p.name}" (${entry.set}, same site)`
      : known && !same ? `"${entry.name}" (${entry.set}) gives ${theirs}, the platform ${site}` : undefined;
    found.push({ entry, loose, score: (whole ? 2 : 0) + (same ? 1 : known ? -3 : 0) });
  }
  const order = (m: Match) => SETS.findIndex((s) => s.name === m.entry.set);
  return found.sort((a, b) => Number(b.score >= 0) - Number(a.score >= 0) || order(a) - order(b) || b.score - a.score);
}

// ---------------------------------------------------------------- cleaning SVG

interface Node { tag: string; attrs: Record<string, string>; kids: (Node | string)[] }

/** A small strict XML reader: what it cannot follow is refused rather than guessed at. */
function parse(text: string): Node {
  const top: Node = { tag: "", attrs: {}, kids: [] };
  const open = [top];
  const token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE(?:[^\[>]|\[[\s\S]*?\])*>|<\/([^\s>]+)\s*>|<([A-Za-z_][\w.:-]*)((?:\s+[^\s=\/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|(<)/g;
  for (const m of text.replace(/^\uFEFF/, "").matchAll(token)) {
    const [, cdata, close, tag, attrs, selfClosing, words, stray] = m;
    const here = open.at(-1)!;
    if (stray) throw new Error("not XML");
    if (cdata !== undefined || words !== undefined) here.kids.push(cdata ?? words!);
    else if (close) { if (open.pop()!.tag !== close) throw new Error(`</${close}> does not match`); }
    else if (tag) {
      const node: Node = { tag, attrs: {}, kids: [] };
      for (const a of attrs!.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[a[1]!] = a[2] ?? a[3]!;
      here.kids.push(node);
      if (!selfClosing) open.push(node);
    }
  }
  const svg = top.kids.find((k): k is Node => typeof k !== "string");
  if (open.length !== 1 || svg?.tag !== "svg") throw new Error("not an SVG document");
  return svg;
}

const KEEP = new Set(("svg g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath mask use symbol style image " +
  "pattern filter feGaussianBlur feOffset feBlend feColorMatrix feFlood feComposite feMerge feMergeNode feMorphology").split(" "));
const UNWRAP = new Set(["a", "switch"]);
const ATTRS = new Set(("id class style d x y x1 y1 x2 y2 cx cy r rx ry fx fy fr width height points transform viewBox preserveAspectRatio " +
  "fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset stroke-opacity " +
  "opacity color display visibility overflow clip-path clip-rule mask filter offset stop-color stop-opacity gradientUnits gradientTransform spreadMethod " +
  "href xlink:href clipPathUnits maskUnits maskContentUnits mask-type patternUnits patternContentUnits patternTransform filterUnits primitiveUnits " +
  "color-interpolation-filters stdDeviation in in2 result mode type values flood-color flood-opacity operator k1 k2 k3 k4 dx dy radius paint-order " +
  "vector-effect shape-rendering mix-blend-mode isolation enable-background").split(" "));

/** Nothing that runs and nothing that reaches outside the file. */
function safe(name: string, value: string): boolean {
  if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(value) || value.includes("<")) return false;
  if (name === "href" || name === "xlink:href") return /^#[^\s"']+$/.test(value) || /^data:image\/(png|jpe?g);base64,[A-Za-z0-9+\/=\s]+$/.test(value);
  if (/javascript:|expression\s*\(|@import|\\|&#/i.test(value)) return false;
  return [...value.matchAll(/url\s*\(\s*["']?([^)"']*)/gi)].every((m) => m[1]!.startsWith("#"));
}

const declarations = (css: string): [string, string][] => css.split(";").map((d) => d.split(":"))
  .filter((d) => d.length >= 2).map(([k, ...v]) => [k!.trim().toLowerCase(), v.join(":").replace(/!important/, "").trim()]);

/** Returns a tree holding only drawing, with any style sheet folded into the elements and every id kept to this platform. */
function clean(text: string, prefix: string, scheme: "light" | "dark" = "light"): Node {
  const tree = parse(text);
  const sheet: { selector: string; rules: [string, string][] }[] = [];
  const walk = (node: Node): Node[] => {
    if (node.tag.startsWith("svg:")) node.tag = node.tag.slice(4);
    const kids = () => node.kids.flatMap((k) => typeof k === "string" ? [] : walk(k));
    if (UNWRAP.has(node.tag)) return kids();
    if (node.tag === "text") throw new Error("has live text, which needs a font");
    if (!KEEP.has(node.tag)) return [];
    if (node.tag === "style") {
      // A vendor's own rules for dark pages count only in the dark copy.
      let after = "";
      const css = node.kids.join("").replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/@media\s*\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, (_, when, rules) => {
          if (when === scheme) after += rules;
          return "";
        }) + after;
      if (css.includes("@")) throw new Error("style sheet too clever to fold in");
      for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        for (const selector of rule[1]!.split(",").map((s) => s.trim()).filter(Boolean)) {
          if (!/^[.#]?[\w-]+$/.test(selector)) throw new Error(`style selector ${selector}`);
          sheet.push({ selector, rules: declarations(rule[2]!) });
        }
      }
      return [];
    }
    const attrs: Record<string, string> = {};
    for (const [name, value] of Object.entries(node.attrs)) if (ATTRS.has(name) && safe(name, value)) attrs[name] = value;
    return [{ tag: node.tag, attrs, kids: kids() }];
  };
  const [svg] = walk(tree);
  const rank = (s: string) => s.startsWith("#") ? 2 : s.startsWith(".") ? 1 : 0;
  sheet.sort((a, b) => rank(a.selector) - rank(b.selector));
  const finish = (node: Node) => {
    const classes = (node.attrs.class ?? "").split(/\s+/);
    const style = new Map<string, string>();
    for (const { selector, rules } of sheet) {
      const hit = selector[0] === "." ? classes.includes(selector.slice(1)) : selector[0] === "#" ? node.attrs.id === selector.slice(1) : node.tag === selector;
      if (hit) for (const [k, v] of rules) style.set(k, v);
    }
    for (const [k, v] of declarations(node.attrs.style ?? "")) style.set(k, v);
    delete node.attrs.class;
    delete node.attrs.style;
    const kept = [...style].filter(([k, v]) => !k.startsWith("-") && safe(k, v) && !v.includes('"'));
    if (kept.length) node.attrs.style = kept.map(([k, v]) => `${k}:${v}`).join(";");
    for (const [name, value] of Object.entries(node.attrs)) {
      if (name === "id") node.attrs.id = `${prefix}-${value}`;
      else if ((name === "href" || name === "xlink:href") && value.startsWith("#")) node.attrs[name] = `#${prefix}-${value.slice(1)}`;
      else node.attrs[name] = value.replace(/url\(\s*["']?#([^)"']+)["']?\s*\)/g, `url(#${prefix}-$1)`);
    }
    for (const kid of node.kids) finish(kid as Node);
  };
  finish(svg!);
  return svg!;
}

const body = (node: Node): string => {
  const attrs = Object.entries(node.attrs).map(([k, v]) => ` ${k}="${v.replace(/"/g, "&quot;").replace(/\s+/g, " ").trim()}"`).join("");
  return node.kids.length ? `<${node.tag}${attrs}>${node.kids.map((k) => body(k as Node)).join("")}</${node.tag}>` : `<${node.tag}${attrs}/>`;
};

type Box = [number, number, number, number];

function write(svg: Node, box: Box, sized?: number): string {
  const { viewBox: _v, width: _w, height: _h, x: _x, y: _y, id: _i, preserveAspectRatio: _p, "enable-background": _e, ...rest } = svg.attrs;
  const attrs: Record<string, string> = { xmlns: "http://www.w3.org/2000/svg" };
  const inner = svg.kids.map((k) => body(k as Node)).join("");
  if (inner.includes("xlink:")) attrs["xmlns:xlink"] = "http://www.w3.org/1999/xlink";
  attrs.viewBox = box.map((n) => +n.toFixed(3)).join(" ");
  // A size is set only on the copy being measured, never on the file kept.
  if (sized) {
    const scale = sized / Math.max(box[2], box[3]);
    attrs.width = String(Math.max(1, Math.round(box[2] * scale)));
    attrs.height = String(Math.max(1, Math.round(box[3] * scale)));
  }
  return body({ tag: "svg", attrs: { ...attrs, ...rest }, kids: [] }).replace(/\/>$/, ">") + inner + "</svg>";
}

function viewBoxOf(svg: Node): Box {
  const box = svg.attrs.viewBox?.trim().split(/[\s,]+/).map(Number);
  if (box?.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0) return box as Box;
  const w = parseFloat(svg.attrs.width ?? ""), h = parseFloat(svg.attrs.height ?? "");
  if (w > 0 && h > 0) return [0, 0, w, h];
  throw new Error("no viewBox or size");
}

// ---------------------------------------------------------------- measuring

/** Draws a file with macOS's own reader and reports what was painted. With a third argument, writes a square PNG of it. */
const DRAW = String.raw`
#import <AppKit/AppKit.h>
int main(int argc, char **argv) { @autoreleasepool {
  NSImage *image = [[NSImage alloc] initWithContentsOfFile:@(argv[1])];
  if (!image || image.size.width <= 0 || image.size.height <= 0) return 2;
  BOOL png = argc > 2;
  double scale = 512 / MAX(image.size.width, image.size.height);
  int w = MAX(1, (int)lround(image.size.width * scale)), h = MAX(1, (int)lround(image.size.height * scale));
  if (png) w = h = 256;
  NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:w pixelsHigh:h bitsPerSample:8 samplesPerPixel:4
    hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:w * 4 bitsPerPixel:32];
  NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
  NSGraphicsContext.currentContext.imageInterpolation = NSImageInterpolationHigh;
  NSRect into = NSMakeRect(0, 0, w, h);
  if (png) {
    // Fit what is painted, not the padding around it: argv[3..6] is the painted part as fractions from the top left.
    double x0 = atof(argv[3]), y0 = atof(argv[4]), x1 = atof(argv[5]), y1 = atof(argv[6]);
    double cw = (x1 - x0) * image.size.width, ch = (y1 - y0) * image.size.height, s = 256 / MAX(cw, ch);
    into = NSMakeRect((256 - cw * s) / 2 - x0 * image.size.width * s, (256 - ch * s) / 2 - (1 - y1) * image.size.height * s, image.size.width * s, image.size.height * s);
  }
  [image drawInRect:into];
  [NSGraphicsContext.currentContext flushGraphics];
  if (png) return [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:@(argv[2]) atomically:YES] ? 0 : 3;
  unsigned char *d = rep.bitmapData;
  int left = w, top = h, right = -1, bottom = -1; long n = 0, dark = 0, light = 0, grey = 0, sum = 0, faint = 0, pale = 0;
  static long hues[4096];
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    unsigned char *p = d + y * rep.bytesPerRow + x * 4;
    int a = p[3];
    if (a < 12) continue;
    left = MIN(left, x); right = MAX(right, x); top = MIN(top, y); bottom = MAX(bottom, y);
    if (a < 128) continue;
    int r = MIN(255, p[0] * 255 / a), g = MIN(255, p[1] * 255 / a), b = MIN(255, p[2] * 255 / a);
    n++;
    // Under 2:1 against #0b0b0c, by the WCAG measure of relative luminance: dark teal at 1.6:1 and dark slate at 1.7:1 are already lost.
    double linear[3], channel[3] = { r / 255.0, g / 255.0, b / 255.0 };
    for (int c = 0; c < 3; c++) linear[c] = channel[c] <= 0.04045 ? channel[c] / 12.92 : pow((channel[c] + 0.055) / 1.055, 2.4);
    if (0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] < 0.057) faint++;
    // Under 1.5:1 against white.
    if (0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] > 0.65) pale++;
    int lum = (2126 * r + 7152 * g + 722 * b) / 10000;
    sum += lum;
    if (lum < 50) dark++;
    if (lum > 235) light++;
    if (MAX(r, MAX(g, b)) - MIN(r, MIN(g, b)) < 24) grey++; else hues[(r >> 4) << 8 | (g >> 4) << 4 | (b >> 4)]++;
  }
  // The ring just inside what is painted: mostly solid white means the mark sits on a white ground.
  int ring = 0, white = 0, d0 = MAX(2, MAX(right - left, bottom - top) / 50);
  #define SOLID_WHITE(p) ((p)[3] >= 250 && MIN((p)[0], MIN((p)[1], (p)[2])) >= 240)
  if (right >= left) {
    for (int x = left; x <= right; x++) for (int k = 0; k < 2; k++) {
      int y = k ? MAX(top, bottom - d0) : MIN(bottom, top + d0);
      ring++; white += SOLID_WHITE(d + y * rep.bytesPerRow + x * 4);
    }
    for (int y = top; y <= bottom; y++) for (int k = 0; k < 2; k++) {
      int x = k ? MAX(left, right - d0) : MIN(right, left + d0);
      ring++; white += SOLID_WHITE(d + y * rep.bytesPerRow + x * 4);
    }
  }
  // Where the mark itself is, leaving a white ground aside.
  int cl = w, ct = h, cr = -1, cb = -1;
  for (int y = top; y <= bottom; y++) for (int x = left; x <= right; x++) {
    unsigned char *p = d + y * rep.bytesPerRow + x * 4;
    if (p[3] < 40 || MIN(p[0], MIN(p[1], p[2])) * 255 / p[3] >= 240) continue;
    cl = MIN(cl, x); cr = MAX(cr, x); ct = MIN(ct, y); cb = MAX(cb, y);
  }
  long px = 0;
  for (NSImageRep *r in image.representations) if ([r isKindOfClass:NSBitmapImageRep.class]) px = MAX(px, MIN(r.pixelsWide, r.pixelsHigh));
  int best = -1;
  for (int i = 0; i < 4096; i++) if (hues[i] && (best < 0 || hues[i] > hues[best])) best = i;
  int mean = n ? (int)(sum / n) : 128;
  NSString *colour = best < 0 ? [NSString stringWithFormat:@"#%02X%02X%02X", mean, mean, mean] : [NSString stringWithFormat:@"#%02X%02X%02X", (best >> 8) * 17, ((best >> 4) & 15) * 17, (best & 15) * 17];
  double of = n ? n : 1;
  printf("{\"pale\":%f,\"ground\":%f,\"faint\":%f,\"px\":%ld,\"cx0\":%d,\"cy0\":%d,\"cx1\":%d,\"cy1\":%d,\"w\":%d,\"h\":%d,\"x0\":%d,\"y0\":%d,\"x1\":%d,\"y1\":%d,\"painted\":%f,\"dark\":%f,\"light\":%f,\"grey\":%f,\"colour\":\"%s\"}\n",
    pale / of, ring ? (double)white / ring : 0.0, faint / of, px, cl, ct, cr + 1, cb + 1, w, h, left, top, right + 1, bottom + 1, (double)n / (w * h), dark / of, light / of, grey / of, colour.UTF8String);
  return 0;
}}
`;

// ---------------------------------------------------------------- smaller pictures

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out_ = Buffer.alloc(head.length + 8);
  out_.writeUInt32BE(data.length, 0);
  head.copy(out_, 4);
  out_.writeUInt32BE(crc32(head), head.length + 4);
  return out_;
}

/** The pixels of an 8-bit RGBA PNG, which is what the drawing program writes. */
function pixels(png: Buffer): { w: number; h: number; rgba: Buffer } {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  if (png[24] !== 8 || png[25] !== 6 || png[28] !== 0) throw new Error("unexpected kind of PNG");
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const packed = inflateSync(Buffer.concat(parts)), row = w * 4, rgba = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const filter = packed[y * (row + 1)]!;
    for (let x = 0; x < row; x++) {
      const a = x >= 4 ? rgba[y * row + x - 4]! : 0, b = y ? rgba[(y - 1) * row + x]! : 0, c = x >= 4 && y ? rgba[(y - 1) * row + x - 4]! : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]!;
      rgba[y * row + x] = (packed[y * (row + 1) + 1 + x]! + guess) & 255;
    }
  }
  return { w, h, rgba };
}

/** The same picture in at most `count` colours (median cut), which is far smaller to ship. */
function paletted(png: Buffer, count: number): Buffer {
  const { w, h, rgba } = pixels(png);
  const tally = new Map<number, number>();
  for (let i = 0; i < rgba.length; i += 4) {
    const key = rgba[i + 3] ? rgba.readUInt32BE(i) : 0;
    tally.set(key, (tally.get(key) ?? 0) + 1);
  }
  const channel = (key: number, c: number) => (key >>> (24 - c * 8)) & 255;
  const spread = (keys: number[]) => [0, 1, 2, 3].map((c) => {
    let low = 255, high = 0;
    for (const k of keys) { low = Math.min(low, channel(k, c)); high = Math.max(high, channel(k, c)); }
    return { c, wide: high - low };
  }).sort((a, b) => b.wide - a.wide)[0]!;
  const boxes = [{ keys: [...tally.keys()], ...spread([...tally.keys()]) }];
  while (boxes.length < count) {
    boxes.sort((a, b) => b.wide - a.wide);
    const box = boxes[0]!;
    if (box.wide === 0) break;
    const keys = box.keys.sort((a, b) => channel(a, box.c) - channel(b, box.c));
    let seen = 0, cut = 1;
    const half = keys.reduce((n, k) => n + tally.get(k)!, 0) / 2;
    while (cut < keys.length - 1 && (seen += tally.get(keys[cut - 1]!)!) < half) cut++;
    boxes.splice(0, 1, ...[keys.slice(0, cut), keys.slice(cut)].map((part) => ({ keys: part, ...spread(part) })));
  }
  const palette = Buffer.alloc(boxes.length * 3), alpha = Buffer.alloc(boxes.length);
  const index = new Map<number, number>();
  boxes.forEach((box, n) => {
    const total = box.keys.reduce((sum, k) => sum + tally.get(k)!, 0);
    const mean = [0, 1, 2, 3].map((c) => Math.round(box.keys.reduce((sum, k) => sum + channel(k, c) * tally.get(k)!, 0) / total));
    palette.set(mean.slice(0, 3), n * 3);
    alpha[n] = mean[3]!;
    for (const k of box.keys) index.set(k, n);
  });
  const lines_ = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    lines_[y * (w + 1) + 1 + x] = index.get(rgba[i + 3] ? rgba.readUInt32BE(i) : 0)!;
  }
  const header = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 3, 0, 0, 0]);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  return Buffer.concat([png.subarray(0, 8), chunk("IHDR", header), chunk("PLTE", palette), chunk("tRNS", alpha),
    chunk("IDAT", deflateSync(lines_, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

interface Seen { pale: number; ground: number; faint: number; px: number; cx0: number; cy0: number; cx1: number; cy1: number; w: number; h: number; x0: number; y0: number; x1: number; y1: number; painted: number; dark: number; light: number; grey: number; colour: string }

let renderer: string;

async function buildRenderer(): Promise<void> {
  renderer = join(raw, `draw-${createHash("sha256").update(DRAW).digest("hex").slice(0, 10)}`);
  if (existsSync(renderer)) return;
  await writeFile(renderer + ".m", DRAW);
  await run("clang", ["-O2", "-fobjc-arc", "-framework", "AppKit", renderer + ".m", "-o", renderer], { timeout: 300_000 });
}

/** A white ground round the mark is framed out, not cut out: the mark keeps whatever ground is left in its square. */
const framed = (seen: Seen): Seen => seen.ground > 0.85 && seen.cx1 > seen.cx0
  ? { ...seen, x0: seen.cx0, y0: seen.cy0, x1: seen.cx1, y1: seen.cy1 } : seen;

async function look(data: string | Buffer, ext: string, id: string): Promise<Seen> {
  const file = join(raw, `try-${id}.${ext}`);
  await writeFile(file, data);
  try { return JSON.parse((await run(renderer, [file], { timeout: 60_000 })).stdout) as Seen; }
  catch { throw new Error("cannot be drawn"); }
  finally { await rm(file, { force: true }); }
}

async function picture(data: string | Buffer, ext: string, id: string, seen: Seen): Promise<Buffer> {
  const file = join(raw, `try-${id}.${ext}`), png = join(raw, `try-${id}-out.png`);
  await writeFile(file, data);
  try {
    await run(renderer, [file, png, ...[seen.x0 / seen.w, seen.y0 / seen.h, seen.x1 / seen.w, seen.y1 / seen.h].map(String)], { timeout: 60_000 });
    let small: Buffer = await readFile(png);
    const drawn = small;
    for (let count = 256; small.length >= LIMIT && count >= 32; count /= 2) small = paletted(drawn, count);
    return small;
  } finally { await rm(file, { force: true }); await rm(png, { force: true }); }
}

// ---------------------------------------------------------------- one candidate, made ready

interface Made { data: string | Buffer; ext: "svg" | "png"; kind: "vector" | "picture"; seen: Seen; ratio: number; big: boolean }

async function makeSvg(text: string, id: string, fill?: string, scheme?: "dark"): Promise<Made> {
  const svg = clean(text, id, scheme);
  if (fill) svg.attrs.fill = fill;
  const box = viewBoxOf(svg);
  const seen = framed(await look(write(svg, box, 512), "svg", id));
  if (seen.painted < 0.01) throw new Error("blank");
  const unit = box[2] / seen.w, unitY = box[3] / seen.h;
  const x = box[0] + seen.x0 * unit, y = box[1] + seen.y0 * unitY;
  const w = (seen.x1 - seen.x0) * unit, h = (seen.y1 - seen.y0) * unitY;
  const side = Math.max(w, h);
  const data = write(svg, [x - (side - w) / 2, y - (side - h) / 2, side, side]);
  const kind = data.includes("data:image/") ? "picture" : "vector";
  const made: Made = { data, ext: "svg", kind, seen, ratio: w / h, big: Buffer.byteLength(data) >= LIMIT };
  // The kept file is parsed and drawn once more: what ships is what was checked.
  parse(data);
  if ((await look(data, "svg", id)).painted < 0.01) throw new Error("blank after fitting");
  return made;
}

/** A vector too heavy to ship is drawn once at 256 px. */
async function asPicture(made: Made, id: string): Promise<Made> {
  const svg = parse(made.data as string);
  const sized = write(svg, viewBoxOf(svg), 1024);
  const seen = await look(sized, "svg", id);
  const data = await picture(sized, "svg", id, seen);
  return { ...made, data, ext: "png", kind: "picture", big: data.length >= LIMIT };
}

/** The share of a mark that may fade into a dark page before it is given a tile. */
const FAINT = 0.12;

const whiteOnly = (m: Made) => m.seen.light > 0.97;
const blackOnly = (m: Made) => m.seen.dark > 0.9 && m.seen.grey > 0.95;

/** The same one-colour black mark in white, for dark pages. Nothing but the colour changes. */
function whitened(data: string): string {
  const black = (value: string) => {
    if (/^(black|currentColor|rgb\(0,\s*0,\s*0\))$/i.test(value)) return true;
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1];
    if (!hex) return false;
    const [r, g, b] = (hex.length === 3 ? [...hex].map((c) => c + c) : hex.match(/../g)!).map((c) => parseInt(c, 16));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 60 && Math.max(r!, g!, b!) - Math.min(r!, g!, b!) < 40;
  };
  const white = data.replace(/(fill|stroke|stop-color)(="|:)\s*([^";]+)(?=[";])/gi, (all, name, sign, value) => black(value.trim()) ? `${name}${sign}#fff` : all);
  return /^<svg[^>]* fill=/.test(white) ? white : white.replace(/^<svg /, '<svg fill="#fff" ');
}

// ---------------------------------------------------------------- vendors' own sites

const queues = new Map<string, Promise<unknown>>();

/** One request at a time per site, only where robots.txt allows, each redirect checked afresh. Answers are kept for later runs. */
async function get(address: string): Promise<{ data: Buffer; url: string; type: string }> {
  const kept = join(raw, "site", createHash("sha256").update(address).digest("hex").slice(0, 24));
  if (existsSync(kept + ".json")) {
    const note = JSON.parse(await readFile(kept + ".json", "utf8")) as { url: string; type: string; error?: string };
    if (note.error) throw new Error(note.error);
    return { ...note, data: await readFile(kept) };
  }
  const site = domain(address);
  const work = (queues.get(site) ?? Promise.resolve()).then(async () => {
    let url = address;
    for (let hop = 0; hop < 6; hop++) {
      if (!url.startsWith("https:")) throw new Error("not https");
      if (!await mayFetch(url, AGENT)) throw new Error("robots.txt does not allow it");
      const reply = await fetch(url, { redirect: "manual", headers: { "user-agent": AGENT }, signal: AbortSignal.timeout(30_000) });
      const next = reply.headers.get("location");
      if (reply.status >= 300 && reply.status < 400 && next) { url = new URL(next, url).href; continue; }
      if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
      const data = Buffer.from(await reply.arrayBuffer());
      if (data.length > 8e6) throw new Error("too large");
      return { data, url, type: reply.headers.get("content-type") ?? "" };
    }
    throw new Error("too many redirects");
  });
  queues.set(site, work.catch(() => {}));
  await mkdir(join(raw, "site"), { recursive: true });
  try {
    const got = await work;
    await writeFile(kept, got.data);
    await writeFile(kept + ".json", JSON.stringify({ url: got.url, type: got.type }));
    return got;
  } catch (e) {
    await writeFile(kept + ".json", JSON.stringify({ url: address, type: "", error: (e as Error).message }));
    throw e;
  }
}

/** Icons a page names: the SVG one first, then the touch icon and other icons, largest first. */
function icons(html: string, base: string): string[] {
  const found: { url: string; score: number }[] = [];
  for (const tag of html.matchAll(/<link\b[^>]*>/gi)) {
    const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag[0])?.slice(1).find(Boolean);
    const rel = attr("rel")?.toLowerCase() ?? "", href = attr("href")?.replace(/&amp;/g, "&");
    if (!href || !/(^|\s)(icon|apple-touch-icon(-precomposed)?|fluid-icon)(\s|$)/.test(rel)) continue;
    let url: string;
    try { url = new URL(href, base).href; } catch { continue; }
    const svg = /\.svg($|\?)/i.test(url) || attr("type") === "image/svg+xml";
    const size = parseInt(attr("sizes") ?? "") || (rel.includes("apple-touch") ? 180 : 0);
    found.push({ url, score: svg ? 100_000 : size });
  }
  return found.sort((a, b) => b.score - a.score).map((f) => f.url);
}

/** `detail` is how many of the source's own pixels the mark spans. */
type Fetched = Made & { from: string; dark?: Made; detail?: number };

async function fromAddress(url: string, id: string, fill?: string): Promise<Fetched> {
  const got = await get(url);
  if (got.data.subarray(0, 400).toString().trimStart().startsWith("<")) {
    const text = got.data.toString("utf8");
    if (/<html|<!doctype html/i.test(text.slice(0, 500))) throw new Error("a page, not an image");
    let made = await makeSvg(text, id, fill);
    if (made.big) made = await asPicture(made, id);
    const dark = text.includes("prefers-color-scheme") ? await makeSvg(text, `${id}-d`, fill, "dark").catch(() => undefined) : undefined;
    return { ...made, from: got.url, dark: dark && dark.data !== made.data ? dark : undefined };
  }
  // The system reads the file by what is in it, so a WebP named .png does no harm.
  const first = await look(got.data, "png", id);
  if (first.px < 128) throw new Error("not a picture of at least 128 px");
  if (first.painted < 0.01) throw new Error("blank");
  const seen = framed(first);
  const data = await picture(got.data, "png", id, seen);
  const detail = first.px * Math.max((seen.x1 - seen.x0) / seen.w, (seen.y1 - seen.y0) / seen.h);
  return { detail, data, ext: "png", kind: "picture", seen, ratio: (seen.x1 - seen.x0) / (seen.y1 - seen.y0), big: data.length >= LIMIT, from: got.url };
}

/** Vendors with many products under one address: the icon there is the vendor's, not the product's. */
const MANY = new Set(["microsoft.com", "azure.com", "google.com", "amazon.com", "sap.com", "oracle.com", "facebook.com", "meta.com", "atlassian.com"]);

/** Icons listed in a page's web app manifest, where its link tags name nothing big enough. */
async function manifestIcons(html: string, base: string): Promise<string[]> {
  const href = /<link\b[^>]*rel=["']manifest["'][^>]*>/i.exec(html)?.[0].match(/href=["']([^"']+)["']/i)?.[1];
  if (!href) return [];
  try {
    const got = await get(new URL(href.replace(/&amp;/g, "&"), base).href);
    const list = (JSON.parse(got.data.toString("utf8")) as { icons?: { src: string; sizes?: string; purpose?: string }[] }).icons ?? [];
    return list.filter((i) => i.purpose !== "monochrome" && (parseInt(i.sizes ?? "") >= 128 || i.src.endsWith(".svg")))
      .sort((a, b) => parseInt(b.sizes ?? "0") - parseInt(a.sizes ?? "0")).map((i) => new URL(i.src, got.url).href);
  } catch { return []; }
}

async function fromSite(p: Platform): Promise<Fetched> {
  // The icon of a code host or a shared site is the host's mark, never the mark of a project kept there.
  if (SHARED.has(domain(p.site)) && norm(p.name) !== domain(p.site).split(".")[0]) throw new Error(`its only address is on ${domain(p.site)}`);
  if (MANY.has(domain(p.site)) && norm(p.name) !== domain(p.site).split(".")[0]) throw new Error(`${domain(p.site)} would show its owner's mark, not this product's`);
  const page = await get(p.site!);
  // A site that sends us to another company is not showing this platform's mark.
  if (domain(page.url) !== domain(p.site)) throw new Error(`site leads to ${domain(page.url)}`);
  const html = page.data.toString("utf8");
  const named = [...icons(html, page.url).slice(0, 4), ...(await manifestIcons(html, page.url)).slice(0, 2)];
  const failed: string[] = [];
  // A mark on a white ground is kept in hand while the rest are tried for one with a clear ground.
  let onWhite: Fetched | undefined;
  for (const url of new Set([...named, new URL("/apple-touch-icon.png", page.url).href])) {
    try {
      const made = await fromAddress(url, p.id);
      if (whiteOnly(made)) throw new Error("white mark");
      if (made.ratio > 2.2 || made.ratio < 0.45) throw new Error("a wordmark");
      if (made.seen.ground > 0.4) {
        if (!onWhite || (made.detail ?? 0) > (onWhite.detail ?? 0)) onWhite = made;
        continue;
      }
      return made;
    } catch (e) { failed.push(`${new URL(url).pathname.split("/").at(-1)} ${(e as Error).message}`); }
  }
  if (onWhite) return onWhite;
  throw new Error(failed.join(", "));
}

// ---------------------------------------------------------------- the owner's mark

/**
 * Where a product has no mark of its own to be found, its owner's mark stands for it: it is that owner's product.
 * Never the other way round. `site` is for an owner whose short form is on its own site rather than in a set.
 */
const OWNERS: Record<string, { set: string; name: string; site?: string; url?: string; from?: string; products: string[] }> = {
  microsoft: { set: "gilbarbara", name: "Microsoft", products: ["microsoft-graph", "microsoft-fabric", "microsoft-purview", "microsoft-sentinel",
    "microsoft-partner-center", "microsoft-foundry", "dynamics-365-finance", "dynamics-365-sales", "copilot-studio", "power-automate", "microsoft-365", "bot-framework", "microsoft-advertising", "dynamics-365-business-central", "power-platform-admin", "copilot-studio-direct-line"] },
  azure: { set: "gilbarbara", name: "Microsoft Azure", products: ["azure-communication-email", "azure-resource-manager",
    "azure-ai-foundry", "azure-ai-search", "azure-ai-services", "azure-app-configuration", "azure-blob-storage", "azure-communication-services",
    "azure-container-registry", "azure-event-grid", "azure-key-vault", "azure-monitor-data", "azure-service-bus", "azure-logic-apps"] },
  google: { set: "gilbarbara", name: "Google", products: ["google-people", "google-vault", "google-merchant", "google-business-profile",
    "google-cloud-identity", "google-workspace-admin"] },
  "google-cloud": { set: "gilbarbara", name: "Google Cloud", products: ["vertex-ai"] },
  oracle: { set: "gilbarbara", name: "Oracle", url: "https://avatars.githubusercontent.com/u/4430336?s=256",
    from: "the picture of Oracle's own GitHub organisation (oracle), whose profile gives oracle.com; oracle.com itself refuses the tool", products: ["oracle", "oracle-fusion", "oracle-cloud", "oracle-health", "primavera-p6"] },
  sap: { set: "gilbarbara", name: "SAP", products: ["sap-business-bydesign", "sap-s4hana", "sap-successfactors"] },
  zoho: { set: "gilbarbara", name: "Zoho", products: ["zoho-crm", "zoho-desk", "zoho-inventory", "zoho-billing", "zoho-expense", "zoho-invoice"] },
  twilio: { set: "gilbarbara", name: "Twilio", products: ["twilio-flex"] },
  atlassian: { set: "gilbarbara", name: "Atlassian", products: ["jira-service-management"] },
  cisco: { set: "svgl", name: "Cisco", products: ["cisco-meraki", "cisco-umbrella"] },
  mastercard: { set: "gilbarbara", name: "Mastercard", products: ["finicity"] },
  adobe: { set: "gilbarbara", name: "Adobe", products: ["adobe-commerce", "marketo-engage"] },
  salesforce: { set: "gilbarbara", name: "Salesforce", products: ["salesforce-commerce-cloud", "salesforce-marketing-cloud", "agentforce"] },
  mongodb: { set: "gilbarbara", name: "MongoDB", products: ["mongodb-atlas"] },
  dropbox: { set: "gilbarbara", name: "Dropbox", products: ["dropbox-sign"] },
};

async function fromOwner(p: Platform, entries: Entry[]): Promise<Result | undefined> {
  const owner = Object.values(OWNERS).find((o) => o.products.includes(p.id));
  if (!owner) return undefined;
  const entry = entries.find((e) => e.set === owner.set && e.name === owner.name);
  if (owner.url) {
    try {
      const made = await fromAddress(owner.url, p.id);
      return await save(p, made, { from: made.from, licence: `Trade mark of its owner: ${owner.from}` });
    } catch { /* the set's mark, below */ }
  }
  if (owner.site) {
    try {
      const made = await fromSite({ id: p.id, name: owner.name, site: owner.site });
      return await save(p, made, { from: made.from, licence: "Trade mark of its owner" }, made.dark);
    } catch { /* the set's mark, below */ }
  }
  if (!entry) return undefined;
  const made = await makeSvg(await readFile(entry.path, "utf8"), p.id);
  return save(p, made, { from: entry.from, licence: entry.licence });
}

// ---------------------------------------------------------------- one platform

interface Result { logo?: Logo; loose?: string; look?: string[]; why?: string }

async function save(p: Platform, made: Made, rest: { from: string; licence: string; colour?: string }, dark?: Made): Promise<Result> {
  const look_: string[] = [];
  const file = `${p.id}.${made.ext}`;
  await writeFile(join(out, file), made.data);
  const colour = (rest.colour || made.seen.colour).toUpperCase();
  const logo: Logo = { file, colour, from: rest.from, licence: rest.licence, kind: made.kind };
  // A dark copy is kept only if it does show on a dark page.
  const shows = async (data: string | Buffer, ext: string) => (await look(data, ext, p.id)).faint <= FAINT;
  if (dark && !dark.big && await shows(dark.data, dark.ext)) {
    logo.dark = `${p.id}-dark.${dark.ext}`;
    await writeFile(join(out, logo.dark), dark.data);
  } else if (blackOnly(made) && made.ext === "svg" && made.kind === "vector") {
    const white = whitened(made.data as string);
    if (white !== made.data && await shows(white, "svg")) {
      logo.dark = `${p.id}-dark.svg`;
      await writeFile(join(out, logo.dark), white);
    }
  }
  if (made.big) look_.push("over 20 KB");
  if (made.seen.pale > 0.7 && made.seen.ground <= 0.4) look_.push(`${Math.round(made.seen.pale * 100)}% of it is pale on white`);
  if (made.ratio > 1.7 || made.ratio < 0.6) look_.push(`${made.ratio.toFixed(1)}:1, may be a wordmark`);
  return { logo, look: look_ };
}

async function one(p: Platform, choice: Choice, entries: Entry[]): Promise<Result> {
  let result: Result;
  try { result = await own(p, choice, entries); }
  catch (e) { result = { why: (e as Error).message }; }
  if (result.logo || choice.skip) return result;
  const owners = await fromOwner(p, entries);
  if (!owners?.logo) return result;
  owners.logo.owner = true;
  return owners;
}

/** The product's own mark. */
async function own(p: Platform, choice: Choice, entries: Entry[]): Promise<Result> {
  if (choice.skip) return { why: `left out by hand: ${choice.why ?? "chosen.json"}` };
  const tried: string[] = [];
  if (choice.site) {
    const made = await fromSite({ id: p.id, name: domain(choice.site).split(".")[0]!, site: choice.site });
    return save(p, made, { from: made.from, licence: choice.licence ?? "Trade mark of its owner", colour: choice.colour }, made.dark);
  }
  if (choice.url) {
    const made = await fromAddress(choice.url, p.id);
    return save(p, made, { from: made.from, licence: choice.licence ?? "Trade mark of its owner", colour: choice.colour }, choice.darkUrl ? await fromAddress(choice.darkUrl, `${p.id}-d`) : made.dark);
  }
  const list: Match[] = choice.set
    ? entries.filter((e) => e.set === choice.set && e.name === choice.name).map((entry) => ({ entry, score: 9 }))
    : matches(p, entries);
  if (choice.set && !list.length) throw new Error(`chosen.json: no "${choice.name}" in ${choice.set}`);
  // The brand's own colour: simple-icons states it, devicon next.
  const hex = choice.colour ?? matches(p, entries).filter((m) => m.score >= 0 && m.entry.hex)
    .sort((a, b) => Number(b.entry.set === "simple-icons") - Number(a.entry.set === "simple-icons"))[0]?.entry.hex;
  let heavy: { match: Match; made: Made } | undefined;
  const finish = async (match: Match, made: Made) => {
    const e = match.entry;
    const dark = e.dark ? await makeSvg(await readFile(e.dark, "utf8"), `${p.id}-d`).catch(() => undefined) : undefined;
    const result = await save(p, made, { from: e.from, licence: e.licence, colour: hex }, dark);
    return { ...result, loose: match.loose };
  };
  for (const match of list) {
    const e = match.entry;
    // Another company's address on the same name: left to the vendor's own site.
    if (match.score < 0 && p.site) { tried.push(`${e.set}: ${match.loose}`); continue; }
    try {
      const made = await makeSvg(await readFile(e.path, "utf8"), p.id, e.set === "simple-icons" ? e.hex : undefined);
      if (whiteOnly(made)) throw new Error("white mark");
      if (!choice.set && (made.ratio > (e.wordy ? 1.8 : 2.2) || made.ratio < 0.45)) throw new Error("a wordmark");
      if (made.big) { heavy ??= { match, made }; continue; }
      return await finish(match, made);
    } catch (err) { tried.push(`${e.set}: ${(err as Error).message}`); }
  }
  if (heavy) return finish(heavy.match, await asPicture(heavy.made, p.id));
  if (!p.site) return { why: tried.join("; ") || "not a product: no logo of its own" };
  try {
    const made = await fromSite(p);
    return await save(p, made, { from: made.from, licence: "Trade mark of its owner", colour: hex }, made.dark);
  } catch (err) {
    const cause = (err as Error & { cause?: { code?: string } }).cause?.code;
    return { why: [...tried, `site: ${cause ?? (err as Error).message}`].join("; ") };
  }
}

// ---------------------------------------------------------------- the run

const readJson = async <T>(file: string, otherwise: T): Promise<T> => existsSync(file) ? JSON.parse(await readFile(file, "utf8")) as T : otherwise;

const twins = new Set<string>();

async function platforms(found: string[]): Promise<Platform[]> {
  const all = new Map<string, Platform>();
  const files = [join(root, "catalogue", "platforms.json")];
  for (const dir of found) for (const f of await readdir(dir)) if (f.endsWith(".json")) files.push(join(dir, f));
  for (const file of files) {
    let data: unknown;
    try { data = await readJson<unknown>(file, []); } catch { console.log(`not yet readable: ${file}`); continue; }
    const list = Array.isArray(data) ? data : (data as { platforms?: unknown }).platforms;
    if (!Array.isArray(list)) continue;
    for (const p of list as Platform[]) {
      if (!/^[a-z0-9][a-z0-9.-]*$/.test(p?.id) || !p.name || all.has(p.id)) continue;
      // The merged list comes first: a helper's own entry under another id for the same product is not a second platform.
      const twin = [...all.values()].find((o) => o.name.toLowerCase() === p.name.toLowerCase());
      if (twin) twins.add(p.id); else all.set(p.id, p);
    }
  }
  for (const p of EXTRAS) if (!all.has(p.id)) all.set(p.id, p);
  return [...all.values()].sort((a, b) => a.id < b.id ? -1 : 1);
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

async function sheet(file: string, list: Platform[], logos: Record<string, Logo>): Promise<void> {
  const uri = async (name: string) => `data:image/${name.endsWith(".png") ? "png" : "svg+xml"};base64,${(await readFile(join(out, name))).toString("base64")}`;
  const grid = async (dark: boolean) => {
    const cells = await Promise.all(list.filter((p) => logos[p.id]).map(async (p) => {
      const logo = logos[p.id]!;
      return `<figure><img${dark && logo.tile ? ' class="tile"' : ""} src="${await uri(dark ? logo.dark ?? logo.file : logo.file)}" alt=""><figcaption>${escape(p.name)}</figcaption></figure>`;
    }));
    return `<section class="${dark ? "dark" : "light"}">${cells.join("")}</section>`;
  };
  const without = list.filter((p) => !logos[p.id]).map((p) => escape(p.name)).join(", ");
  await writeFile(file, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Patchbay logos</title><style>
body{margin:0;font:12px system-ui,sans-serif}h1,p{margin:16px}
section{display:grid;grid-template-columns:repeat(12,1fr);gap:20px 8px;padding:24px}
.light{background:#fff;color:#111}.dark{background:#0b0b0c;color:#eee}
figure{margin:0;text-align:center}img{width:40px;height:40px;object-fit:contain;padding:5px;box-sizing:content-box}.tile{background:#fff;border-radius:8px}figcaption{margin-top:6px;overflow-wrap:anywhere}
</style><h1>Logos: ${Object.keys(logos).length}</h1>${await grid(false)}${await grid(true)}<p>Without a mark: ${without || "none"}</p></html>\n`);
}

const notice = `# Logos

The marks in this folder belong to their owners. They are used only to name their owners' products, and their being
here does not mean any owner endorses or is connected with this project. Ask an owner before using a mark for anything else.

\`logos.json\` says where each file came from. The files were trimmed to the mark and stripped of anything but drawing;
a few one-colour black marks also have a white copy for dark backgrounds.

Sets used:

- [gilbarbara/logos](https://github.com/gilbarbara/logos): CC0-1.0.
- [svgl](https://github.com/pheralb/svgl): MIT, Copyright (c) 2022 Pablo Hdez.
- [devicon](https://github.com/devicons/devicon): MIT, Copyright (c) 2015 konpa.
- [Simple Icons](https://github.com/simple-icons/simple-icons): CC0-1.0; some brands set their own terms, see its DISCLAIMER.md.

Entries marked \`"owner": true\` show the mark of the company whose product it is, because no mark of the product's own
was found.

Not used: Microsoft's published icon sets (Azure, Dynamics 365, Power Platform, Fabric, Entra). Their terms permit use
"in architectural diagrams, training materials, or documentation" only, which a list of platforms is not
(https://learn.microsoft.com/en-us/azure/architecture/icons/). Google Cloud's icon page (https://cloud.google.com/icons)
states no terms for its downloads, so they are not used either.

Marks marked "Trade mark of its owner" were taken from the owner's own site. A set's licence covers its files, not the
trade marks in them.

The MIT licence, for the svgl and devicon files:

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
`;

const { values } = parseArgs({ options: { found: { type: "string", multiple: true }, sheet: { type: "string" }, only: { type: "string" } } });
await mkdir(out, { recursive: true });
const entries = await loadSets();
await buildRenderer();
const all = await platforms(values.found ?? []);
const wanted = values.only ? all.filter((p) => values.only!.split(",").includes(p.id)) : all;
const chosen = await readJson<Record<string, Choice>>(join(out, "chosen.json"), {});
const logos = await readJson<Record<string, Logo>>(join(out, "logos.json"), {});
const results = new Map<string, Result>();

let next = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (next < wanted.length) {
    const p = wanted[next++]!;
    delete logos[p.id];
    for (const f of [`${p.id}.svg`, `${p.id}.png`, `${p.id}-dark.svg`, `${p.id}-dark.png`]) await rm(join(out, f), { force: true });
    try { results.set(p.id, await one(p, chosen[p.id] ?? {}, entries)); }
    catch (e) { results.set(p.id, { why: (e as Error).message }); }
  }
}));
for (const [id, r] of results) if (r.logo) logos[id] = r.logo;
// A full run also drops the marks of platforms no longer listed.
const listed = new Set(all.map((p) => p.id));
for (const id of new Set([...twins, ...(values.only ? [] : Object.keys(logos).filter((i) => !listed.has(i)))])) {
  delete logos[id];
  for (const f of [`${id}.svg`, `${id}.png`, `${id}-dark.svg`, `${id}-dark.png`]) await rm(join(out, f), { force: true });
}

// Which marks need a small white tile on a dark page: those with a white ground of their own, and those that would
// fade into #0b0b0c with no version for dark pages.
const tiles: string[] = [];
for (const [id, logo] of Object.entries(logos)) {
  const data = await readFile(join(out, logo.file));
  let seen: Seen;
  if (logo.file.endsWith(".svg")) {
    const svg = parse(data.toString());
    seen = await look(write(svg, viewBoxOf(svg), 512), "svg", id);
  } else seen = await look(data, "png", id);
  delete logo.tile;
  const why = seen.ground > 0.4 ? "white ground" : !logo.dark && seen.faint > FAINT ? `${Math.round(seen.faint * 100)}% of it fades` : "";
  if (why) { logo.tile = true; tiles.push(`${id}: ${why}`); }
}
const sorted = Object.fromEntries(Object.entries(logos).sort(([a], [b]) => a < b ? -1 : 1));
await writeFile(join(out, "logos.json"), JSON.stringify(sorted, null, 1) + "\n");
await writeFile(join(out, "NOTICE.md"), notice);
if (values.sheet) await sheet(values.sheet, all, sorted);

const lines = (title: string, items: string[]) => { if (items.length) console.log(`\n${title} (${items.length})\n  ${items.sort().join("\n  ")}`); };
const done = [...results.values()].filter((r) => r.logo);
console.log(`${wanted.length} platforms, ${done.length} with a mark, ${wanted.length - done.length} without.`);
lines("Taken from the vendor's site, check by eye", [...results].flatMap(([id, r]) => r.logo?.licence.startsWith("Trade mark") ? [id] : []));
const bytes = new Map<string, string[]>();
for (const [id, logo] of Object.entries(sorted)) {
  const hash = createHash("sha256").update((await readFile(join(out, logo.file))).toString().replaceAll(`${id}-`, "")).digest("hex");
  bytes.set(hash, [...bytes.get(hash) ?? [], id]);
}
lines("Same mark on more than one platform", [...bytes.values()].filter((ids) => ids.length > 1).map((ids) => ids.join(", ")));
lines("On a white tile in the dark", tiles);
lines("The owner's mark, for want of the product's own", [...results].flatMap(([id, r]) => r.logo?.owner ? [id] : []));
lines("Loose matches, check by eye", [...results].flatMap(([id, r]) => r.loose ? [`${id}: ${r.loose}`] : []));
lines("Also check", [...results].flatMap(([id, r]) => r.look?.length ? [`${id}: ${r.look.join("; ")}`] : []));
lines("Without a mark", [...results].flatMap(([id, r]) => r.logo ? [] : [`${id}: ${r.why}`]));
