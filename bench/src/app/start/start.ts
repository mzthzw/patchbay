// How the application comes up. public/start.css has drawn a socket or the mark before any of this arrived; this takes it
// over where it stands and ends as the home page. It waits for what really has to answer, and any key, click or scroll ends it.
import { data } from "../../data/state.ts";
import { many } from "../../lib/words.ts";
import { advance, spring, type Spring } from "../../lib/spring.ts";
import { go, where } from "../../lib/route.ts";
import { begun } from "../begun.ts";
import { joined, shelf } from "../state.ts";
import { draw, type Look, type Name, type Stage } from "./draw.ts";
import { Leads } from "./leads.ts";
import { listen, type Cue } from "./sound.ts";
import { A, SIGN, Scene, type Point, type Set } from "./scene.ts";

type Way = "agents" | "library" | "connections" | "begin";
const find = (s: string) => document.querySelector<HTMLElement>(s), calls = () => data.get().platforms?.reduce((n, p) => n + Object.values(p.calls).reduce((a, b) => a + b, 0), 0) ?? 0;
const has: Record<Way, () => boolean> = { agents: () => !!data.get().agents, library: () => !!data.get().platforms && !!shelf.get().at, connections: () => !!joined.get().all, begin: () => true };
const answered = () => { const d = data.get(); return d.link === "up" || !!d.agents || !!d.platforms; }, lost = () => { const d = data.get(); return !answered() && (d.link === "down" || d.link === "shut" || !!d.agentsBad && !!d.platformsBad); };
const NONE = "Patchbay is not running on this machine. To start it, type patchbay in a terminal.";
/** Why nothing comes: it does not run, or it answers and says why not. */
const why = () => { const bad = data.get().agentsBad; return bad && !bad.includes("not answering") ? bad : NONE; };
/** What is known by now, each in a few words, in the order it is asked for. */
function facts(): string[] { const d = data.get(), c = joined.get().all, out: string[] = []; if (d.platforms) out.push(`${many(d.platforms.length, "platform")}, ${many(calls(), "call")}`); if (d.agents) out.push(d.agents.length ? many(d.agents.length, "agent") : "No agents yet"); if (c) { const n = new globalThis.Set(c.filter((x) => x.state === "connected").map((x) => x.platform)).size; out.push(n ? `${many(n, "platform")} signed in` : "Nothing signed in yet"); } return out; }
const waits = () => !answered() ? "Waiting for Patchbay to answer" : !data.get().platforms ? "Reading the catalogue" : !has.agents() ? "Checking the agents" : !has.connections() ? "Looking at the sign-ins" : "Opening";

/** The small line under the mark. Each thing stands long enough to be read, and only what is true is said. */
function line(box: HTMLElement) {
  const p = document.createElement("p"); let now = "", since = -1e9, told = 0; box.append(p);
  const say = (s: string, t: number) => { if (s === now) return; now = s; since = t; p.textContent = s; p.animate?.([{ opacity: 0 }, { opacity: 1 }], 120); };
  return { at(t: number, patient: number) { if (lost()) return say(why(), t); if (now === NONE) since = -1e9; if (t - since < 330) return; const f = facts(); if (told < f.length) return say(f[told++]!, t); if (t > patient && t - since > 600) say(waits(), t); }, gone: () => { p.animate?.([{ opacity: getComputedStyle(p).opacity }, { opacity: 0 }], { duration: 160, fill: "forwards" }); } };
}
/** Somebody who has no agent and never saw the first questions ends at the first of them. Nothing on the page is measured while this is open. */
let asking = false;
function newcomer(always = false) {
  if (where.get().path !== "/" || begun.get().started && !always) return; asking = true; let stop = () => {};
  const look = () => { const d = data.get(); if (!d.agents && !d.agentsBad || !asking) return; asking = false; queueMicrotask(() => stop()); if (where.get().path === "/" && d.agents && (always || !d.agents.length)) go("/begin", "replace"); }; stop = data.on(look); look();
}
/** The page it ends at is there and stands still: the one before it has gone, and nothing on it moves any more. */
const stands = () => { if (asking) return false; const all = document.querySelectorAll<HTMLElement>("[data-page]"), t = all[0]?.style.transform; return all.length === 1 && (!t || t === "none") && !!find(where.get().path === "/begin" ? ".begin-line" : ".hub"); };
/** Heard once, when it is over or when nothing answers. */
const heard = document.createElement("p"); const tell = (s: string) => { if (!heard.isConnected) { heard.className = "sr"; heard.setAttribute("role", "status"); document.body.append(heard); } setTimeout(() => { heard.textContent = s; }, 60); };
function over() { const d = document.documentElement; delete d.dataset.start; find("#start")?.remove(); find("#start-under")?.remove(); try { if (location.pathname === "/" || location.pathname === "/begin") localStorage.setItem("patchbay.day", new Date().toDateString()); sessionStorage.setItem("patchbay.open", "1"); } catch { /* A browser that keeps nothing starts in full each time. */ } }
const ENDS = ["keydown", "pointerdown", "wheel", "touchmove"] as const;
/** Calls `fn` each frame until it says it is done. */
const each = (fn: (now: number) => boolean) => { const on = (now: number) => { if (!fn(now)) requestAnimationFrame(on); }; requestAnimationFrame(on); };

export function start() {
  const kind = document.documentElement.dataset.start; if (!kind || !find("#start")) return;
  if (kind === "plug") { over(); return each(() => { const svg = find(".brand svg"); svg?.animate?.([{ transform: "translateY(-9px)", opacity: 0 }, { transform: "translateY(1.5px)", opacity: 1, offset: .62, easing: "ease-out" }, { transform: "none", opacity: 1 }], { duration: 200, easing: "cubic-bezier(.4, 0, .7, 1)" }); return !!svg; }); }
  newcomer(!!import.meta.env?.DEV && /[?&]start=first/.test(location.search)); if (kind === "fade") return fade(); play(kind === "short" ? "short" : "day");
}

/** For those who asked for less movement: the mark, and then the page. */
function fade() {
  const box = find("#start")!, says = line(box); let off = false, first = 0, said = false; const end = () => { if (off) return; off = true; for (const e of ENDS) removeEventListener(e, end); const a = box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" }); box.style.pointerEvents = "none"; a.finished.then(over, over); tell(facts().join(". ")); };
  for (const e of ENDS) addEventListener(e, end, { passive: true }); each((now) => { first ||= now; if (off) return true; if (lost() && !said) { said = true; tell(why()); } says.at(now - first, 700); if (stands() && answered()) end(); return off; });
}

/** How fast the first start of a day goes against the physics: slow enough to be watched. */
const PACE = .78;
interface Shown { el: HTMLElement; s: Spring; when: () => boolean }
function play(kind: "day" | "short") {
  const box = find("#start")!, canvas = document.createElement("canvas"), behind = document.createElement("canvas"), g = canvas.getContext("2d"), under = behind.getContext("2d"), says = line(box); if (!g || !under) return over(); behind.id = "start-under"; behind.setAttribute("aria-hidden", "true");
  const ask = import.meta.env?.DEV ? new URLSearchParams(location.search).get("start") ?? "" : "", rate = Number(/([\d.]+)x/.exec(ask)?.[1] ?? 1) || 1; let stop = Number(/at:(\d+)/.exec(ask)?.[1] ?? Infinity);
  let scene: Scene | null = null, leads: Leads | null = null, stage: Stage | null = null, first = 0, was = 0, fast = false, off = false, said = false, open = false, slowest = 0, work = 0, frames = 0; const shown: Shown[] = []; let rows: { el: HTMLElement; way: Way }[] = [], ready = false; const sound = kind === "day" ? listen() : null, told = new globalThis.Set<Cue>(), cue = (what: Cue, now: unknown) => { if (now && !told.has(what)) { told.add(what); if (!fast) sound?.cue(what); } };
  document.fonts.load('700 15px "Schibsted Grotesk"', "Patchbay").then(() => { ready = true; }, () => { ready = true; });

  /** Everything is measured here, once, before it moves. */
  const set = () => {
    const brand = find(".brand"), svg = find(".brand svg"); if (!brand || !svg) return false; const w = innerWidth, h = innerHeight, m = svg.getBoundingClientRect(), css = getComputedStyle(document.documentElement), dpr = Math.min(2, devicePixelRatio || 1), v = (n: string) => css.getPropertyValue(n).trim(), ink = v("--ink"); if (!ink || !m.width) return false;
    const span = brand.querySelector("span"), seen = !!span && span.getBoundingClientRect().width > 1, face = getComputedStyle(brand), font = `${face.fontWeight} ${face.fontSize} ${face.fontFamily}`, name: Name = { letters: [], y: 0 }; g.font = font;
    if (seen) { const text = span!.firstChild!, r = document.createRange(), dot = document.createElement("i"); dot.style.cssText = "display:inline-block;width:0;height:0"; span!.append(dot); name.y = dot.getBoundingClientRect().bottom; dot.remove(); [...text.textContent!].forEach((is, i) => { r.setStart(text, i); r.setEnd(text, i + 1); name.letters.push({ is, x: r.getBoundingClientRect().left }); }); }
    else { let x = m.right + 8; for (const is of "Patchbay") { name.letters.push({ is, x }); x += g.measureText(is).width - .225; } name.y = m.top + m.height / 2 + 5; }
    const mark = { x: m.left + m.width / 2, y: m.top + m.height / 2, w: m.width }, s = kind === "day" ? Math.min(11, w * .022) * 22 / m.width : Math.min(5.6, w * .0075) * 22 / m.width, k = m.width / SIGN * s, last = name.letters.at(-1)!;
    const where: Set = { w, h, kind, mark, brand: seen ? span!.getBoundingClientRect().right - m.left : m.width, word: last.x + g.measureText(last.is).width - m.left, from: kind === "day" ? { x: w / 2 + (SIGN / 2 - A.x) * k, y: h * .46 + (SIGN / 2 - A.y) * k, s } : { x: w / 2, y: h * .46, s } };
    const look: Look = { ink, ground: v("--ground"), rim: v("--edge"), jack: v("--jack"), font, one: v("--agents"), two: v("--connections"), ways: [] }; canvas.width = behind.width = Math.round(w * dpr); canvas.height = behind.height = Math.round(h * dpr); document.body.prepend(behind); stage = { g, under, dpr, set: where, look, name, r: 5, to: [] }; scene = new Scene(where); return true;
  };
  /** The page as it stands, out of sight until its turn. */
  const page = () => {
    if (leads || !scene || !stage) return; const s = scene; const line = find(".begin-line"); rows = line ? [{ el: line, way: "begin" }] : [...document.querySelectorAll<HTMLElement>("[data-way]")].map((el) => ({ el, way: el.dataset.way as Way }));
    const css = getComputedStyle(document.documentElement), to: Point[] = rows.map(({ el }) => { const b = el.querySelector(".jack, .begin-jack")!.getBoundingClientRect(); stage!.r = b.width / 2 - 2; return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }); stage.to = to; stage.look.ways = rows.map((r) => css.getPropertyValue(`--${r.way}`).trim() || stage!.look.ink); leads = new Leads(to, kind === "short", stage.r + 2);
    const add = (el: Element | null, when: () => boolean) => { if (el instanceof HTMLElement) shown.push({ el, s: spring(0), when }); }, after = (ms: number) => () => quick ? !!s.back && s.t >= s.back + ms : clears(ms); let land = 0, clear = 0; /** The words come up once the sign has passed over where they stand. */ const clears = (ms: number) => { if (s.near) clear ||= s.t; return !!clear && s.t >= clear + ms; }; const lands = (ms: number) => () => { if (s.landing) land ||= s.t; return !!land && s.t >= land + ms; };
    const quick = kind === "short"; add(find(".begin-line + div"), after(0)); for (const x of [".tabs", ".bay", ".cables", ".under"]) if (line) add(find(x), after(quick ? 0 : 140)); add(find(".hub-ask"), after(0)); add(find(".hub-carry"), after(quick ? 0 : 70)); for (const el of document.querySelectorAll(".hub > :not(.hub-ask, .hub-carry, nav)")) add(el, after(quick ? 0 : 240)); add(find(".top"), lands(0)); let i = 1; for (const el of document.querySelectorAll(".top > :not(.brand, .places), .places > *")) add(el, lands(quick ? 0 : 22 * i++));
    for (const { el } of shown) { el.style.transition = "none"; el.style.opacity = "0"; el.style.willChange = "opacity"; } for (const { el } of rows) { el.style.opacity = "0"; el.style.willChange = "opacity, transform"; } if (fast) leads.hurry();
  };
  const end = () => { if (off) return; off = true; for (const e of ENDS) removeEventListener(e, hurry); removeEventListener("resize", end); for (const { el } of [...shown, ...rows]) { el.style.opacity = el.style.transform = el.style.willChange = el.style.transition = ""; } over(); sound?.over(); tell(lost() ? NONE : facts().join(". ")); if (ask) console.info(`start: ${frames} frames, slowest ${slowest.toFixed(1)} ms apart, most work in one ${work.toFixed(1)} ms`); };
  const hurry = (e?: Event) => { if (stop < Infinity && e instanceof KeyboardEvent && e.key === "ArrowRight") { stop += 50; return; } if (e instanceof KeyboardEvent && ["Shift", "Control", "Alt", "Meta"].includes(e.key)) return; stop = Infinity; if (!fast) sound?.hush(); fast = true; box.style.pointerEvents = "none"; if (scene) { if (stands()) page(); scene.hurry(); leads?.hurry(); } };
  for (const e of ENDS) addEventListener(e, hurry, { passive: true }); addEventListener("resize", end);

  each((now) => {
    if (off) return true; first ||= now; const real = now - first; if (!scene) { if (!ready && real < 250 || !set()) { was = now; return false; } box.querySelector("svg")!.replaceWith(canvas); if (fast) hurry(); }
    const s = scene!, from = performance.now(), gap = now - was, away = lost(); was = now; if (frames++ > 1) slowest = Math.max(slowest, gap); let dt = Math.min(.034, gap / 1000) * rate * (kind === "day" && !fast ? PACE : 1); if (stop < Infinity) dt = s.t < stop ? Math.min(1 / 60, (stop - s.t) / 1000) : 0;
    if (!leads && answered() && stands()) page(); if (away && !said) { said = true; tell(NONE); }
    if (dt > 0) { const n = Math.max(1, Math.ceil(dt / .006)), h = dt / n, got = rows.map((r) => has[r.way]()); for (let i = 0; i < n; i++) { s.step(h, { go: !!leads, lost: away }); leads?.step(h, { from: s.foot, off: kind === "day" ? s.near : !!s.back, landed: s.landing, ready: got }); cue("down", !away && (sound?.ready() || s.t > 120)); cue("in", s.a.in); cue("along", s.sent); cue("joined", s.joined); cue("back", s.back); leads?.all.forEach((l, i) => cue(`lead${i}` as Cue, l.in)); cue("off", leads?.going); } }
    if (s.back && !open) { open = true; box.style.background = "none"; says.gone(); } if (!open && (kind !== "day" || away || s.t > 1700)) says.at(s.t, 700);
    for (const p of shown) if (p.s.x !== 1) { if (fast || p.when()) p.s.to = 1; if (advance(p.s, dt, fast ? 34 : 19, 1, .004)) p.el.style.opacity = p.s.x.toFixed(3); } leads?.all.forEach((l, i) => { const el = rows[i]!.el; el.style.opacity = l.shown.x.toFixed(3); el.style.transform = l.dip.x ? `translateY(${l.dip.x.toFixed(2)}px)` : ""; });
    draw(stage!, s, leads); work = Math.max(work, performance.now() - from); if (s.home && (!leads || leads.done) && shown.every((p) => p.s.x === 1) && stop === Infinity) end(); return off;
  });
}
