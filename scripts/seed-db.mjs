// Adds demo data to the app's database (products, sales, stock history).
// Safe to run more than once: rows whose barcode/id already exist are skipped.
//
// Usage:
//   node scripts/seed-db.mjs            seed the app database
//   node scripts/seed-db.mjs --reset    delete the demo rows first, then seed
//   DEPOT_DB_FILE=path.sqlite node scripts/seed-db.mjs   seed another file
//
// The app database lives in %APPDATA%\com.orionorbit.depot\database.sqlite
// on Windows. Close the app before you run this, so the app reads fresh data.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import Database from "better-sqlite3";

const appDir =
  process.platform === "win32"
    ? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "com.orionorbit.depot")
    : process.platform === "darwin"
      ? path.join(os.homedir(), "Library", "Application Support", "com.orionorbit.depot")
      : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "com.orionorbit.depot");

const dbFile = process.env.DEPOT_DB_FILE || path.join(appDir, "database.sqlite");
const reset = process.argv.includes("--reset");

if (!fs.existsSync(dbFile)) {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  fs.writeFileSync(dbFile, "");
}
console.log(`database: ${dbFile}`);

const db = new Database(dbFile);
db.pragma("journal_mode = WAL");

// Same tables as src-tauri/src/db.rs migrate().
db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, barcode TEXT UNIQUE, price REAL NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0, category TEXT, created_at INTEGER, updated_at INTEGER,
    sync_status TEXT DEFAULT 'pending', last_synced_at INTEGER, deleted_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS sales (
    id TEXT PRIMARY KEY, total_amount REAL NOT NULL, payment_method TEXT NOT NULL,
    status TEXT DEFAULT 'Completed', created_at INTEGER,
    sync_status TEXT DEFAULT 'pending', last_synced_at INTEGER, updated_at INTEGER, deleted_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS sale_items (
    id TEXT PRIMARY KEY, sale_id TEXT NOT NULL REFERENCES sales(id),
    product_id TEXT NOT NULL REFERENCES products(id), quantity INTEGER NOT NULL,
    price_at_sale REAL NOT NULL, deleted_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS stock_history (
    id TEXT PRIMARY KEY, product_id TEXT, product_name TEXT, previous_stock INTEGER,
    current_stock INTEGER, change_amount INTEGER, reason TEXT, created_at INTEGER,
    sync_status TEXT DEFAULT 'pending', last_synced_at INTEGER, updated_at INTEGER
  );
`);

// Demo rows use these prefixes, so --reset can find them again.
const P = "seed-prod-";
const S = "seed-sale-";

const now = Math.floor(Date.now() / 1000);
const day = 86400;

const products = [
  { id: `${P}1`, name: "HB Pencil", barcode: "9000001", price: 20, stock: 120, category: "Stationery" },
  { id: `${P}2`, name: "Ball Pen Blue", barcode: "9000002", price: 30, stock: 95, category: "Stationery" },
  { id: `${P}3`, name: "A4 Register 200p", barcode: "9000003", price: 260, stock: 40, category: "Stationery" },
  { id: `${P}4`, name: "Glue Stick 15g", barcode: "9000004", price: 75, stock: 60, category: "Crafts" },
  { id: `${P}5`, name: "Scissors Medium", barcode: "9000005", price: 180, stock: 25, category: "Crafts" },
  { id: `${P}6`, name: "Geometry Box", barcode: "9000006", price: 350, stock: 18, category: "School" },
  { id: `${P}7`, name: "Water Bottle 1L", barcode: "9000007", price: 420, stock: 30, category: "School" },
  { id: `${P}8`, name: "School Bag", barcode: "9000008", price: 1450, stock: 12, category: "Bags" },
  { id: `${P}9`, name: "A4 Copy 100p", barcode: "9000009", price: 120, stock: 8, category: "Stationery" },
  { id: `${P}10`, name: "Eraser Pack", barcode: "9000010", price: 25, stock: 150, category: "Stationery" },
  { id: `${P}11`, name: "Color Pencils 12", barcode: "9000011", price: 240, stock: 4, category: "Crafts" },
  { id: `${P}12`, name: "Stapler Mini", barcode: "9000012", price: 160, stock: 22, category: "Office" },
];

const methods = ["Cash", "Cash", "Cash", "Card", "Wallet", "Mobile"];

// Seeded random so repeated runs look the same.
let seed = 20260101;
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const pick = (list) => list[Math.floor(rand() * list.length)];

if (reset) {
  const demoProducts = products.map((p) => p.id);
  const marks = demoProducts.map(() => "?").join(",");
  db.prepare(`DELETE FROM sale_items WHERE product_id IN (${marks}) OR sale_id LIKE 'seed-sale-%'`).run(...demoProducts);
  db.prepare(`DELETE FROM stock_history WHERE product_id IN (${marks}) OR id LIKE 'seed-hist-%'`).run(...demoProducts);
  db.prepare("DELETE FROM sales WHERE id LIKE 'seed-sale-%'").run();
  db.prepare(`DELETE FROM products WHERE id IN (${marks})`).run(...demoProducts);
  console.log("reset: demo rows removed");
}

const insertProduct = db.prepare(
  "INSERT OR IGNORE INTO products (id, name, barcode, price, stock, category, created_at, updated_at, sync_status) VALUES (?,?,?,?,?,?,?,?, 'pending')",
);
const insertSale = db.prepare(
  "INSERT OR IGNORE INTO sales (id, total_amount, payment_method, status, created_at, sync_status) VALUES (?,?,?,?,?, 'pending')",
);
const insertItem = db.prepare(
  "INSERT OR IGNORE INTO sale_items (id, sale_id, product_id, quantity, price_at_sale) VALUES (?,?,?,?,?)",
);
const insertHistory = db.prepare(
  "INSERT OR IGNORE INTO stock_history (id, product_id, product_name, previous_stock, current_stock, change_amount, reason, created_at, sync_status) VALUES (?,?,?,?,?,?,?,?, 'pending')",
);

const summary = db.transaction(() => {
  let addedProducts = 0;
  for (const p of products) {
    const createdAt = now - 30 * day + products.indexOf(p) * 60;
    addedProducts += insertProduct.run(p.id, p.name, p.barcode, p.price, p.stock, p.category, createdAt, createdAt).changes;
    insertHistory.run(`seed-hist-${p.id}`, p.id, p.name, 0, p.stock, p.stock, "Initial Stock", createdAt);
  }

  // 24 sales over the last 14 days.
  let addedSales = 0;
  for (let i = 0; i < 24; i++) {
    const saleId = `${S}${i + 1}`;
    const createdAt = now - Math.floor(rand() * 14 * day);
    const count = 1 + Math.floor(rand() * 4);
    const lines = [];
    for (let j = 0; j < count; j++) {
      const product = pick(products);
      if (lines.some((line) => line.product.id === product.id)) continue;
      lines.push({ product, quantity: 1 + Math.floor(rand() * 3) });
    }
    const total = Math.round(lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0) * 100) / 100;
    addedSales += insertSale.run(saleId, total, pick(methods), "Completed", createdAt).changes;
    for (const [j, line] of lines.entries()) {
      insertItem.run(`seed-item-${i + 1}-${j + 1}`, saleId, line.product.id, line.quantity, line.product.price);
    }
  }
  return { addedProducts, addedSales };
})();

const count = (row) => db.prepare("SELECT count(*) AS c FROM " + row).get().c;
console.log(
  `seeded: products +${summary.addedProducts}, sales +${summary.addedSales} | totals: products=${count("products")}, sales=${count("sales")}, sale_items=${count("sale_items")}, stock_history=${count("stock_history")}`,
);
db.close();
