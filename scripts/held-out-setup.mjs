// Node preload for `rust-anything gate --node-arg=--import=...`.
// The gate's held-out check imports electron/db/db.js with no setup, so the
// original answers "Database not initialized" while the Rust port opens a
// database. This preload puts both sides on the same footing: it resets the
// file named by DEPOT_DB_PATH from the fixture and opens it through initDb.
//
// Only active when DEPOT_SETUP=1, so other runs are not touched.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

if (process.env.DEPOT_SETUP === "1") {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const root = path.resolve(__dirname, "..");
  const fixture = path.join(root, "rust", "fixtures", "db.sqlite");
  const target = process.env.DEPOT_DB_PATH;

  if (target) {
    for (const file of [target, `${target}-wal`, `${target}-shm`]) fs.rmSync(file, { force: true });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(fixture, target);
    const db = await import(pathToFileURL(path.join(root, "electron", "db", "db.js")).href);
    db.initDb(path.dirname(target));
  }
}
