// Which case is being played in the picture, and where it comes from: a test as it last went or as it says it should go, a
// case typed in and tried here, and any of them with one thing different.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Blueprint, Test } from "../../../src/blueprint/types.ts";
import { between, graph, planned, testFor, type Known, type Path, type Play, type WhatIf } from "../../../src/path/index.ts";
import { ask } from "../data/api.ts";
import { change, data, nameOf, notice } from "../data/state.ts";
import { learn, paths } from "./data.ts";
import { Player } from "./player.ts";
import type { Scene } from "./scene.ts";

const e = encodeURIComponent, words = (x: unknown) => x instanceof Error ? x.message : String(x);
/** What of a case is in this path. Steps that are not there any more are counted. */
export function fitted(p: Path, q: Play): Play {
  const g = graph(p), beats: Play["beats"] = []; let lost = q.lost;
  for (const b of q.beats) { if (!g.by.has(b.station)) { lost++; continue; } const last = beats.at(-1), whole = b.lines.every((l) => g.line.has(l)); beats.push(whole ? b : { ...b, lines: last ? (between(g, last.station, b.station) ?? []).map((l) => l.id) : [] }); }
  return { ...q, beats, lost };
}
/** As it should go with one thing different, the platform by its name. */
export const changed = (p: Path, t: Test, w: WhatIf | null): Play => { const q = planned(p, t, w ?? undefined); return w && "platform" in w ? { ...q, beats: q.beats.map((b) => b.made ? { ...b, made: `${nameOf(w.platform)} ${w.does}` } : b) } : q; };
/** Where there is no test yet: one that goes as far as the usual way does. */
export function first(p: Path, b: Blueprint, known: Known): Test | null {
  const on = p.usual[0]?.stations ?? [], lines = on.flatMap((id, i) => i ? p.lines.filter((l) => l.from === on[i - 1] && l.to === id) : []);
  for (const l of lines.toReversed().slice(0, 12)) { const t = testFor(p, l.id, b, known); if (t) return { ...t, name: "The usual way" }; } return null;
}
/** The same name twice would take the place of the test that has it. */
export const named = (t: Test, b: Blueprint): Test => { let name = t.name, n = 2; while (b.tests.some((x) => x.name === name)) name = `${t.name} (${n++})`; return name === t.name ? t : { ...t, name }; };

export interface Playing { player: Player; busy: boolean; /** The test is in the agent, not only here. */ kept: (t: Test | null) => boolean; test: (t: Test) => void; run: () => void; say: (body: { say: string } | { event: unknown }) => Promise<string | null>; what: (w: WhatIf | null) => void; keep: (t: Test) => Test }
export function usePlaying(scene: Scene, path: Path, b: Blueprint | null, on: boolean): Playing {
  const player = useMemo(() => new Player(scene), [scene]), [busy, setBusy] = useState(false), n = useRef(0), now = useRef({ path, b }); now.current = { path, b }; const at = `/agents/${e(path.agent)}/path`;
  useEffect(() => { player.begin(); return () => player.end(); }, [player]); useEffect(() => { if (!on) { n.current++; setBusy(false); player.stop(); } }, [on, player]);
  // Changed while a case is on: it stays at its place in what there is now.
  const was = useRef(path); useEffect(() => { if (was.current === path) return; const same = was.current.agent === path.agent; was.current = path; const s = player.shown.get(); if (!s.play) return; if (!same) return player.stop(); const t = s.test && (b?.tests.find((x) => x.name === s.test!.name) ?? s.test); player.load(s.play.planned && t ? changed(path, t, s.what) : fitted(path, s.play), { test: t, what: s.what, keep: s.i, still: !s.on }); }, [path]);
  const kept = (t: Test | null) => !!t && !!now.current.b?.tests.some((x) => x.name === t.name), fresh = () => { const { agent } = data.get(); if (agent) void learn(path.agent, agent.revision, true); };
  const tried = async (run: string, more: { test?: Test | null; what?: WhatIf | null }, me: number) => { const p = await ask<Play>("GET", `${at}/play?try=${e(run)}`); if (me === n.current) player.load(fitted(now.current.path, p), more); };
  return {
    player, busy, kept,
    test(t) { const me = ++n.current; if (!kept(t) || data.get().sketch || data.get().saving) { player.load(planned(path, t), { test: t }); return; } setBusy(true); void ask<Play>("GET", `${at}/play?test=${e(t.name)}`).catch(() => planned(now.current.path, t)).then((p) => { if (me !== n.current) return; setBusy(false); player.load(fitted(now.current.path, p), { test: t }); }); },
    run() {
      const { test, what } = player.shown.get(); if (!test) return; const me = ++n.current; player.pause(); setBusy(true);
      void ask<{ run: string } | { says: string }>("POST", `${at}/try`, { test: test.name, ...(what ? { whatIf: what } : {}) }).then((r) => "says" in r ? notice(r.says) : tried(r.run, { test, what }, me)).then(fresh, (x) => notice(`Not run. ${words(x)}`, { bad: true })).finally(() => { if (me === n.current) setBusy(false); });
    },
    async say(body) { const me = ++n.current; setBusy(true); try { const r = await ask<{ run: string } | { says: string }>("POST", `${at}/try`, body); if ("says" in r) return r.says; await tried(r.run, {}, me); fresh(); return null; } catch (x) { return words(x); } finally { if (me === n.current) setBusy(false); } },
    what(w) {
      const s = player.shown.get(), t = s.test; if (!t) return; n.current++; setBusy(false); const p = changed(path, t, w), old = s.play?.beats ?? [];
      // It goes on from the last place that both have.
      let i = 0; while (i < s.i && p.beats[i + 1] && p.beats[i + 1]!.station === old[i + 1]?.station) i++; player.load(p, { test: t, what: w, keep: w && "station" in w ? Math.max(i, p.beats.findIndex((x) => x.made)) : i });
    },
    keep(t) { const name = named(t, now.current.b!); change({ tests: { [name.name]: name } }, `Made a test: ${name.name}`); if (player.shown.get().play) player.shown.set({ test: name }); return name; },
  };
}
export const useTaken = (agent: string) => paths.use((s) => s.of[agent]?.taken ?? null);
