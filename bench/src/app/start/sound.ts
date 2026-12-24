// The sounds of the start, made here out of tones and noise, so there is no file to fetch and nothing to license. A
// browser keeps a page silent until somebody has pressed something on it: then this says nothing, rather than say it late.
export type Cue = "down" | "in" | "along" | "joined" | "back" | "lead0" | "lead1" | "lead2" | "off";
const KEY = "patchbay.sound";
export const wanted = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
export function want(on: boolean) { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* A browser that keeps nothing has it on each time. */ } }

/** The same noise each time, so the start always sounds the same. */
function noise(c: BaseAudioContext, seconds: number, fall = 0, seed = 7) { const n = Math.ceil(c.sampleRate * seconds), b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let x = seed + ch * 101; for (let i = 0; i < n; i++) { x = (x * 48271) % 2147483647; d[i] = (x / 1073741823.5 - 1) * (fall ? Math.exp(-i / c.sampleRate / fall) : 1); } } return b; }

export class Sound {
  private readonly c: BaseAudioContext; private readonly out: GainNode; private readonly room: GainNode; private readonly hiss: AudioBuffer;
  constructor(c: BaseAudioContext) {
    this.c = c; this.out = c.createGain(); this.out.gain.value = .8; const hold = c.createDynamicsCompressor(); hold.threshold.value = -10; hold.ratio.value = 4; hold.attack.value = .002; hold.release.value = .16; this.out.connect(hold).connect(c.destination);
    this.room = c.createGain(); this.room.gain.value = .2; const far = c.createConvolver(), dull = c.createBiquadFilter(); far.buffer = noise(c, 1.5, .3, 31); dull.type = "lowpass"; dull.frequency.value = 4200; this.room.connect(far).connect(dull).connect(this.out); this.hiss = noise(c, 1.2);
  }
  /** Rises to `top` in `up` seconds and dies away in `down`, a little left or right. */
  private shape(at: number, top: number, up: number, down: number, side = 0) { const g = this.c.createGain(), p = this.c.createStereoPanner(); p.pan.value = side; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(top, at + up); g.gain.setTargetAtTime(0, at + up, down / 4); g.connect(p); p.connect(this.out); p.connect(this.room); return g; }
  private tone(at: number, hz: number, top: number, up: number, down: number, { to = hz, bend = .05, kind = "sine" as OscillatorType, side = 0 } = {}) { const o = this.c.createOscillator(); o.type = kind; o.frequency.setValueAtTime(hz, at); if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, at + bend); o.connect(this.shape(at, top, up, down, side)); o.start(at); o.stop(at + up + down * 2); }
  private air(at: number, kind: BiquadFilterType, hz: number, q: number, top: number, up: number, down: number, { to = hz, bend = .1, side = 0 } = {}) { const s = this.c.createBufferSource(), f = this.c.createBiquadFilter(); s.buffer = this.hiss; s.loop = true; f.type = kind; f.Q.value = q; f.frequency.setValueAtTime(hz, at); if (to !== hz) f.frequency.exponentialRampToValueAtTime(to, at + bend); s.connect(f).connect(this.shape(at, top, up, down, side)); s.start(at); s.stop(at + up + down * 2); }
  /** A plug going home: the tip on the spring, the spring letting go, and the weight of it. */
  private plug(at: number, size: number, side = 0) {
    this.air(at, "bandpass", 3100, 1.1, .85 * size, .001, .035, { side }); this.air(at + .022, "bandpass", 1900, 1.6, .6 * size, .001, .05, { side });
    this.tone(at + .02, 210, .75 * size, .002, .2, { to: 62, bend: .07, side }); this.tone(at + .022, 1240, .09 * size, .001, .16, { side }); this.tone(at + .022, 2130, .05 * size, .001, .1, { side });
  }
  cue(what: Cue) {
    const at = this.c.currentTime + .004;
    if (what === "down") this.air(at, "bandpass", 240, .8, .16, .3, .22, { to: 900, bend: .42 });
    else if (what === "in") this.plug(at, 1);
    else if (what === "along") this.air(at, "bandpass", 420, 1.4, .3, .12, .22, { to: 2400, bend: .3, side: .15 });
    else if (what === "joined") {
      this.plug(at, .8, .15);
      // Both ends are in, so there is a note: an open fifth, with one more above it, that opens and dies away slowly.
      [[73.42, .3], [146.83, .2], [220, .15], [329.63, .1], [440, .055]].forEach(([hz, top], i) => { for (const off of [-1, 1]) this.tone(at + .03 + i * .035, hz! * (1 + off * .0016), top! * .6, .09 + i * .03, 2.1 - i * .15, { kind: i ? "triangle" : "sine", side: off * .35 }); });
    }
    else if (what === "back") this.air(at, "bandpass", 1500, .7, .2, .2, .4, { to: 380, bend: .6, side: -.2 });
    else if (what === "off") this.air(at, "highpass", 3800, .7, .07, .03, .22, { to: 7000, bend: .2, side: -.35 });
    else { const i = Number(what[4]); this.plug(at, .32, -.35); this.tone(at + .015, [587.33, 739.99, 880][i]!, .15, .003, .75, { side: -.25 }); this.tone(at + .015, [1174.66, 1479.98, 1760][i]!, .04, .002, .4, { side: -.25 }); }
  }
  /** Somebody went on before it was over. */
  hush() { const g = this.out.gain, at = this.c.currentTime; g.setValueAtTime(g.value, at); g.setTargetAtTime(0, at, .05); }
}

/** Sound, if it is wanted and this browser lets a page make any before it has been pressed. */
export function listen(): { cue: (what: Cue) => void; ready: () => boolean; hush: () => void; over: () => void } {
  let c: AudioContext | null = null, s: Sound | null = null; if (wanted() && typeof AudioContext !== "undefined") try { c = new AudioContext(); s = new Sound(c); } catch { c = s = null; }
  return { cue: (what) => { if (c?.state === "running") s!.cue(what); }, ready: () => c?.state === "running", hush: () => s?.hush(), over: () => { const was = c; if (was) setTimeout(() => void was.close().catch(() => {}), 3000); } };
}
/** The full start again, from Settings. */
export function again() { try { localStorage.removeItem("patchbay.day"); sessionStorage.removeItem("patchbay.open"); } catch { /* Then it is the start this browser always gives. */ } location.assign("/"); }
