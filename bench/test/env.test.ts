import assert from "node:assert/strict";
import { test } from "node:test";
import { envOf } from "../src/lib/env.ts";
test("each name has the words above it, and the words over the whole file are nobody's", () => {
  const t = "# Copy this to .env and fill it in.\n\n# Slack sends this word.\n# Make one with: openssl rand -hex 32\nKEY=\n# Seals the sign-ins.\nSECRET=\nPORT=8787\n";
  assert.deepEqual(envOf([{ path: "a/.env.example", text: t }]), [{ name: "KEY", about: "Slack sends this word. Make one with: openssl rand -hex 32" }, { name: "SECRET", about: "Seals the sign-ins." }, { name: "PORT", about: "" }]);
  assert.deepEqual(envOf([{ path: "readme.md", text: t }]), []);
});
