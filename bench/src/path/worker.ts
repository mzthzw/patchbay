import { SIZE } from "../../../src/path/index.ts";
import { works, type Job } from "./work.ts";

const take = works(SIZE.font), here = globalThis as unknown as { onmessage: ((e: { data: Job }) => void) | null; postMessage(v: unknown): void };
here.onmessage = (e) => { const a = take(e.data); if (a) here.postMessage(a); };
