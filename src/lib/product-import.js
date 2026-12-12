// File: depot-pos/src/lib/product-import.js
// Reads a product list from an Excel or CSV file. The sheet needs a header row
// with at least a name column. Barcode, price and stock are optional.
import * as XLSX from "xlsx";

const HEADER_ALIASES = {
  name: ["name", "product", "product name", "item", "item name", "title"],
  barcode: ["barcode", "barcode / id", "code", "sku", "id"],
  price: ["price", "sale price", "rate", "retail price", "unit price", "amount"],
  stock: ["stock", "quantity", "qty", "stock qty", "units", "in stock"],
};

const normalize = (value) => String(value ?? "").trim().toLowerCase();

const pick = (row, keys) => {
  for (const key of keys) {
    const found = Object.keys(row).find((header) => normalize(header) === key);
    if (found !== undefined && normalize(row[found]) !== "") {
      return row[found];
    }
  }
  return "";
};

const toNumber = (value, fallback = 0) => {
  const cleaned = String(value ?? "").replace(/[^0-9.-]/g, "");
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const randomBarcode = () => Math.floor(100000000000 + Math.random() * 900000000000).toString();

/** Turns sheet rows into product objects. Bad rows go to `invalid`. */
export const parseProductRows = (rows) => {
  const valid = [];
  const invalid = [];
  const seen = new Set();

  rows.forEach((row, index) => {
    const line = index + 2; // header is line 1
    if (!row || Object.values(row).every((value) => normalize(value) === "")) {
      return;
    }

    const name = String(pick(row, HEADER_ALIASES.name)).trim();
    if (!name) {
      invalid.push({ line, reason: "Name is missing" });
      return;
    }

    const barcode = String(pick(row, HEADER_ALIASES.barcode)).trim() || randomBarcode();
    const price = toNumber(pick(row, HEADER_ALIASES.price), -1);
    if (price < 0) {
      invalid.push({ line, reason: "Price is not a number" });
      return;
    }

    const stock = Math.max(0, Math.trunc(toNumber(pick(row, HEADER_ALIASES.stock), 0)));
    const key = barcode.toLowerCase();
    if (seen.has(key)) {
      invalid.push({ line, reason: `Barcode ${barcode} is used twice` });
      return;
    }
    seen.add(key);

    valid.push({ name, barcode, price, stock });
  });

  return { valid, invalid };
};

/** Reads the first sheet of an .xlsx, .xls or .csv file. */
export const readProductsFromFile = async (file) => {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { valid: [], invalid: [{ line: 0, reason: "The file has no sheet" }] };
  }
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" });
  return parseProductRows(rows);
};

/** Gives the user a sheet with the right headers and one example row. */
export const downloadImportTemplate = () => {
  const sheet = XLSX.utils.json_to_sheet([
    { Name: "Example Pen", Barcode: "100000000001", Price: 120, Stock: 25 },
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Products");
  XLSX.writeFile(workbook, "Product_Import_Template.xlsx");
};
