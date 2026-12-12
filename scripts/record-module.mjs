// Entry module for `rust-anything record --module`.
// It builds a private database on every run, opens it through initDb, then
// re-exports electron/db/db.js unchanged. Three fixed states:
//
//   DEPOT_RECORD_STATE=fixture (default)  the rows in rust/fixtures/db.sqlite
//   DEPOT_RECORD_STATE=empty              schema only, no rows
//   DEPOT_RECORD_STATE=big                400 products, 1200 stock history rows
//
// The folder is rust/fixtures/state-<state>; point DEPOT_DB_PATH at
// <folder>/database.sqlite for `diff` and `gate`.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const state = process.env.DEPOT_RECORD_STATE || "fixture";
const fixture = path.join(root, "rust", "fixtures", "db.sqlite");
const workDir = path.join(root, "rust", "fixtures", `state-${state}`);

fs.rmSync(workDir, { recursive: true, force: true });
fs.mkdirSync(workDir, { recursive: true });
// The fixture is copied in before db.js opens the file, so initDb keeps its handle.
if (state === "fixture") fs.copyFileSync(fixture, path.join(workDir, "database.sqlite"));

const db = await import(pathToFileURL(path.join(root, "electron", "db", "db.js")).href);
db.initDb(workDir);

if (state === "big") {
  const Database = (await import("better-sqlite3")).default;
  const raw = new Database(path.join(workDir, "database.sqlite"));
  const base = 1767258000;
  const product = raw.prepare(
    "INSERT INTO products (id, name, barcode, price, stock, category, created_at, updated_at, sync_status, last_synced_at, deleted_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
  );
  const history = raw.prepare(
    "INSERT INTO stock_history (id, product_id, product_name, previous_stock, current_stock, change_amount, reason, created_at, sync_status, last_synced_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
  );
  raw.transaction(() => {
    for (let i = 0; i < 400; i++) {
      const id = `prod-${String(i).padStart(3, "0")}`;
      product.run(
        id,
        `Item ${i} ${i % 7 === 0 ? "کتاب" : ""}`.trim(),
        `BC-${i}`,
        Math.round((i * 13.37 + 0.5) * 100) / 100,
        i % 50,
        i % 3 === 0 ? null : `Cat ${i % 5}`,
        base + i,
        base + i,
        i % 4 === 0 ? "synced" : "pending",
        i % 4 === 0 ? base + 1000 + i : null,
        i % 40 === 0 ? base + 2000 + i : null,
      );
    }
    for (let i = 0; i < 1200; i++) {
      const productId = `prod-${String(i % 400).padStart(3, "0")}`;
      history.run(
        `h-${String(i).padStart(4, "0")}`,
        productId,
        `Item ${i % 400}`,
        i % 60,
        (i % 60) - 1,
        -1,
        i % 2 === 0 ? `Sale #s-${i}` : "Manual Adjustment",
        base + 5000 + i,
        "pending",
        null,
        null,
      );
    }
  })();
  raw.close();
}

export const getSalesPaginated = db.getSalesPaginated;
export const getAllProducts = db.getAllProducts;
export const getSales = db.getSales;
export const getStockHistory = db.getStockHistory;
export const addProduct = db.addProduct;
export const createSale = db.createSale;
export const processReturn = db.processReturn;
export const updateProduct = db.updateProduct;
export const deleteSale = db.deleteSale;
export const deleteProduct = db.deleteProduct;
export const initDb = db.initDb;
export const getDb = db.getDb;
