// What one address of the server is made of. Every part of Patchbay may keep its own in src/<part>/routes.ts and export them as
// `routes`: they are found and mounted from there, behind the same door, with no list to add to.
import type { Shop } from "../cli/engine.ts";
import type { Told } from "../cli/types.ts";
import type { Me, Right } from "./api.ts";
import type { Books } from "./books.ts";
import type { Work } from "./work.ts";
import type { Lane } from "./apart.ts";

export interface Ask {
  method: string; path: string;
  /** From the address: ":name", and "*path" for all that is left. */
  at: Record<string, string>;
  q: URLSearchParams;
  /** What was sent, as JSON. A body that is not is refused before a route sees it. */
  body: any;
  /** What was sent, as it came. */
  bytes: Buffer;
  /** The revision in If-Match. Throws 428 where there is none. */
  from(): string;
  who: Me;
}
export interface World extends Omit<Shop, "tell"> {
  books: Books;
  work: Work;
  /** To every open page. An agent's events reach only those who may see it. */
  tell(e: Told): void;
  signal: AbortSignal;
}
export interface Route {
  /** "GET /api/agents/:name/files/*path". One named in full goes before one with a blank. */
  at: string;
  /**
   * Who may. Absent: a GET is for all, a write under /api/agents/:name for those who may change that agent, and any other
   * write for the owner. "try": also for those who may only try it. "owner": nobody else, reads included.
   */
  may?: Right | "owner";
  /** The most that may be sent, in bytes. Absent: two million. */
  most?: number;
  /**
   * Done on a thread of its own, so that the server goes on answering: "look" for what a page waits for, "work" for what may take
   * many seconds. For all that reads, checks or plays an agent. It has the repo and the books there, and nothing of what only this
   * thread holds: conversations, sign-ins that are under way, a coding agent at work.
   */
  apart?: Lane | ((ask: Ask, world: World) => Lane | undefined);
  /** What it gives goes out as JSON. */
  run(ask: Ask, world: World): unknown;
}

/** Bytes in place of JSON. */
export class Bytes { readonly data: Uint8Array; readonly type: string; constructor(data: Uint8Array, type = "application/octet-stream") { this.data = data; this.type = type; } }
/** JSON that is written already. */
export class Json { readonly text: string; constructor(text: string) { this.text = text; } }
/** An answer with another number than 200, and all that goes in it. */
export class Refusal extends Error { readonly status: number; readonly more: Record<string, unknown>; constructor(status: number, says: string, more: Record<string, unknown> = {}) { super(says); this.status = status; this.more = more; } }
export const nowhere = (says: string, next: string[] = []) => new Refusal(404, says, next.length ? { next } : {});

/** Finds the route for an address. */
export function matcher(routes: readonly Route[]) {
  const all = routes.map((r) => { const [method, path] = r.at.split(" ") as [string, string]; return { r, method, parts: path.split("/") }; });
  const rank = (p: string[]) => p.map((x) => (x.startsWith("*") ? "2" : x.startsWith(":") ? "1" : "0")).join("");
  all.sort((a, b) => (rank(a.parts) < rank(b.parts) ? -1 : 1));
  return (method: string, path: string): { route: Route; at: Record<string, string> } | { methods: string[] } => {
    const parts = path.split("/"), methods: string[] = [];
    each: for (const x of all) {
      const at: Record<string, string> = {}, open = x.parts.at(-1)!.startsWith("*");
      if (open ? parts.length < x.parts.length : parts.length !== x.parts.length) continue;
      for (const [i, p] of x.parts.entries()) {
        if (p.startsWith("*")) { at[p.slice(1)] = parts.slice(i).join("/"); break; }
        if (p.startsWith(":")) { if (!parts[i]) continue each; at[p.slice(1)] = parts[i]!; } else if (p !== parts[i]) continue each;
      }
      if (x.method === method) return { route: x.r, at };
      methods.push(x.method);
    }
    return { methods };
  };
}
