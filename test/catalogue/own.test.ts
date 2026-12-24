import assert from "node:assert/strict";
import { test } from "node:test";
import { hostIn, signIn } from "../../tools/own.ts";
import { platform } from "./kit.ts";

test("a platform of your own: where it is and how to sign in, from its description", () => {
  const as = platform({ id: "oak", host: "https://{host}", blanks: [] });
  const reading = (...servers: string[]) => ({ operations: servers.map((server) => ({ name: "", protocol: "rest", method: "GET", path: "/a", server, summary: "", note: "", params: [] })), shapes: {}, skipped: [] }) as any;
  assert.equal(hostIn(reading("https://api.oak.com/v1", "https://api.oak.com/v1", "https://files.oak.com"), as), "https://api.oak.com");
  assert.equal(hostIn(reading("https://{company}.oak.com"), as), "https://{company}.oak.com");
  assert.equal(hostIn(reading("http://localhost:3000"), as), undefined);
  assert.deepEqual(signIn(JSON.stringify({ openapi: "3.0.0", components: { securitySchemes: { a: { type: "apiKey", in: "header", name: "X-Oak" }, b: { type: "http", scheme: "bearer" }, c: { type: "oauth2", flows: { clientCredentials: { tokenUrl: "https://oak.com/token" } } } } } }), "openapi"),
    [{ kind: "key", in: "header", name: "X-Oak" }, { kind: "key", in: "header", name: "Authorization", prefix: "Bearer " }, { kind: "oauth-client", token: "https://oak.com/token" }]);
  assert.deepEqual(signIn(JSON.stringify({ item: [], auth: { type: "apikey", apikey: [{ key: "key", value: "api_key" }, { key: "in", value: "query" }] } }), "postman"), [{ kind: "key", in: "query", name: "api_key" }]);
});
