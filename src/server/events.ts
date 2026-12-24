// What every open page hears, numbered. The last two thousand are kept, so that a page that was away asks for those it missed.
import type { ServerResponse } from "node:http";
import type { Told } from "../cli/types.ts";
import type { Event } from "./api.ts";

const KEEP = 2000, BEAT = 20_000;
export class Events {
  #n: number; #kept: Event[] = []; #open = new Map<ServerResponse, (e: Event) => boolean>(); #beat: NodeJS.Timeout;
  /** Numbers go on from the clock, so that a page open over a restart does not take new events for old ones. */
  constructor(from = Date.now()) { this.#n = from; this.#beat = setInterval(() => { for (const r of this.#open.keys()) r.write(": here\n\n"); }, BEAT); this.#beat.unref(); }
  tell(told: Told): Event {
    const e = { n: ++this.#n, at: Date.now(), ...told } as Event, line = wire(e);
    this.#kept.push(e); if (this.#kept.length > KEEP) this.#kept.splice(0, this.#kept.length - KEEP);
    // A page that has stopped reading is let go; it comes back for what it missed.
    for (const [r, may] of this.#open) if (may(e)) { if (r.writableLength > 8_000_000) { r.destroy(); this.#open.delete(r); } else r.write(line); }
    return e;
  }
  since(n: number): Event[] { return this.#kept.filter((e) => e.n > n); }
  /** `after`: the last it had. None: from now on, with what is still going on told by the pages' own first reads. */
  open(r: ServerResponse, after: number, may: (e: Event) => boolean): void {
    r.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" });
    r.write("retry: 1000\n: here\n\n");
    for (const e of this.since(after)) if (may(e)) r.write(wire(e));
    this.#open.set(r, may); r.on("close", () => this.#open.delete(r));
  }
  /** Ends the pages of somebody who may no longer look. */
  drop(which: (r: ServerResponse) => boolean): void { for (const r of [...this.#open.keys()]) if (which(r)) { r.end(); this.#open.delete(r); } }
  get pages() { return this.#open.size; }
  close(): void { clearInterval(this.#beat); this.drop(() => true); }
}
const wire = (e: Event) => `id: ${e.n}\ndata: ${JSON.stringify(e)}\n\n`;
