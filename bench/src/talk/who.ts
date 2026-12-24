import type { Kind } from "../../../src/talk/types.ts";

/** What one who can answer is called here. A product's name is only there to tell two sessions apart. */
export const called = (kind: Kind, name: string, sessions: number) => kind === "joined" && sessions === 1 ? "Your terminal session" : kind === "started" ? "A session started here" : name;
