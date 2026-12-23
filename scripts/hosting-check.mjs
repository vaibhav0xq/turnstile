#!/usr/bin/env node
// The showcase is one static site. These checks keep it that way: no rewrite, script or endpoint may point
// at a service that has to be paid for or kept running.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const origin = "https://turnstile.work";
const hostname = "turnstile.work";
/** Services the hosted version depended on; none may come back into the bundle. */
const RETIRED = [/api\.turnstile\.work/, /hyperindex\.xyz/, /envio\.dev/, /alchemy\.com/i, /rpc\.monad\.xyz/];

export function validateConfiguration(web = JSON.parse(readFileSync(new URL("vercel.json", root), "utf8"))) {
  assert.equal(web.outputDirectory, "apps/web/dist");
  assert.equal(web.installCommand, "pnpm install --frozen-lockfile");
  for (const { destination } of web.rewrites)
    assert.equal(destination, "/index.html", "Rewrites may only serve the app itself");
  assert.equal(web.redirects.length, 1, "Only the www-to-apex redirect is permitted");
  assert.equal(web.redirects[0].has[0].value.eq, `www.${hostname}`);
  assert.equal(web.redirects[0].destination, `${origin}/:path*`);
  for (const key of ["functions", "crons"]) assert.equal(web[key], undefined, `No ${key}: static site`);
}

export function validateDist(html, scripts) {
  assert.ok(html.includes(`data-canonical-host="${hostname}"`), "Incorrect canonical host in web build");
  assert.ok(html.includes(`href="${origin}/"`), "Incorrect canonical URL in web build");
  assert.ok(html.includes(`content="${origin}/"`), "Incorrect Open Graph URL in web build");
  for (const [name, text] of Object.entries({ "index.html": html, ...scripts }))
    for (const service of RETIRED) assert.ok(!service.test(text), `${name} still points at ${service}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command] = process.argv.slice(2);
  try {
    if (command === "--config") validateConfiguration();
    else if (command === "--dist") {
      const dist = new URL("apps/web/dist/", root);
      const assets = new URL("assets/", dist);
      const scripts = readdirSync(assets).filter((name) => name.endsWith(".js"));
      validateDist(
        readFileSync(new URL("index.html", dist), "utf8"),
        Object.fromEntries(scripts.map((name) => [name, readFileSync(new URL(name, assets), "utf8")])),
      );
    } else throw new Error("Usage: hosting-check.mjs --config | --dist");
    process.stdout.write("Hosting configuration check passed\n");
  } catch (error) {
    process.stderr.write(
      `Hosting configuration check failed: ${error instanceof Error ? error.message : "unknown error"}\n`,
    );
    process.exitCode = 1;
  }
}
