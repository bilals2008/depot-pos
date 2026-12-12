// Headless workload for the depot-pos DB layer.
// It drives electron/db/db.js through one fixed sequence of operations and
// writes every return value to scripts/fixtures/db-workload.json.
//
// Determinism rules:
//   1. Clock: globalThis.Date is replaced so `new Date()` returns a fixed
//      start time and then steps 1 second per call. Nothing reads the real clock.
//   2. IDs: every id we pass in is a literal ("prod-a", "sale-1", ...).
//      Random ids made inside db.js (crypto.randomUUID) are normalized to
//      uuid#1, uuid#2, ... in first-seen order, so two runs give the same file.
//   3. Database: a fresh SQLite file on D: is created and deleted on every run.
//
// Usage: node scripts/db-workload.mjs
// Output: scripts/fixtures/db-workload.json (stable, sorted, 2-space indent)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const workDir = path.join(root, "scripts", ".workload");
const fixturePath = path.join(__dirname, "fixtures", "db-workload.json");

// ---------- 1. Pin the clock ----------
const RealDate = Date;
const START = RealDate.UTC(2026, 0, 1, 9, 0, 0); // 2026-01-01T09:00:00Z
const STEP_MS = 1000;
let tick = START;

class PinnedDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) {
      super(tick);
      tick += STEP_MS;
    } else {
      super(...args);
    }
  }
  static now() {
    const value = tick;
    tick += STEP_MS;
    return value;
  }
}
globalThis.Date = PinnedDate;

// ---------- 2. Fresh database on D: ----------
fs.rmSync(workDir, { recursive: true, force: true });
fs.mkdirSync(workDir, { recursive: true });
fs.mkdirSync(path.dirname(fixturePath), { recursive: true });

const db = await import(pathToFileURL(path.join(root, "electron", "db", "db.js")).href);
db.initDb(workDir);

// ---------- 3. Run the cases ----------
const cases = [];

function record(name, fn) {
  try {
    cases.push({ case: name, ok: true, value: fn() });
  } catch (error) {
    cases.push({ case: name, ok: false, error: String(error && error.message ? error.message : error) });
  }
}

const productA = {
  id: "prod-a", name: "HB Pencil", barcode: "1000001", price: 20, stock: 50, category: "Stationery",
};
const productB = {
  id: "prod-b", name: "A4 Notebook", barcode: "1000002", price: 150.5, stock: 10, category: "Stationery",
};
const productC = {
  id: "prod-c", name: "Glue Stick", barcode: "1000003", price: 75, stock: 2, category: "Crafts",
};
const productD = {
  id: "prod-d", name: "Ruler 12in", barcode: "1000004", price: 40, stock: 5, category: "Stationery",
};

record("add_product_a", () => db.addProduct(productA));
record("add_product_b", () => db.addProduct(productB));
record("add_product_c", () => db.addProduct(productC));
record("add_product_d", () => db.addProduct(productD));
record("add_product_a_duplicate_id", () => db.addProduct(productA));

record("get_all_products_after_seed", () => db.getAllProducts());

record("create_sale_1", () => db.createSale({
  id: "sale-1",
  totalAmount: 340.5,
  paymentMethod: "Cash",
  items: [
    { productId: "prod-a", quantity: 2, price: 20 },
    { productId: "prod-b", quantity: 2, price: 150.25 },
  ],
}));

record("create_sale_2", () => db.createSale({
  id: "sale-2",
  totalAmount: 75,
  paymentMethod: "Card",
  items: [{ productId: "prod-c", quantity: 1, price: 75 }],
}));

record("create_sale_3_split", () => db.createSale({
  id: "sale-3",
  totalAmount: 160,
  paymentMethod: "Wallet",
  items: [
    { productId: "prod-a", quantity: 3, price: 20 },
    { productId: "prod-d", quantity: 2, price: 50 },
  ],
}));

record("create_sale_insufficient_stock", () => db.createSale({
  id: "sale-bad",
  totalAmount: 9999,
  paymentMethod: "Cash",
  items: [{ productId: "prod-b", quantity: 500, price: 150.5 }],
}));

record("create_sale_unknown_product", () => db.createSale({
  id: "sale-ghost",
  totalAmount: 100,
  paymentMethod: "Cash",
  items: [{ productId: "prod-missing", quantity: 1, price: 100 }],
}));

record("get_all_products_after_sales", () => db.getAllProducts());

record("get_sales_paginated_default", () => db.getSalesPaginated({}));
record("get_sales_paginated_search", () => db.getSalesPaginated({ searchTerm: "sale-1" }));
record("get_sales_paginated_search_none", () => db.getSalesPaginated({ searchTerm: "zzz" }));
record("get_sales_paginated_total_asc", () => db.getSalesPaginated({ sortBy: "total", sortOrder: "asc" }));
record("get_sales_paginated_id_desc", () => db.getSalesPaginated({ sortBy: "id", sortOrder: "desc" }));
record("get_sales_paginated_status_asc", () => db.getSalesPaginated({ sortBy: "status", sortOrder: "asc" }));
record("get_sales_paginated_page2_small", () => db.getSalesPaginated({ page: 2, pageSize: 2 }));

record("get_sales_range_all", () => db.getSales("2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z"));
record("get_sales_range_empty", () => db.getSales("2025-01-01T00:00:00.000Z", "2025-12-31T00:00:00.000Z"));

record("process_return_cash", () => db.processReturn({
  saleId: "sale-1",
  returnedItems: [{ id: "prod-a", quantity: 1 }],
  exchangeItems: [],
  returnMode: "cash",
  reason: "Wrong item",
}));

record("process_return_exchange", () => db.processReturn({
  saleId: "sale-3",
  returnedItems: [{ id: "prod-d", quantity: 1 }],
  exchangeItems: [{ id: "prod-a", quantity: 1 }],
  returnMode: "exchange",
  reason: "Size",
}));

record("process_return_unknown_sale", () => db.processReturn({
  saleId: "sale-nope",
  returnedItems: [{ id: "prod-a", quantity: 1 }],
  exchangeItems: [],
  returnMode: "cash",
  reason: "Ghost",
}));

record("update_product_manual_stock", () => db.updateProduct({
  id: "prod-b", name: "A4 Notebook", barcode: "1000002", price: 155, stock: 40, category: "Stationery",
}));

record("update_product_missing", () => db.updateProduct({
  id: "prod-missing", name: "Nothing", barcode: "9999999", price: 1, stock: 1, category: "None",
}));

record("delete_sale_2", () => db.deleteSale("sale-2"));
record("delete_product_d", () => db.deleteProduct("prod-d"));
record("delete_product_missing", () => db.deleteProduct("prod-missing"));

record("get_all_products_final", () => db.getAllProducts());
record("get_stock_history_final", () => db.getStockHistory());
record("get_sales_paginated_final", () => db.getSalesPaginated({ pageSize: 20 }));

// ---------- 4. Dump every row straight from SQLite ----------
const Database = (await import("better-sqlite3")).default;
const raw = new Database(path.join(workDir, "database.sqlite"), { readonly: true });
const tables = ["products", "sales", "sale_items", "stock_history", "sync_state"];
const dump = {};
for (const table of tables) {
  try {
    dump[table] = raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
  } catch (error) {
    dump[table] = { error: String(error.message) };
  }
}
raw.close();
cases.push({ case: "db_dump", ok: true, value: dump });

// ---------- 5. Normalize random ids and write ----------
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const seen = new Map();
function normalize(value) {
  if (typeof value === "string") {
    return value.replace(UUID, (match) => {
      const key = match.toLowerCase();
      if (!seen.has(key)) seen.set(key, `uuid#${seen.size + 1}`);
      return seen.get(key);
    });
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (value instanceof RealDate) return value.toISOString();
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value)) out[key] = normalize(value[key]);
    return out;
  }
  return value;
}

const fixture = {
  workload: "db-workload",
  clockStartUtc: new RealDate(START).toISOString(),
  clockStepMs: STEP_MS,
  cases: normalize(cases),
};
fs.writeFileSync(fixturePath, JSON.stringify(fixture, null, 2) + "\n");

const failed = cases.filter((item) => !item.ok).length;
console.log(`cases=${cases.length} expected_errors=${failed} uuid_mapped=${seen.size}`);
console.log(`fixture=${fixturePath}`);
