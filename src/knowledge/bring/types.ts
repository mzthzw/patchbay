// What a source gives a build: a list of what is there, each with a mark that changes when it does, and a way to open one.
import type { Doc } from "../read/types.ts";

export interface Item {
  /** Its place in the source: a path, an address, or an id. */
  path: string;
  /** Changes when the item does. Absent: open it to know. */
  mark?: string;
  /** Marks it by what is in it: the same sum means the same, whatever `mark` says. */
  open(before?: Before): Promise<Opened>;
}
/** What was kept from the last time. */
export interface Before { mark: string; was?: Record<string, string | number> }
export type Opened =
  | { is: "doc"; doc: Doc; mark: string; was?: Record<string, string | number>; may?: Record<string, unknown>; /** Found on the way: files inside a file. */ inside?: { name: string; doc: Doc }[]; bytes?: number }
  /** As it was. `mark` is written anew. */
  | { is: "same"; mark: string; was?: Record<string, string | number> }
  | { is: "left"; why: string; mark?: string; /** Left for now: what was read before still counts. */ keep?: true }
  | { is: "gone" };

export interface Listing {
  items: AsyncIterable<Item> | Iterable<Item>;
  /** Not everything was listed, so what is not here may still exist. Asked once the items are done. */
  whole(): boolean | string;
  /** Things there that were not taken, and why. Asked once the items are done. */
  left(): { what: string; why: string }[];
}
