import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { licenceOf, noticeOf, repoOf, saidLicence } from "../../tools/licence.ts";
import { apiOf, licenceFault, pick, platformFault, sourceFault, tidy, type Group } from "../../tools/merge.ts";
import { pagesUnder, partsOf } from "../../tools/pull.ts";
import { allowed, pauseFor, rulesFor } from "../../tools/robots.ts";
import { unzip } from "../../tools/zip.ts";
import { platform, source } from "./kit.ts";

test("robots.txt: our own group, else everyone's; the longest rule wins, allow wins a tie", () => {
  const text = "User-agent: *\nDisallow: /private\nAllow: /private/open\nCrawl-delay: 2\n\nUser-agent: otherbot\nUser-agent: patchbay\nDisallow: /*.pdf$\n";
  const all = rulesFor(text, "someone"), ours = rulesFor(text, "patchbay");
  assert.equal(allowed(all, "/private/x"), false);
  assert.equal(allowed(all, "/private/open/x"), true);
  assert.equal(allowed(all, "/else"), true);
  assert.equal(allowed(ours, "/private/x"), true);
  assert.equal(allowed(ours, "/a/b.pdf"), false);
  assert.equal(allowed(ours, "/a/b.pdf?x=1"), true);
  assert.equal(pauseFor(text), 2);
});

/** A zip with these files, made by hand so that a test can also damage it. */
function zipped(list: Record<string, string>, lie?: number): Buffer {
  const heads: Buffer[] = [], bodies: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(list)) {
    const raw = Buffer.from(text), packed = deflateRawSync(raw), n = Buffer.from(name), local = Buffer.alloc(30), head = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(n.length, 26);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(8, 10); head.writeUInt32LE(packed.length, 20); head.writeUInt32LE(lie ?? raw.length, 24); head.writeUInt16LE(n.length, 28); head.writeUInt32LE(at, 42);
    bodies.push(local, n, packed); heads.push(head, n); at += 30 + n.length + packed.length;
  }
  const end = Buffer.alloc(22), dir = Buffer.concat(heads);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(list).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...bodies, dir, end]);
}
test("zip: what is wanted, and never more than allowed", () => {
  const z = zipped({ "a.yaml": "openapi: 3.0.0", "../../b.txt": "x".repeat(5000) });
  assert.deepEqual([...unzip(z, 10_000, (n) => n.endsWith(".yaml")).keys()], ["a.yaml"]);
  assert.equal(Buffer.from(unzip(z, 10_000).get("a.yaml")!).toString(), "openapi: 3.0.0");
  assert.throws(() => unzip(z, 1000), /larger than/);
  assert.throws(() => unzip(zipped({ "a.txt": "x".repeat(5000) }, 10), 1000), "a size that lies does not get past");
  assert.throws(() => unzip(Buffer.from("not a zip"), 1000), /not a zip/);
});

test("licences: what a text is, what a file says of itself, whose repository", () => {
  const mit = "MIT License\n\nCopyright (c) 2026 Acorn\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the \"Software\"), to deal in the Software without restriction, including the rights to use, copy, modify\nThe above copyright notice and this permission notice shall be included\nTHE SOFTWARE IS PROVIDED \"AS IS\"";
  assert.equal(licenceOf(mit), "MIT");
  assert.equal(licenceOf("All rights reserved. You may look at this and no more."), undefined);
  assert.deepEqual(noticeOf(mit), ["Copyright (c) 2026 Acorn"]);
  assert.equal(saidLicence(JSON.stringify({ openapi: "3.0.0", info: { title: "x", license: { name: "Apache 2.0" } } }))?.id, "Apache-2.0");
  assert.equal(repoOf("https://raw.githubusercontent.com/acorn/specs/main/a.yaml"), "acorn/specs");
  assert.equal(repoOf("https://acorn.example/a.yaml"), undefined);
  const s = source("openapi", { url: "https://raw.githubusercontent.com/acorn/specs/main/a.yaml" });
  assert.deepEqual(licenceFault(s, undefined, { licence: "MIT", url: "x" }), { licence: "MIT" });
  assert.ok("why" in licenceFault(s, { id: "other", words: "Acorn API terms" }, { licence: "MIT", url: "x" }), "the file's own word goes first");
  assert.ok("why" in licenceFault(s, undefined, { licence: "MPL-2.0", url: "x" }));
  assert.ok("why" in licenceFault(s, undefined, {}));
});

test("parts of a description: found by its own references, on its own site", () => {
  const url = "https://files.acorn-crm.com/v1/api.yaml";
  assert.deepEqual(partsOf(`a: { $ref: "./parts/one.yaml#/x" }\nb: { $ref: "#/here" }\nc: { $ref: "https://elsewhere.example/two.yaml" }`, url, "openapi").filter((p) => !p.includes("elsewhere")), ["https://files.acorn-crm.com/v1/parts/one.yaml"]);
  assert.deepEqual(partsOf("a:\n  $ref: >-\n    ./parts/a-very-long-name.yaml#/x\nexample:\n  text: 'see $ref: no.yaml'\n", url, "openapi"), ["https://files.acorn-crm.com/v1/parts/a-very-long-name.yaml"], "folded over two lines, and not what an example says");
  assert.deepEqual(pagesUnder("[a](https://docs.acorn-crm.com/methods/a.md) [b](/methods/b.md) [c](/other/c.md)", "https://docs.acorn-crm.com/methods.md"), ["https://docs.acorn-crm.com/methods/a.md", "https://docs.acorn-crm.com/methods/b.md"]);
});

const p = (id: string) => ({ ...platform({ id, name: id }), auth: [{ kind: "key", in: "header", name: "X-Key" }] }) as any;
const s = (id: string, of: string, operations = 5) => ({ ...source("openapi", { id, platform: of, url: `https://files.${of}.com/${id}.json` }), operations, sha256: "0".repeat(64) }) as any;
test("merging: bad entries and doubles are refused with a reason", () => {
  assert.equal(platformFault(p("acorn")), undefined, platformFault(p("acorn")));
  assert.ok(platformFault({ ...p("acorn"), id: "Acorn CRM" }));
  assert.ok(platformFault({ ...p("acorn"), host: "ftp://x" }));
  assert.equal(sourceFault(s("acorn-a", "acorn")), undefined, sourceFault(s("acorn-a", "acorn")));
  assert.ok(sourceFault({ ...s("acorn-a", "acorn"), url: "http://files.acorn.com/a" }) ?? sourceFault({ ...s("acorn-a", "acorn"), url: "file:///etc/passwd" }));
  assert.ok(sourceFault({ ...s("acorn-a", "acorn"), kind: "pdf" }));
  const signs = (auth: any[]) => platformFault(tidy({ ...p("acorn"), auth }));
  assert.equal(signs([]), undefined, "open to everyone");
  assert.equal(signs([{ kind: "basic", user: "API key", secret: "" }]), undefined, signs([{ kind: "basic", user: "API key", secret: "" }]));
  assert.ok(sourceFault({ ...s("acorn-a", "acorn"), url: "https://api.apis.guru/v2/specs/acorn/1/openapi.json" }), "a copy others keep needs its date");
  assert.equal(sourceFault({ ...s("acorn-a", "acorn"), url: "https://api.apis.guru/v2/specs/acorn/1/openapi.json", copied: { by: "APIs.guru", on: "2023-03-06" } }), undefined);
  const groups: Group[] = [
    { name: "one", platforms: [p("birch"), p("cedar")], sources: [s("birch-a", "birch", 3), s("cedar-a", "cedar", 5), s("lost", "nobody", 1)], missing: [{ name: "Elm", offers: "Nothing", docs: "https://elm.example" }] },
    { name: "two", platforms: [p("birch")], sources: [s("birch-b", "birch", 9)], missing: [] },
  ];
  const got = pick(groups, { platforms: new Set(["cedar"]), urls: new Map(), ids: new Set() });
  assert.deepEqual(got.platforms.map((x) => x.id), ["birch"]);
  assert.deepEqual(got.sources.map((x) => x.id), ["birch-b"], "the group with more calls is taken whole");
  assert.ok(got.twice.length + got.refused.length >= 2);
  assert.equal(apiOf({ ...source("openapi", { id: "acorn-crm" }), api: undefined } as any, true), "");
  assert.equal(apiOf({ ...source("openapi", { id: "acorn-crm-api-v2" }), api: undefined } as any, false), "crm");
});
