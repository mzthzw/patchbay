// Who may see a source of a knowledge base: the page says what the engine does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { unseen as engine } from "../../src/knowledge/base.ts";
import type { Base, From } from "../../src/knowledge/types.ts";
import { rulesOf, unseen } from "../src/lib/readers.ts";

const files: From = { id: "papers", from: "folder", path: "papers" }, help: From = { id: "help", from: "platform", call: "zendesk.list_articles", title: "title", text: ["body"] }, asked = { ...help, id: "asked", may: { call: "zendesk.get_article" } } as From, sources = [files, help, asked];

test("a platform nobody was named for is seen by nobody, whichever way the base says who may", () => {
  for (const readers of [undefined, "everyone", "source", [], [{ group: "everyone", sources: ["papers"] }], [{ group: "directors", sources: ["help/board", "asked"] }]] as Base["readers"][]) {
    const b = { sources, ...(readers ? { readers } : {}) };
    assert.deepEqual(sources.filter((s) => unseen(b, s)).map((s) => s.id), engine(b).map((x) => x.source), JSON.stringify(readers));
  }
  assert.deepEqual(sources.filter((s) => unseen({ sources }, s)).map((s) => s.id), ["help", "asked"]);
});
test("naming who may see one source opens no other", () => {
  assert.deepEqual(rulesOf({ sources }), [{ group: "everyone", sources: ["papers"] }]);
  assert.deepEqual(rulesOf({ sources, readers: "everyone" }).flatMap((r) => r.sources), ["papers", "help", "asked"]);
});
