//! The database layer of the app, ported from `electron/db/db.js`.
//!
//! One connection for the whole app, opened on the real database file in the app
//! data folder. Every function here matched the recording of its JS original
//! (see `rust/*-rs`); the only difference is the file: the ports copy it per
//! process for a fair replay, this module keeps the app's file open.

#![forbid(unsafe_code)]

use std::path::Path;
use std::sync::Mutex;

use rusqlite::types::Value as SqlValue;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{Map, Value};

pub struct Db {
    conn: Mutex<Connection>,
}

// ---------- small JSON helpers ----------

fn obj(pairs: Vec<(&str, Value)>) -> Value {
    let mut map = Map::new();
    for (key, value) in pairs {
        map.insert(key.to_string(), value);
    }
    Value::Object(map)
}

fn undefined() -> Value {
    obj(vec![("$undefined", Value::Bool(true))])
}

fn opt_text(value: Option<String>) -> Value {
    match value {
        Some(text) => Value::String(text),
        None => Value::Null,
    }
}

fn number(value: f64) -> Value {
    Value::Number(serde_json::Number::from_f64(value).unwrap_or(0.into()))
}

fn integer(value: Option<i64>) -> Value {
    match value {
        Some(value) => Value::Number(value.into()),
        None => Value::Null,
    }
}

fn date_marker(seconds: Option<i64>) -> Value {
    match seconds {
        Some(seconds) => obj(vec![("$date", Value::String(iso_from_seconds(seconds)))]),
        None => Value::Null,
    }
}

fn now_seconds() -> i64 {
    match std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
        Ok(duration) => duration.as_secs() as i64,
        Err(_) => 0,
    }
}

/// Format whole seconds since the Unix epoch the way `Date.prototype.toISOString` does.
fn iso_from_seconds(seconds: i64) -> String {
    let days = seconds.div_euclid(86_400);
    let mut rem = seconds.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    let hour = rem / 3600;
    rem %= 3600;
    let minute = rem / 60;
    let second = rem % 60;
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.000Z")
}

/// Howard Hinnant's `civil_from_days`: days since 1970-01-01 to a civil date.
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let day_of_era = z - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let mp = (5 * day_of_year + 2) / 153;
    let day = (day_of_year - (153 * mp + 2) / 5 + 1) as u32;
    let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if month <= 2 { year + 1 } else { year }, month, day)
}

/// Days since 1970-01-01 for a proleptic Gregorian date.
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = if year >= 0 { year } else { year - 399 } / 400;
    let yoe = year - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `new Date(text).getTime()` for the shapes the app sends.
fn parse_date_millis(text: &str) -> Option<i64> {
    let bytes = text.as_bytes();
    if bytes.len() < 10 {
        return None;
    }
    let number = |at: usize, len: usize| -> Option<i64> {
        let slice = text.get(at..at + len)?;
        if !slice.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        slice.parse().ok()
    };
    let year = number(0, 4)?;
    let month = number(5, 2)?;
    let day = number(8, 2)?;
    let mut millis = days_from_civil(year, month, day) * 86_400_000;
    if bytes.len() == 10 {
        return Some(millis);
    }
    if bytes[10] != b'T' && bytes[10] != b't' && bytes[10] != b' ' {
        return None;
    }
    let hour = number(11, 2)?;
    let minute = number(14, 2)?;
    let second = number(17, 2)?;
    millis += ((hour * 60 + minute) * 60 + second) * 1000;
    let mut at = 19;
    if bytes.get(at) == Some(&b'.') {
        let mut fraction = 0i64;
        let mut digits = 0;
        at += 1;
        while at < bytes.len() && bytes[at].is_ascii_digit() {
            if digits < 3 {
                fraction = fraction * 10 + i64::from(bytes[at] - b'0');
            }
            digits += 1;
            at += 1;
        }
        while digits < 3 {
            fraction *= 10;
            digits += 1;
        }
        millis += fraction;
    }
    match bytes.get(at) {
        Some(b'Z') | Some(b'z') | None => Some(millis),
        Some(&sign) if sign == b'+' || sign == b'-' => {
            let offset_hour = number(at + 1, 2)?;
            let offset_minute = number(at + 4, 2).unwrap_or(0);
            let offset = (offset_hour * 60 + offset_minute) * 60_000;
            Some(if sign == b'+' {
                millis - offset
            } else {
                millis + offset
            })
        }
        _ => None,
    }
}

/// A `Date` argument as drizzle's `dateToSql` stores it: whole seconds.
fn date_seconds(value: &Value, name: &str) -> Result<i64, String> {
    let millis = match value {
        Value::Object(marker) => match marker.get("$date") {
            Some(Value::String(text)) if text != "Invalid" => parse_date_millis(text),
            _ => None,
        },
        Value::Number(number) => number.as_f64().map(|ms| ms as i64),
        Value::String(text) => parse_date_millis(text),
        _ => None,
    };
    match millis {
        Some(millis) => Ok(millis.div_euclid(1000)),
        None => Err(format!("Error: {name} is not a valid date")),
    }
}

fn text_field(value: &Value, key: &str) -> Result<Option<String>, String> {
    match value.get(key) {
        Some(Value::String(text)) => Ok(Some(text.clone())),
        Some(Value::Number(number)) => Ok(Some(number.to_string())),
        Some(Value::Null) | None => Ok(None),
        _ => Err(format!("TypeError: {key} is not text")),
    }
}

fn required_text(value: &Value, key: &str) -> Result<String, String> {
    text_field(value, key)?.ok_or_else(|| format!("TypeError: {key} is missing"))
}

fn number_field(value: &Value, key: &str) -> Result<Option<f64>, String> {
    match value.get(key) {
        Some(Value::Number(number)) => Ok(Some(number.as_f64().unwrap_or(0.0))),
        Some(Value::Null) | None => Ok(None),
        _ => Err(format!("TypeError: {key} is not a number")),
    }
}

fn id_text(value: &Value) -> Result<String, String> {
    match value {
        Value::String(text) => Ok(text.clone()),
        Value::Number(number) => Ok(number.to_string()),
        Value::Null => Ok("null".to_string()),
        _ => Err("TypeError: id is not text".to_string()),
    }
}

fn text_items(value: &Value, key: &str) -> Result<Vec<Value>, String> {
    match value.get(key) {
        Some(Value::Array(items)) => Ok(items.clone()),
        Some(Value::Null) | None => Ok(Vec::new()),
        _ => Err(format!("TypeError: {key} is not iterable")),
    }
}

fn quantity_field(value: &Value) -> Result<i64, String> {
    match value.get("quantity") {
        Some(Value::Number(number)) => Ok(number.as_i64().unwrap_or(0)),
        _ => Err("Error: item.quantity is missing".to_string()),
    }
}

fn item_text(value: &Value, key: &str) -> String {
    match value.get(key) {
        Some(Value::String(text)) => text.clone(),
        Some(Value::Number(number)) => number.to_string(),
        Some(Value::Bool(flag)) => flag.to_string(),
        _ => "undefined".to_string(),
    }
}

// ---------- schema ----------

const TABLES: &str = r#"
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      barcode TEXT UNIQUE,
      price REAL NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      category TEXT,
      created_at INTEGER,
      updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      total_amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      status TEXT DEFAULT 'Completed',
      created_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS sale_items (
      id TEXT PRIMARY KEY,
      sale_id TEXT NOT NULL REFERENCES sales(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      quantity INTEGER NOT NULL,
      price_at_sale REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stock_history (
      id TEXT PRIMARY KEY,
      product_id TEXT,
      product_name TEXT,
      previous_stock INTEGER,
      current_stock INTEGER,
      change_amount INTEGER,
      reason TEXT,
      created_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS sync_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER
    );
"#;

const INDEXES: &str = r#"
      CREATE INDEX IF NOT EXISTS products_updated_at_idx ON products(updated_at);
      CREATE INDEX IF NOT EXISTS products_barcode_idx ON products(barcode);
      CREATE INDEX IF NOT EXISTS products_sync_status_idx ON products(sync_status);
      CREATE INDEX IF NOT EXISTS sales_created_at_idx ON sales(created_at);
      CREATE INDEX IF NOT EXISTS sales_sync_status_idx ON sales(sync_status);
      CREATE INDEX IF NOT EXISTS sale_items_sale_id_idx ON sale_items(sale_id);
      CREATE INDEX IF NOT EXISTS sale_items_product_id_idx ON sale_items(product_id);
"#;

fn has_column(connection: &Connection, table: &str, column: &str) -> bool {
    let Ok(mut statement) = connection.prepare(&format!("pragma table_info({table})")) else {
        return true;
    };
    let names: Vec<String> = match statement.query_map([], |row| row.get::<_, String>(1)) {
        Ok(rows) => rows.filter_map(Result::ok).collect(),
        Err(_) => return true,
    };
    names.iter().any(|name| name == column)
}

/// The same tables and columns `initDb` creates in `electron/db/db.js`.
fn migrate(connection: &Connection) -> Result<(), String> {
    connection
        .execute_batch(TABLES)
        .map_err(|e| format!("Error: {e}"))?;

    if !has_column(connection, "sales", "status") {
        let _ = connection.execute(
            "ALTER TABLE sales ADD COLUMN status TEXT DEFAULT 'Completed'",
            [],
        );
    }
    for table in ["products", "sales", "stock_history"] {
        for column in ["sync_status", "last_synced_at", "updated_at"] {
            if !has_column(connection, table, column) {
                let sql = match column {
                    "sync_status" => {
                        format!("ALTER TABLE {table} ADD COLUMN sync_status TEXT DEFAULT 'pending'")
                    }
                    _ => format!("ALTER TABLE {table} ADD COLUMN {column} INTEGER"),
                };
                let _ = connection.execute(&sql, []);
            }
        }
        if table == "products" && !has_column(connection, table, "deleted_at") {
            let _ = connection.execute("ALTER TABLE products ADD COLUMN deleted_at INTEGER", []);
        }
    }
    let _ = connection.execute("ALTER TABLE sales ADD COLUMN deleted_at INTEGER", []);
    let _ = connection.execute("ALTER TABLE sale_items ADD COLUMN deleted_at INTEGER", []);
    connection
        .execute_batch(INDEXES)
        .map_err(|e| format!("Error: {e}"))?;

    Ok(())
}

// ---------- the database ----------

impl Db {
    /// Opens the app's database file and migrates it like `initDb` does.
    pub fn open(dir: &Path) -> Result<Self, String> {
        std::fs::create_dir_all(dir).map_err(|e| format!("Error: {e}"))?;
        let path = dir.join("database.sqlite");
        let connection = Connection::open(&path)
            .map_err(|e| format!("Error: cannot open {}: {e}", path.display()))?;
        connection
            .pragma_update(None, "journal_mode", "WAL")
            .map_err(|e| format!("Error: {e}"))?;
        migrate(&connection)?;
        Ok(Self {
            conn: Mutex::new(connection),
        })
    }

    fn conn(&self) -> Result<std::sync::MutexGuard<'_, Connection>, String> {
        self.conn
            .lock()
            .map_err(|_| "Error: database lock is poisoned".to_string())
    }

    /// Port of `getAllProducts`.
    pub fn get_all_products(&self) -> Result<Value, String> {
        let connection = self.conn()?;
        let mut statement = connection
            .prepare(
                "select \"id\", \"name\", \"barcode\", \"price\", \"stock\", \"category\", \
                 \"created_at\", \"updated_at\", \"sync_status\", \"last_synced_at\", \"deleted_at\" \
                 from \"products\" where \"deleted_at\" is null order by \"created_at\" desc",
            )
            .map_err(|e| format!("Error: {e}"))?;

        let rows = statement
            .query_map([], |row| {
                Ok(obj(vec![
                    ("id", opt_text(row.get::<_, Option<String>>(0)?)),
                    ("name", opt_text(row.get::<_, Option<String>>(1)?)),
                    ("barcode", opt_text(row.get::<_, Option<String>>(2)?)),
                    ("price", number(row.get::<_, f64>(3)?)),
                    ("stock", integer(row.get::<_, Option<i64>>(4)?)),
                    ("category", opt_text(row.get::<_, Option<String>>(5)?)),
                    ("createdAt", date_marker(row.get::<_, Option<i64>>(6)?)),
                    ("updatedAt", date_marker(row.get::<_, Option<i64>>(7)?)),
                    ("syncStatus", opt_text(row.get::<_, Option<String>>(8)?)),
                    ("lastSyncedAt", date_marker(row.get::<_, Option<i64>>(9)?)),
                    ("deletedAt", date_marker(row.get::<_, Option<i64>>(10)?)),
                ]))
            })
            .map_err(|e| format!("Error: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Error: {e}"))?;

        Ok(Value::Array(rows))
    }

    /// Port of `getStockHistory`.
    pub fn get_stock_history(&self) -> Result<Value, String> {
        let connection = self.conn()?;
        let mut statement = connection
            .prepare(
                "select \"id\", \"product_id\", \"product_name\", \"previous_stock\", \
                 \"current_stock\", \"change_amount\", \"reason\", \"created_at\", \"sync_status\", \
                 \"last_synced_at\" from \"stock_history\" order by \"created_at\" desc",
            )
            .map_err(|e| format!("Error: {e}"))?;

        let rows = statement
            .query_map([], |row| {
                Ok(obj(vec![
                    ("id", opt_text(row.get::<_, Option<String>>(0)?)),
                    ("productId", opt_text(row.get::<_, Option<String>>(1)?)),
                    ("productName", opt_text(row.get::<_, Option<String>>(2)?)),
                    ("previousStock", integer(row.get::<_, Option<i64>>(3)?)),
                    ("currentStock", integer(row.get::<_, Option<i64>>(4)?)),
                    ("changeAmount", integer(row.get::<_, Option<i64>>(5)?)),
                    ("reason", opt_text(row.get::<_, Option<String>>(6)?)),
                    ("createdAt", date_marker(row.get::<_, Option<i64>>(7)?)),
                    ("syncStatus", opt_text(row.get::<_, Option<String>>(8)?)),
                    ("lastSyncedAt", date_marker(row.get::<_, Option<i64>>(9)?)),
                ]))
            })
            .map_err(|e| format!("Error: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Error: {e}"))?;

        Ok(Value::Array(rows))
    }

    /// Port of `getSalesPaginated({ page, pageSize, sortBy, sortOrder, searchTerm })`.
    pub fn get_sales_paginated(&self, arg0: Value) -> Result<Value, String> {
        let object = match &arg0 {
            Value::Object(map) => Some(map),
            Value::Null => {
                return Err(
                    "TypeError: Cannot read properties of null (reading 'page')".to_string()
                );
            }
            _ => None,
        };
        let get = |key: &str| object.and_then(|map| map.get(key));
        let number_or = |value: Option<&Value>, default: f64| match value {
            Some(Value::Number(n)) => n.as_f64().unwrap_or(default),
            Some(Value::String(text)) => text.trim().parse::<f64>().unwrap_or(default),
            _ => default,
        };
        let page = number_or(get("page"), 1.0);
        let page_size = number_or(get("pageSize"), 13.0);
        let sort_by = match get("sortBy") {
            Some(Value::String(text)) => text.clone(),
            _ => "date".to_string(),
        };
        let sort_order = match get("sortOrder") {
            Some(Value::String(text)) => text.clone(),
            _ => "desc".to_string(),
        };
        let search_term = match get("searchTerm") {
            Some(Value::String(text)) if !text.is_empty() => Some(text.clone()),
            Some(Value::Number(n)) => {
                let n = n.as_f64().unwrap_or(0.0);
                (n != 0.0).then(|| format!("{n}"))
            }
            _ => None,
        };

        let connection = self.conn()?;
        let mut where_sql = String::from("\"deleted_at\" is null");
        let mut filter_binds: Vec<SqlValue> = Vec::new();
        if let Some(term) = &search_term {
            where_sql.push_str(" and \"id\" like ?");
            filter_binds.push(SqlValue::Text(format!("%{term}%")));
        }

        let total_count: i64 = connection
            .query_row(
                &format!("select count(*) from \"sales\" where {where_sql}"),
                rusqlite::params_from_iter(filter_binds.iter()),
                |row| row.get(0),
            )
            .map_err(|e| format!("Error: {e}"))?;

        let offset = (page - 1.0) * page_size;
        if !offset.is_finite() || !page_size.is_finite() {
            return Err("RangeError: page or pageSize is not a finite number".to_string());
        }

        let column = match sort_by.as_str() {
            "total" => "\"total_amount\"",
            "status" => "\"status\"",
            "id" => "\"id\"",
            _ => "\"created_at\"",
        };
        let direction = if sort_order == "asc" { "asc" } else { "desc" };

        let mut page_binds = filter_binds;
        page_binds.push(SqlValue::Integer(page_size as i64));
        page_binds.push(SqlValue::Integer(offset as i64));

        let mut statement = connection
            .prepare(&format!(
                "select \"id\", \"total_amount\", \"payment_method\", \"status\", \"created_at\", \
                 \"sync_status\", \"last_synced_at\", \"deleted_at\" from \"sales\" \
                 where {where_sql} order by {column} {direction} limit ? offset ?"
            ))
            .map_err(|e| format!("Error: {e}"))?;

        struct SaleRow {
            id: String,
            total_amount: f64,
            payment_method: String,
            status: Option<String>,
            created_at: Option<i64>,
            sync_status: Option<String>,
            last_synced_at: Option<i64>,
            deleted_at: Option<i64>,
        }

        let rows = statement
            .query_map(rusqlite::params_from_iter(page_binds.iter()), |row| {
                Ok(SaleRow {
                    id: row.get(0)?,
                    total_amount: row.get(1)?,
                    payment_method: row.get(2)?,
                    status: row.get(3)?,
                    created_at: row.get(4)?,
                    sync_status: row.get(5)?,
                    last_synced_at: row.get(6)?,
                    deleted_at: row.get(7)?,
                })
            })
            .map_err(|e| format!("Error: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Error: {e}"))?;

        if rows.is_empty() {
            return Ok(obj(vec![
                ("sales", Value::Array(Vec::new())),
                ("totalCount", Value::Number(total_count.into())),
            ]));
        }

        let ids: Vec<String> = rows.iter().map(|row| row.id.clone()).collect();
        let placeholders = vec!["?"; ids.len()].join(", ");
        let mut items_statement = connection
            .prepare(&format!(
                "select \"sale_items\".\"sale_id\", \"sale_items\".\"product_id\", \
                 \"sale_items\".\"quantity\", \"sale_items\".\"price_at_sale\", \"products\".\"name\" \
                 from \"sale_items\" left join \"products\" \
                 on \"sale_items\".\"product_id\" = \"products\".\"id\" \
                 where \"sale_items\".\"sale_id\" in ({placeholders})"
            ))
            .map_err(|e| format!("Error: {e}"))?;
        let item_binds: Vec<SqlValue> = ids.into_iter().map(SqlValue::Text).collect();
        let items = items_statement
            .query_map(rusqlite::params_from_iter(item_binds.iter()), |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, i64>(2)?,
                    row.get::<_, f64>(3)?,
                    row.get::<_, Option<String>>(4)?,
                ))
            })
            .map_err(|e| format!("Error: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Error: {e}"))?;

        let mut sales = Vec::with_capacity(rows.len());
        for row in rows {
            let mut mapped_items = Vec::new();
            for (sale_id, product_id, quantity, price, product_name) in &items {
                if sale_id != &row.id {
                    continue;
                }
                let name = match product_name {
                    Some(name) if !name.is_empty() => name.clone(),
                    _ => "Unknown Product".to_string(),
                };
                mapped_items.push(obj(vec![
                    ("id", Value::String(product_id.clone())),
                    ("name", Value::String(name)),
                    ("quantity", Value::Number((*quantity).into())),
                    ("price", number(*price)),
                ]));
            }

            let status = match &row.status {
                Some(status) if !status.is_empty() => status.clone(),
                _ => "Completed".to_string(),
            };

            sales.push(obj(vec![
                ("id", Value::String(row.id)),
                ("totalAmount", number(row.total_amount)),
                ("paymentMethod", Value::String(row.payment_method)),
                ("status", Value::String(status)),
                ("createdAt", date_marker(row.created_at)),
                ("syncStatus", opt_text(row.sync_status)),
                ("lastSyncedAt", date_marker(row.last_synced_at)),
                ("deletedAt", date_marker(row.deleted_at)),
                ("date", date_marker(row.created_at)),
                ("total", number(row.total_amount)),
                ("items", Value::Array(mapped_items)),
            ]));
        }

        Ok(obj(vec![
            ("sales", Value::Array(sales)),
            ("totalCount", Value::Number(total_count.into())),
        ]))
    }

    /// Port of `getSales(startDate, endDate)`.
    pub fn get_sales(&self, start_date: Value, end_date: Value) -> Result<Value, String> {
        let start = date_seconds(&start_date, "startDate")?;
        let end = date_seconds(&end_date, "endDate")?;
        let connection = self.conn()?;
        let mut statement = connection
            .prepare(
                "select \"id\", \"total_amount\", \"payment_method\", \"status\", \"created_at\", \
                 \"sync_status\", \"last_synced_at\", \"deleted_at\" from \"sales\" \
                 where \"created_at\" >= ?1 and \"created_at\" <= ?2 and \"deleted_at\" is null \
                 order by \"created_at\" desc",
            )
            .map_err(|e| format!("Error: {e}"))?;

        let rows = statement
            .query_map(params![start, end], |row| {
                Ok(obj(vec![
                    ("id", opt_text(row.get::<_, Option<String>>(0)?)),
                    ("totalAmount", number(row.get::<_, f64>(1)?)),
                    ("paymentMethod", opt_text(row.get::<_, Option<String>>(2)?)),
                    ("status", opt_text(row.get::<_, Option<String>>(3)?)),
                    ("createdAt", date_marker(row.get::<_, Option<i64>>(4)?)),
                    ("syncStatus", opt_text(row.get::<_, Option<String>>(5)?)),
                    ("lastSyncedAt", date_marker(row.get::<_, Option<i64>>(6)?)),
                    ("deletedAt", date_marker(row.get::<_, Option<i64>>(7)?)),
                ]))
            })
            .map_err(|e| format!("Error: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Error: {e}"))?;

        Ok(Value::Array(rows))
    }

    /// Port of `addProduct(productData)`.
    pub fn add_product(&self, product_data: Value) -> Result<Value, String> {
        let id = text_field(&product_data, "id")?;
        let name = text_field(&product_data, "name")?;
        let barcode = text_field(&product_data, "barcode")?;
        let price = number_field(&product_data, "price")?;
        let stock = number_field(&product_data, "stock")?;
        let category = text_field(&product_data, "category")?;
        // Callers such as the Excel import can name the stock change themselves.
        let reason = text_field(&product_data, "reason")?
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| "Initial Stock".to_string());
        let date_field = |key: &str| match product_data.get(key) {
            None | Some(Value::Null) => Ok(now_seconds()),
            _ => Err("TypeError: value.getTime is not a function".to_string()),
        };
        let created_at = date_field("createdAt")?;
        let updated_at = date_field("updatedAt")?;

        let mut guard = self.conn()?;
        let transaction = guard.transaction().map_err(|e| format!("Error: {e}"))?;
        transaction
            .execute(
                "insert into \"products\" (\"id\", \"name\", \"barcode\", \"price\", \"stock\", \
                 \"category\", \"created_at\", \"updated_at\") values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![id, name, barcode, price, stock, category, created_at, updated_at],
            )
            .map_err(|e| format!("Error: {e}"))?;

        if let Some(stock) = stock.filter(|stock| *stock > 0.0) {
            transaction
                .execute(
                    r#"insert into "stock_history" ("id", "product_id", "product_name",
                     "previous_stock", "current_stock", "change_amount", "reason", "created_at")
                     values (?1, ?2, ?3, 0, ?4, ?4, ?5, ?6)"#,
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        id,
                        name,
                        stock,
                        reason,
                        now_seconds()
                    ],
                )
                .map_err(|e| format!("Error: {e}"))?;
        }

        transaction.commit().map_err(|e| format!("Error: {e}"))?;
        Ok(obj(vec![("success", Value::Bool(true))]))
    }

    /// Port of `createSale(saleData)`.
    pub fn create_sale(&self, sale_data: Value) -> Result<Value, String> {
        let id = required_text(&sale_data, "id")?;
        let total_amount = number_field(&sale_data, "totalAmount")?
            .ok_or_else(|| "TypeError: saleData.totalAmount is missing".to_string())?;
        let payment_method = required_text(&sale_data, "paymentMethod")?;
        let items = match sale_data.get("items") {
            Some(Value::Array(items)) => items.clone(),
            _ => {
                return Err(
                    "TypeError: Cannot read properties of undefined (reading 'Symbol.iterator')"
                        .to_string(),
                );
            }
        };

        let mut guard = self.conn()?;
        let transaction = guard.transaction().map_err(|e| format!("Error: {e}"))?;

        transaction
            .execute(
                "insert into \"sales\" (\"id\", \"total_amount\", \"payment_method\", \"created_at\") \
                 values (?1, ?2, ?3, ?4)",
                params![id, total_amount, payment_method, now_seconds()],
            )
            .map_err(|e| format!("SqliteError: {e}"))?;

        for item in &items {
            let product_id = required_text(item, "productId")?;
            let quantity = quantity_field(item)?;
            let price = number_field(item, "price")?
                .ok_or_else(|| "TypeError: item.price is missing".to_string())?;

            transaction
                .execute(
                    "insert into \"sale_items\" (\"id\", \"sale_id\", \"product_id\", \"quantity\", \
                     \"price_at_sale\") values (?1, ?2, ?3, ?4, ?5)",
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        id,
                        product_id,
                        quantity,
                        price
                    ],
                )
                .map_err(|e| format!("SqliteError: {e}"))?;

            let product = transaction
                .query_row(
                    "select \"name\", \"stock\" from \"products\" where \"id\" = ?1",
                    params![product_id],
                    |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
                )
                .optional()
                .map_err(|e| format!("Error: {e}"))?;

            let Some((name, previous_stock)) = product else {
                continue;
            };
            if previous_stock < quantity {
                return Err(format!("Insufficient stock for product: {name}"));
            }

            let current_stock = previous_stock - quantity;
            transaction
                .execute(
                    "update \"products\" set \"stock\" = ?1, \"sync_status\" = 'pending' \
                     where \"id\" = ?2",
                    params![current_stock, product_id],
                )
                .map_err(|e| format!("Error: {e}"))?;

            transaction
                .execute(
                    "insert into \"stock_history\" (\"id\", \"product_id\", \"product_name\", \
                     \"previous_stock\", \"current_stock\", \"change_amount\", \"reason\", \"created_at\") \
                     values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        product_id,
                        name,
                        previous_stock,
                        current_stock,
                        -quantity,
                        format!("Sale #{id}"),
                        now_seconds()
                    ],
                )
                .map_err(|e| format!("Error: {e}"))?;
        }

        transaction.commit().map_err(|e| format!("Error: {e}"))?;
        Ok(obj(vec![
            ("success", Value::Bool(true)),
            ("id", Value::String(id)),
        ]))
    }

    /// Port of `processReturn({ saleId, returnedItems, exchangeItems, returnMode, reason })`.
    pub fn process_return(&self, data: Value) -> Result<Value, String> {
        let sale_id = item_text(&data, "saleId");
        let return_mode = item_text(&data, "returnMode");
        let reason = item_text(&data, "reason");
        let returned_items = text_items(&data, "returnedItems")?;
        let exchange_items = text_items(&data, "exchangeItems")?;

        let mut guard = self.conn()?;
        let transaction = guard.transaction().map_err(|e| format!("Error: {e}"))?;

        // `sales` has no `updatedAt` in `schema.js`, so drizzle drops it from the set.
        let status = if return_mode == "cash" {
            "Returned"
        } else {
            "Exchanged"
        };
        transaction
            .execute(
                "update \"sales\" set \"status\" = ?1, \"sync_status\" = 'pending' where \"id\" = ?2",
                params![status, sale_id],
            )
            .map_err(|e| format!("Error: {e}"))?;

        for item in &returned_items {
            let product_id = item_text(item, "id");
            let quantity = quantity_field(item)?;
            apply_stock_change(
                &transaction,
                &product_id,
                quantity,
                format!("Return: {reason} (Sale #{sale_id})"),
            )?;
        }

        if return_mode == "exchange" {
            for item in &exchange_items {
                let product_id = item_text(item, "id");
                let quantity = quantity_field(item)?;
                apply_stock_change(
                    &transaction,
                    &product_id,
                    -quantity,
                    format!("Exchange: {reason} (Sale #{sale_id})"),
                )?;
            }
        }

        transaction.commit().map_err(|e| format!("Error: {e}"))?;
        Ok(obj(vec![("success", Value::Bool(true))]))
    }

    /// Port of `updateProduct(productData)`.
    pub fn update_product(&self, product_data: Value) -> Result<Value, String> {
        let id = text_field(&product_data, "id")?.unwrap_or_default();
        let name = text_field(&product_data, "name")?;
        let barcode = text_field(&product_data, "barcode")?;
        let price = number_field(&product_data, "price")?.unwrap_or(f64::NAN);
        let stock = number_field(&product_data, "stock")?.unwrap_or(f64::NAN);
        let category = text_field(&product_data, "category")?;
        // Callers such as the Excel import can name the stock change themselves.
        let reason = text_field(&product_data, "reason")?
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| "Manual Adjustment".to_string());

        let mut guard = self.conn()?;
        let transaction = guard.transaction().map_err(|e| format!("Error: {e}"))?;

        let old_stock = transaction
            .query_row(
                "select \"stock\" from \"products\" where \"id\" = ?1",
                params![id],
                |row| row.get::<_, i64>(0),
            )
            .optional()
            .map_err(|e| format!("Error: {e}"))?;

        transaction
            .execute(
                "update \"products\" set \"name\" = ?1, \"barcode\" = ?2, \"price\" = ?3, \
                 \"stock\" = ?4, \"category\" = ?5, \"updated_at\" = ?6 where \"id\" = ?7",
                params![name, barcode, price, stock, category, now_seconds(), id],
            )
            .map_err(|e| format!("Error: {e}"))?;

        if let Some(previous_stock) = old_stock.filter(|stock_value| *stock_value as f64 != stock) {
            transaction
                .execute(
                    r#"insert into "stock_history" ("id", "product_id", "product_name",
                     "previous_stock", "current_stock", "change_amount", "reason", "created_at")
                     values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)"#,
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        id,
                        name,
                        previous_stock,
                        stock,
                        stock - previous_stock as f64,
                        reason,
                        now_seconds()
                    ],
                )
                .map_err(|e| format!("Error: {e}"))?;
        }

        transaction.commit().map_err(|e| format!("Error: {e}"))?;
        Ok(undefined())
    }

    /// Port of `deleteSale(saleId)`.
    pub fn delete_sale(&self, sale_id: Value) -> Result<Value, String> {
        let sale_id = id_text(&sale_id)?;
        let mut guard = self.conn()?;
        let transaction = guard.transaction().map_err(|e| format!("Error: {e}"))?;

        let mut statement = transaction
            .prepare("select \"product_id\", \"quantity\" from \"sale_items\" where \"sale_id\" = ?1")
            .map_err(|e| format!("Error: {e}"))?;
        let items: Vec<(String, i64)> = statement
            .query_map(params![sale_id], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| format!("Error: {e}"))?
            .collect::<Result<_, _>>()
            .map_err(|e| format!("Error: {e}"))?;
        drop(statement);

        for (product_id, quantity) in &items {
            let product = transaction
                .query_row(
                    "select \"name\", \"stock\" from \"products\" where \"id\" = ?1",
                    params![product_id],
                    |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
                )
                .optional()
                .map_err(|e| format!("Error: {e}"))?;
            let Some((name, stock)) = product else {
                continue;
            };

            let current_stock = stock + quantity;
            let now = now_seconds();
            transaction
                .execute(
                    "update \"products\" set \"stock\" = ?1, \"updated_at\" = ?2, \
                     \"sync_status\" = 'pending' where \"id\" = ?3",
                    params![current_stock, now, product_id],
                )
                .map_err(|e| format!("Error: {e}"))?;

            transaction
                .execute(
                    "insert into \"stock_history\" (\"id\", \"product_id\", \"product_name\", \
                     \"previous_stock\", \"current_stock\", \"change_amount\", \"reason\", \"created_at\") \
                     values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        product_id,
                        name,
                        stock,
                        current_stock,
                        quantity,
                        format!("Sale {sale_id} deleted"),
                        now
                    ],
                )
                .map_err(|e| format!("Error: {e}"))?;
        }

        transaction
            .execute(
                "update \"sale_items\" set \"deleted_at\" = ?1 where \"sale_id\" = ?2",
                params![now_seconds(), sale_id],
            )
            .map_err(|e| format!("Error: {e}"))?;
        transaction
            .execute(
                "update \"sales\" set \"deleted_at\" = ?1, \"sync_status\" = 'pending' where \"id\" = ?2",
                params![now_seconds(), sale_id],
            )
            .map_err(|e| format!("Error: {e}"))?;

        transaction.commit().map_err(|e| format!("Error: {e}"))?;
        Ok(obj(vec![("success", Value::Bool(true))]))
    }

    /// Port of `deleteProduct(id)`.
    pub fn delete_product(&self, id: Value) -> Result<Value, String> {
        let id = id_text(&id)?;
        let mut guard = self.conn()?;
        let transaction = guard.transaction().map_err(|e| format!("Error: {e}"))?;

        let product = transaction
            .query_row(
                "select \"name\", \"stock\" from \"products\" where \"id\" = ?1",
                params![id],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
            )
            .optional()
            .map_err(|e| format!("Error: {e}"))?;

        let Some((name, stock)) = product else {
            return Ok(obj(vec![
                ("success", Value::Bool(false)),
                ("message", Value::String("Product not found".to_string())),
            ]));
        };

        transaction
            .execute(
                "update \"products\" set \"deleted_at\" = ?1, \"sync_status\" = 'pending' \
                 where \"id\" = ?2",
                params![now_seconds(), id],
            )
            .map_err(|e| format!("Error: {e}"))?;

        transaction
            .execute(
                "insert into \"stock_history\" (\"id\", \"product_id\", \"product_name\", \
                 \"previous_stock\", \"current_stock\", \"change_amount\", \"reason\", \"created_at\") \
                 values (?1, ?2, ?3, ?4, 0, ?5, 'Product Deleted', ?6)",
                params![
                    uuid::Uuid::new_v4().to_string(),
                    id,
                    name,
                    stock,
                    -stock,
                    now_seconds()
                ],
            )
            .map_err(|e| format!("Error: {e}"))?;

        transaction.commit().map_err(|e| format!("Error: {e}"))?;
        Ok(obj(vec![("success", Value::Bool(true))]))
    }

    /// Saves a whole Excel import in one transaction. A bad row rolls back every
    /// row, so the shop never gets half of a file. A known barcode updates that
    /// product, even when it was deleted before (the barcode stays unique, so the
    /// row is brought back). Any other barcode becomes a new product.
    pub fn import_products(&self, rows: Value) -> Result<Value, String> {
        let Value::Array(rows) = rows else {
            return Err("TypeError: rows is not a list".to_string());
        };

        let mut guard = self.conn()?;
        let transaction = guard.transaction().map_err(|e| format!("Error: {e}"))?;
        let mut added = 0i64;
        let mut updated = 0i64;

        for row in rows {
            let name = required_text(&row, "name")?;
            let barcode = required_text(&row, "barcode")?;
            let price = number_field(&row, "price")?.unwrap_or(f64::NAN);
            let stock = number_field(&row, "stock")?.unwrap_or(0.0) as i64;
            let now = now_seconds();

            let existing = transaction
                .query_row(
                    r#"select "id", "stock" from "products" where "barcode" = ?1"#,
                    params![barcode],
                    |row| Ok((row.get::<_, String>(0)?, row.get::<_, f64>(1)?)),
                )
                .optional()
                .map_err(|e| format!("Error: {e}"))?;

            let history = |id: &str, previous: i64| {
                transaction.execute(
                    r#"insert into "stock_history" ("id", "product_id", "product_name",
                       "previous_stock", "current_stock", "change_amount", "reason", "created_at",
                       "sync_status") values (?1, ?2, ?3, ?4, ?5, ?6, 'Excel import', ?7, 'pending')"#,
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        id,
                        name,
                        previous,
                        stock,
                        stock - previous,
                        now
                    ],
                )
            };

            match existing {
                Some((id, previous_stock)) => {
                    transaction
                        .execute(
                            r#"update "products" set "name" = ?1, "price" = ?2, "stock" = ?3,
                               "deleted_at" = null, "sync_status" = 'pending',
                               "updated_at" = ?4 where "id" = ?5"#,
                            params![name, price, stock, now, id],
                        )
                        .map_err(|e| format!("Error: {e}"))?;
                    if previous_stock as i64 != stock {
                        history(&id, previous_stock as i64)
                            .map_err(|e| format!("Error: {e}"))?;
                    }
                    updated += 1;
                }
                None => {
                    let id = uuid::Uuid::new_v4().to_string();
                    transaction
                        .execute(
                            r#"insert into "products" ("id", "name", "barcode", "price", "stock",
                               "created_at", "updated_at") values (?1, ?2, ?3, ?4, ?5, ?6, ?6)"#,
                            params![id, name, barcode, price, stock, now],
                        )
                        .map_err(|e| format!("Error: {e}"))?;
                    if stock > 0 {
                        history(&id, 0).map_err(|e| format!("Error: {e}"))?;
                    }
                    added += 1;
                }
            }
        }

        transaction.commit().map_err(|e| format!("Error: {e}"))?;
        Ok(obj(vec![
            ("added", Value::from(added)),
            ("updated", Value::from(updated)),
        ]))
    }
}

fn apply_stock_change(
    transaction: &rusqlite::Transaction<'_>,
    product_id: &str,
    delta: i64,
    reason: String,
) -> Result<(), String> {
    let product = transaction
        .query_row(
            "select \"name\", \"stock\" from \"products\" where \"id\" = ?1",
            params![product_id],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
        )
        .optional()
        .map_err(|e| format!("Error: {e}"))?;

    let Some((name, previous_stock)) = product else {
        return Ok(());
    };

    let current_stock = previous_stock + delta;
    let now = now_seconds();
    transaction
        .execute(
            "update \"products\" set \"stock\" = ?1, \"sync_status\" = 'pending', \
             \"updated_at\" = ?2 where \"id\" = ?3",
            params![current_stock, now, product_id],
        )
        .map_err(|e| format!("Error: {e}"))?;

    transaction
        .execute(
            "insert into \"stock_history\" (\"id\", \"product_id\", \"product_name\", \
             \"previous_stock\", \"current_stock\", \"change_amount\", \"reason\", \"created_at\", \
             \"sync_status\") values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'pending')",
            params![
                uuid::Uuid::new_v4().to_string(),
                product_id,
                name,
                previous_stock,
                current_stock,
                delta,
                reason,
                now
            ],
        )
        .map_err(|e| format!("Error: {e}"))?;

    Ok(())
}
