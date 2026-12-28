#!/usr/bin/env node
// Build the Chrome extension for E2E testing and run the Playwright suite
// against it.
//
// Resolves the local dev API URL from `dev.env` (or ALIASVAULT_API_URL / the
// default) and exposes it to Playwright as ALIASVAULT_API_URL. The fixtures use
// it to point the extension at that API instance at runtime and to create the
// test user, so everything targets the same API.
//
// Usage:
//   node scripts/run-e2e.mjs [test numbers] [extra playwright args]
//
//   npm run test:e2e                      all tests
//   npm run test:e2e 9x                   every test in files 90 to 99 (one area)
//   npm run test:e2e 90                   every test in file 90 (90.x)
//   npm run test:e2e 90.1                 test 90.1; also 90.1,90.2 or 90.1-90.2. In a file whose tests run in order
//                                         (test.describe.serial) the tests before it run too, as it builds on them
//   npm run test:e2e:h 90.1               same, in a visible browser, one test at a time
//   npm run test:e2e:p 90.1               same, and stops at each client.pause() in the Playwright Inspector
//
// Test files are numbered by area, in the same ranges as the web app suite, so a range selects one area:
//   0x app shell                     1x account and authentication    2x items
//   3x sync and merge                4x email (web only)              5x settings
//   6x browser integration           7x sharing                       8x vault errors
//   9x vault upgrades

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { argv, env, exit, platform } from "node:process";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const extensionDir = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(extensionDir, "..", "..");
const devEnvPath = path.join(repoRoot, "dev.env");

// Default port layout, kept in sync with scripts/dev.sh.
const DEFAULT_BASE_PORT = 5100;
const DEFAULT_PORT_STRIDE = 10;

/**
 * Resolve the API URL the test extension should default to.
 * @returns {string}
 */
function resolveApiUrl() {
  if (env.ALIASVAULT_API_URL) {
    return env.ALIASVAULT_API_URL;
  }

  try {
    const devEnv = {};
    for (const line of readFileSync(devEnvPath, "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (match) {
        devEnv[match[1]] = match[2];
      }
    }

    const base = Number(devEnv.AV_BASE_PORT ?? DEFAULT_BASE_PORT);
    const stride = Number(devEnv.AV_PORT_STRIDE ?? DEFAULT_PORT_STRIDE);
    const instance = Number(devEnv.AV_INSTANCE ?? 0);

    if ([base, stride, instance].every(Number.isInteger)) {
      return `http://localhost:${base + instance * stride}`;
    }
  } catch {
    // No readable dev.env — fall through to the default below.
  }

  return `http://localhost:${DEFAULT_BASE_PORT}`;
}

const apiUrl = resolveApiUrl();
console.log(`[e2e] Using API URL: ${apiUrl}`);

// Expose the URL to the Playwright fixtures (global setup + per-test setup),
// which configure the extension to talk to this API instance and create the
// test user against it.
const childEnv = {
  ...env,
  ALIASVAULT_API_URL: apiUrl,
  WXT_E2E_BUILD: "true",
};

// Test numbers become one title filter (--grep), so selections combine as "or". Any other argument goes to Playwright as-is.
const playwrightArgs = [];
const patterns = [];
for (const arg of argv.slice(2)) {
  if (arg === "--pause") {
    childEnv.E2E_PAUSE = "1";
    playwrightArgs.push("--headed", "--workers=1");
    continue;
  }
  const selectors = arg.split(",").filter(Boolean);
  if (selectors.length > 0 && selectors.every(isSelector)) {
    patterns.push(...selectors.flatMap(toPatterns));
  } else {
    playwrightArgs.push(arg);
  }
}
if (patterns.length > 0) {
  // A test title starts with its number ("20.3 should ..."); the leading boundary keeps 1.3 from matching 11.3.
  playwrightArgs.push("--grep", `(^|\\s)(${[...new Set(patterns)].join("|")})\\s`);
}

/**
 * Whether an argument selects tests: "2x", "20", "20.3" or "20.1-20.3".
 * @param {string} value
 */
function isSelector(value) {
  return /^\d+(\.\d+)?$/.test(value) || /^\d+\.\d+-\d+\.\d+$/.test(value) || /^\dx$/i.test(value);
}

/**
 * The title patterns a selector stands for.
 * @param {string} selector
 */
function toPatterns(selector) {
  // "2x" is every file from 20 to 29; "0x" is the files 0 to 9, whose test numbers have no leading zero.
  const area = selector.match(/^(\d)x$/i);
  if (area) {
    return [`${area[1] === "0" ? "" : area[1]}\\d\\.\\d+`];
  }
  const range = selector.match(/^(\d+)\.(\d+)-(\d+)\.(\d+)$/);
  if (range) {
    const [, file, from, toFile, to] = range.map(Number);
    if (file !== toFile || from > to) {
      console.error(`Invalid range "${selector}": use one file, low to high, e.g. 90.1-90.2.`);
      exit(1);
    }
    return testPatterns(file, from, to);
  }
  if (selector.includes(".")) {
    const [file, test] = selector.split(".").map(Number);
    return testPatterns(file, test, test);
  }
  return [`${Number(selector)}\\.\\d+`];
}

/**
 * The patterns of tests `from` to `to` of a file. A serial file starts at its first test, since each of its tests
 * builds on the ones before (the login in x.1, items an earlier test created).
 * @param {number} file
 * @param {number} from
 * @param {number} to
 */
function testPatterns(file, from, to) {
  const start = isSerialFile(file) ? 1 : from;
  if (start < from) {
    console.log(`[e2e] The tests of file ${file} run in order: also running ${from - 1 === start ? `${file}.${start}` : `${file}.${start}-${file}.${from - 1}`}.`);
  }
  return Array.from({ length: to - start + 1 }, (_, i) => `${file}\\.${start + i}`);
}

/**
 * Whether the tests of a file run in order (test.describe.serial).
 * @param {number} file
 */
function isSerialFile(file) {
  const testDir = path.join(extensionDir, "tests", "e2e");
  const name = readdirSync(testDir).find((entry) => entry.startsWith(`${String(file).padStart(2, "0")}-`) && entry.endsWith(".spec.ts"));
  return name !== undefined && readFileSync(path.join(testDir, name), "utf8").includes("test.describe.serial");
}

/**
 * Run a command with inherited stdio, exiting on failure.
 * @param {string} command
 * @param {string[]} commandArgs
 */
function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, {
    cwd: extensionDir,
    env: childEnv,
    stdio: "inherit",
    shell: platform === "win32",
  });
  if (result.status !== 0) {
    exit(result.status ?? 1);
  }
}

run("npm", ["run", "build:chrome"]);
run("npx", ["playwright", "test", ...playwrightArgs]);
