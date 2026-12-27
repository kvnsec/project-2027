import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseAppEnv, projectRoot, readAppEnv } from "./with-app-env.mjs";

const ROOT = projectRoot();

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git" || name === ".vercel" || name === "dist" || name === ".output") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

test("the app-env config keeps auth off and disables Grok extensions", () => {
  const env = readAppEnv(ROOT);
  assert.equal(env.VITE_AUTH_ENABLED, "false");
  assert.equal(env.VITE_GROK_EXTENSIONS, "0");
  const raw = readFileSync(join(ROOT, ".grok/app-env.json"), "utf8");
  assert.deepEqual(parseAppEnv(raw), { VITE_AUTH_ENABLED: "false", VITE_GROK_EXTENSIONS: "0" });
});

test("retired Grok tooling files are gone", () => {
  const gone = [
    "scripts/grok-pwa-plugin.mjs",
    "scripts/grok-pwa-plugin.test.mjs",
    "scripts/grok-pwa-shared.mjs",
    "scripts/grok-pwa-shared.d.mts",
    "scripts/install-page.html",
    "scripts/brand-check.mjs",
    "scripts/brand-check.test.mjs",
    "server/middleware/grok-pwa.ts",
    "server/virtual-grok-og-identity.d.ts",
    "public/__grok",
  ];
  for (const rel of gone) assert.equal(existsSync(join(ROOT, rel)), false, `${rel} should be removed`);
});

test("no source file injects the Grok extensions script or __grok chrome", () => {
  const files = [
    ...walk(join(ROOT, "src")),
    ...walk(join(ROOT, "scripts")),
    join(ROOT, "vite.config.ts"),
    join(ROOT, "package.json"),
  ].filter((path) => /\.(ts|tsx|mjs|js|json)$/.test(path));
  const banned = [/grok-app-builder\/extensions\.js/, /\/__grok\//, /grokPwaPlugin/, /injectGrokPwaHead/];
  const self = join(ROOT, "scripts/grok-retirement.test.mjs");
  for (const file of files) {
    if (file === join(ROOT, "package.json") || file === self) continue;
    const text = readFileSync(file, "utf8");
    for (const pattern of banned) {
      assert.doesNotMatch(text, pattern, `${file} still mentions ${pattern}`);
    }
  }
});

test("vite config no longer wires the Grok plugin or the server middleware dir", () => {
  const vite = readFileSync(join(ROOT, "vite.config.ts"), "utf8");
  assert.doesNotMatch(vite, /grok/i);
  assert.doesNotMatch(vite, /serverDir/);
});
