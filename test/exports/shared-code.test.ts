// An agent's own code may be in several files, and one may read another. Each step has to have all that it needs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { codeParts } from "../../src/exports/tool.ts";

const run = (parts: string[], last: string) => new Function(`"use strict"; const state = 1, open = 2, due = 3; ${parts.join("\n")}\nreturn ${last};`)();
const FILES = {
  "code/due.ts": 'import guard, { LIMIT as most } from "./private.ts";\nimport { MIN, plus, type Span } from "./lib.ts";\nexport default function due({ n }: { n: number }): number { const s: Span = { n }; return guard(plus(s.n) + most) * MIN; }',
  "code/private.ts": 'import {\n  plus,\n} from "./lib.ts";\nexport const LIMIT = 10;\nexport default (n: number) => plus(n);',
  "code/lib.ts": "export type Span = { n: number };\nexport const HOUR = 60, MIN = 2;\nexport function plus(n: number) { return n + 1; }",
};
test("a file goes with the files it reads, each of them once and before it is needed", () => {
  const parts = codeParts(["code/due.ts", "code/private.ts"], FILES);
  assert.deepEqual(parts.map((p) => /\/\*\* (\S+)/.exec(p)![1]), ["code/lib.ts", "code/private.ts", "code/due.ts"]);
  assert.equal(run(parts, "dueFile({ n: 1 })"), 26); assert.equal(run(parts, "privateFile(1)"), 2);
});
test("what a file sets up below its first function is there when it is needed", () => {
  const files = { "code/tell.ts": 'export default function tell(n: number) { return again(n); }\nexport const word = "is";\nconst again = (n: number): string => (n ? tell(n - 1) : `it ${word} so`);', "code/use.ts": 'import tell, { word } from "./tell.ts";\nexport default async function* () { yield word + tell(2); }' };
  assert.equal(run(codeParts(["code/tell.ts"], files), "tellFile(2)"), "it is so");
  assert.equal(run(codeParts(["code/use.ts"], files), "typeof useFile().next"), "function");
});
test("what cannot be carried is said by name", () => {
  assert.throws(() => codeParts(["code/a.ts"], { "code/a.ts": 'import { x } from "left-pad";\nexport default x;' }), /code\/a\.ts needs “left-pad”/);
  assert.throws(() => codeParts(["code/a.ts"], { "code/a.ts": 'import { x } from "./b.ts";\nexport default x;' }), /code\/b\.ts is not there/);
  assert.throws(() => codeParts(["code/a.ts"], { "code/a.ts": 'import b from "./b.ts";\nexport default b;', "code/b.ts": 'import a from "./a.ts";\nexport default a;' }), /read each other/);
  assert.throws(() => codeParts(["code/a.ts"], { "code/a.ts": 'import * as b from "./b.ts";\nexport default b;', "code/b.ts": "export const b = 1;" }), /all of another file/);
});
