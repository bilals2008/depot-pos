// Builds a fixed SQLite fixture for porting the read queries.
// The schema matches electron/db/db.js after its migrations (same column order).
// Output: rust/fixtures/db.sqlite (single file, journal_mode=DELETE, no WAL).
//
// Usage: node scripts/make-fixture-db.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "rust", "fixtures");
const outFile = path.join(outDir, "db.sqlite");

fs.mkdirSync(outDir, { recursive: true });
for (const file of [outFile, `${outFile}-wal`, `${outFile}-shm`]) fs.rmSync(file, { force: true });

const db = new Database(outFile);
db.pragma("journal_mode = DELETE");

db.exec(`
  CREATE TABLE products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    barcode TEXT UNIQUE,
    price REAL NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    category TEXT,
    created_at INTEGER,
    updated_at INTEGER,
    sync_status TEXT DEFAULT 'pending',
    last_synced_at INTEGER,
    deleted_at INTEGER
  );
  CREATE TABLE sales (
    id TEXT PRIMARY KEY,
    total_amount REAL NOT NULL,
    payment_method TEXT NOT NULL,
    status TEXT DEFAULT 'Completed',
    created_at INTEGER,
    sync_status TEXT DEFAULT 'pending',
    last_synced_at INTEGER,
    updated_at INTEGER,
    deleted_at INTEGER
  );
  CREATE TABLE sale_items (
    id TEXT PRIMARY KEY,
    sale_id TEXT NOT NULL REFERENCES sales(id),
    product_id TEXT NOT NULL REFERENCES products(id),
    quantity INTEGER NOT NULL,
    price_at_sale REAL NOT NULL,
    deleted_at INTEGER
  );
  CREATE TABLE stock_history (
    id TEXT PRIMARY KEY,
    product_id TEXT,
    product_name TEXT,
    previous_stock INTEGER,
    current_stock INTEGER,
    change_amount INTEGER,
    reason TEXT,
    created_at INTEGER,
    sync_status TEXT DEFAULT 'pending',
    last_synced_at INTEGER,
    updated_at INTEGER
  );
  CREATE TABLE sync_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER
  );
  CREATE INDEX products_updated_at_idx ON products(updated_at);
  CREATE INDEX products_barcode_idx ON products(barcode);
  CREATE INDEX products_sync_status_idx ON products(sync_status);
  CREATE INDEX sales_created_at_idx ON sales(created_at);
  CREATE INDEX sales_sync_status_idx ON sales(sync_status);
  CREATE INDEX sale_items_sale_id_idx ON sale_items(sale_id);
  CREATE INDEX sale_items_product_id_idx ON sale_items(product_id);
`);

const T = (s) => 1767258000 + s; // 2026-01-01T09:00:00Z + s

const products = [
  ["prod-a", "HB Pencil", "1000001", 20, 46, "Stationery", T(0), T(31), "pending", null, null],
  ["prod-b", "A4 Notebook", "1000002", 150.5, 40, "Stationery", T(2), T(34), "synced", T(35), null],
  ["prod-c", "Glue Stick", "1000003", 75, 2, "Crafts", T(4), T(4), "pending", null, null],
  ["prod-d", "Ruler 12in", "1000004", 40, 5, "Stationery", T(6), T(45), "pending", null, T(45)],
  ["prod-e", "SharpenƏr ✏️", "1000005", 12.75, 7, null, T(8), T(8), "error", null, null],
];

const sales = [
  ["sale-1", 340.5, "Cash", "Returned", T(14), "pending", null, T(30), null],
  ["sale-2", 75, "Card", "Completed", T(17), "pending", null, null, null],
  ["sale-3", 160, "Wallet", "Exchanged", T(19), "synced", T(29), T(28), null],
  ["sale-del", 20, "Cash", "Completed", T(22), "pending", null, null, T(39)],
  ["sale-4", 0.1 + 0.2, "Cash", "Completed", T(25), "pending", null, null, null],
  ["sale-5", 1234567.891, "Mobile", null, T(27), "pending", null, null, null],
];

const items = [
  ["item-1", "sale-1", "prod-a", 2, 20, null],
  ["item-2", "sale-1", "prod-b", 2, 150.25, null],
  ["item-3", "sale-2", "prod-c", 1, 75, null],
  ["item-4", "sale-3", "prod-a", 3, 20, null],
  ["item-5", "sale-3", "prod-d", 2, 50, null],
  ["item-6", "sale-del", "prod-a", 1, 20, T(39)],
  ["item-7", "sale-4", "prod-e", 1, 0.3, null],
  ["item-8", "sale-5", "prod-ghost", 4, 308641.97275, null],
];

const history = [
  ["h-1", "prod-a", "HB Pencil", 0, 50, 50, "Initial Stock", T(1), "pending", null, null],
  ["h-2", "prod-a", "HB Pencil", 50, 46, -4, "Sale #sale-1", T(15), "pending", null, null],
  ["h-3", "prod-d", "Ruler 12in", 5, 0, -5, "Product Deleted", T(45), "pending", null, T(45)],
];

const insert = (sql) => db.prepare(sql);
const p = insert("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?)");
const s = insert("INSERT INTO sales VALUES (?,?,?,?,?,?,?,?,?)");
const i = insert("INSERT INTO sale_items VALUES (?,?,?,?,?,?)");
const h = insert("INSERT INTO stock_history VALUES (?,?,?,?,?,?,?,?,?,?,?)");

// one item points at a product that is not in the table, so the left join has no name for it
db.pragma("foreign_keys = OFF");
db.transaction(() => {
  for (const row of products) p.run(...row);
  for (const row of sales) s.run(...row);
  for (const row of items) i.run(...row);
  for (const row of history) h.run(...row);
  db.prepare("INSERT INTO sync_state VALUES (?,?,?)").run("last_pulled_products_at", "2026-01-01T09:00:00Z", T(40));
  db.prepare("INSERT INTO sync_state VALUES (?,?,?)").run("last_pulled_sales_at", "2026-01-01T09:00:00Z", T(40));
})();

db.exec("VACUUM");
db.close();

const size = fs.statSync(outFile).size;
console.log(`fixture=${outFile} bytes=${size}`);
