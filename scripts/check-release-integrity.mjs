// The release contract: everything that must agree before a tag is made.
//
// Read-only and network-free, so it can run before every release. Run it with
// `npm run check:release` and again with `--tag vX.Y.Z` on a tag build.
// Every problem is collected and printed together.

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function fail(message) {
  failures.push(message);
}

function check(label, action) {
  try {
    action();
  } catch (error) {
    fail(`${label}: ${error.message}`);
  }
}

function read(path) {
  return readFileSync(resolve(root, path), "utf8");
}

function readJson(path) {
  return JSON.parse(read(path));
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const tagArgument = (() => {
  const index = process.argv.indexOf("--tag");
  return index === -1 ? null : (process.argv[index + 1] ?? "").trim();
})();

/* ------------------------------------------------------------- versions */

const pkg = readJson("package.json");
const conf = readJson("src-tauri/tauri.conf.json");

const cargoToml = read("src-tauri/Cargo.toml");
const cargoPackage = cargoToml.slice(cargoToml.indexOf("[package]"));
const cargoVersion = /version *= *"([^"]+)"/.exec(cargoPackage)?.[1];

const lock = read("src-tauri/Cargo.lock");
const lockVersion = new RegExp(
  `\\[\\[package\\]\\]\\r?\\nname = "orion-orbit"\\r?\\nversion = "([^"]+)"`,
).exec(lock)?.[1];

const readme = read("README.md");
const badgeVersion = /badge\/version-(\d+\.\d+\.\d+)-/.exec(readme)?.[1];

check("version agreement", () => {
  const sources = {
    "package.json": pkg.version,
    "src-tauri/tauri.conf.json": conf.version,
    "src-tauri/Cargo.toml": cargoVersion,
    "src-tauri/Cargo.lock": lockVersion,
    "README.md badge": badgeVersion,
  };
  const missing = Object.entries(sources)
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`the version could not be read from ${missing.join(", ")}`);
  }
  const distinct = new Set(Object.values(sources));
  if (distinct.size !== 1) {
    const detail = Object.entries(sources)
      .map(([name, value]) => `${name}=${value}`)
      .join(", ");
    throw new Error(`the recorded versions disagree (${detail})`);
  }
});

check("version format", () => {
  if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) {
    throw new Error(`package.json version "${pkg.version}" is not x.y.z`);
  }
});

/* ------------------------------------------------------------------ tag */

if (tagArgument !== null) {
  check("tag agreement", () => {
    if (!/^v\d+\.\d+\.\d+$/.test(tagArgument)) {
      throw new Error(`"--tag ${tagArgument}" is not vX.Y.Z`);
    }
    if (tagArgument !== `v${pkg.version}`) {
      throw new Error(`the tag "${tagArgument}" does not match version ${pkg.version}`);
    }
  });
}

/* ---------------------------------------------------------------- notes */

/** The WHATS_NEW.md body for a version, or an empty string. */
function whatsNewBody(version) {
  const heading = new RegExp(`^##\\s+v?${escapeRegExp(version)}(?:\\s|$)`);
  const lines = read("WHATS_NEW.md").split(/\r?\n/);
  const start = lines.findIndex((line) => heading.test(line));
  if (start === -1) return "";
  const end = lines.findIndex((line, index) => index > start && /^##\s+/.test(line));
  return lines.slice(start + 1, end === -1 ? undefined : end).join("\n").trim();
}

check("release notes", () => {
  const body = whatsNewBody(pkg.version);
  if (!existsSync(resolve(root, "WHATS_NEW.md")) || body.length === 0) {
    throw new Error(`WHATS_NEW.md has no "## ${pkg.version}" section`);
  }
  if (!/^[-*+]\s+\S/m.test(body)) {
    throw new Error(`the "## ${pkg.version}" section in WHATS_NEW.md has no bullet lines for users`);
  }
});

check("changelog section", () => {
  const heading = new RegExp(`^##\\s+\\[?v?${escapeRegExp(pkg.version)}\\]?(\\s|$)`, "m");
  if (!heading.test(read("CHANGELOG.md"))) {
    throw new Error(`CHANGELOG.md has no ${pkg.version} section`);
  }
});

/* ------------------------------------------------------------- verdict */

if (failures.length > 0) {
  console.error(`check-release-integrity: ${failures.length} problem(s) found`);
  for (const failure of failures) {
    console.error(`  - ${failure}`);
  }
  process.exit(1);
}

const tagNote = tagArgument === null ? "" : ` (tag ${tagArgument})`;
console.log(`check-release-integrity: ${pkg.version}${tagNote}, contracts agree`);
