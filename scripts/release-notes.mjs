// Prints the WHATS_NEW.md section for one version, for use as a release body.
//
//   node scripts/release-notes.mjs v1.1.0
//
// The section starts at `## 1.1.0` (a leading v is allowed) and ends at the
// next `##` heading. Exits with an error when the section is missing, so a
// release never goes out without its notes.

import { readFileSync } from "node:fs";

const tag = (process.argv[2] ?? "").trim().replace(/^v/, "");
if (!/^\d+\.\d+\.\d+$/.test(tag)) {
  console.error(`release-notes: expected vX.Y.Z, got "${process.argv[2] ?? ""}"`);
  process.exit(1);
}

const lines = readFileSync("WHATS_NEW.md", "utf8").split(/\r?\n/);
const start = lines.findIndex((line) =>
  new RegExp(`^##\\s+v?${tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(line),
);

if (start === -1) {
  console.error(`release-notes: WHATS_NEW.md has no "## ${tag}" section`);
  process.exit(1);
}

const end = lines.findIndex((line, index) => index > start && /^##\s+/.test(line));
const body = lines
  .slice(start + 1, end === -1 ? undefined : end)
  .join("\n")
  .trim();

if (!body) {
  console.error(`release-notes: the "## ${tag}" section is empty`);
  process.exit(1);
}

console.log(body);
