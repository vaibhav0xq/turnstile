import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { validateConfiguration, validateDist } from "./hosting-check.mjs";

const web = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));

test("the site rewrites to itself and nowhere else", () => {
  validateConfiguration();
  const relayer = { source: "/api/:path*", destination: "https://api.turnstile.work/api/:path*" };
  assert.throws(() => validateConfiguration({ ...web, rewrites: [relayer, ...web.rewrites] }));
  assert.throws(() => validateConfiguration({ ...web, functions: { "api/x.ts": {} } }));
});

test("the build has the canonical host and none of the retired services", () => {
  const html =
    '<link data-canonical-host="turnstile.work" href="https://turnstile.work/"><meta content="https://turnstile.work/">';
  validateDist(html, {});
  assert.throws(() => validateDist(html.replaceAll("turnstile.work", "other.example"), {}));
  assert.throws(() => validateDist(html, { "a.js": "fetch('https://indexer.dev.hyperindex.xyz/x')" }));
  assert.throws(() => validateDist(html, { "a.js": "https://api.turnstile.work" }));
});
