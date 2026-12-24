// Where things are, and the downloaded files as the readers want them.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Files } from "./read/kit.ts";
import type { Platform, Source } from "../src/catalogue/types.ts";

export const ROOT = join(import.meta.dirname, "..");
export const CATALOGUE = join(ROOT, "catalogue");
export const RAW = join(CATALOGUE, "raw");
export const OWN = join(ROOT, "own");

export interface Held { main: string; mains?: string[]; files: Record<string, string>; /** Parts it points at that could not be had. */ gone?: string[] }
export const held = (id: string): Held | undefined => {
  const at = join(RAW, id, "files.json");
  return existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : undefined;
};
export function rawFiles(id: string): Files {
  const list = held(id);
  if (!list) throw new Error(`${id} has not been pulled`);
  return { main: list.main, ...(list.mains ? { mains: list.mains } : {}), text: (url) => (Object.hasOwn(list.files, url) ? readFileSync(join(RAW, id, list.files[url]!), "utf8") : undefined), all: () => Object.keys(list.files) };
}
export const readJson = <T>(name: string): T => JSON.parse(readFileSync(join(CATALOGUE, name), "utf8")) as T;
export const platforms = () => readJson<Platform[]>("platforms.json");
/** Platforms people added from files of their own (tools/own.ts). */
export const ownPlatforms = (): Platform[] => { const at = join(OWN, "platforms.json"); return existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) as Platform[] : []; };
export const sources = () => readJson<Source[]>("sources.json");
