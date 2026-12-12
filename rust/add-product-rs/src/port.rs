//! The Rust port of `electron/db/db.js`.
//!
//! `addProduct` is ported here. It copies the SQLite file named by `DEPOT_DB_PATH`
//! once per process (to `%TEMP%\depot-add-product-<pid>.sqlite`) and works on that
//! copy, so a replay always starts from the same rows the recording started from.

#![forbid(unsafe_code)]

use std::sync::OnceLock;

use rusqlite::{Connection, params};
use serde_json::{Map, Value};

fn obj(pairs: Vec<(&str, Value)>) -> Value {
    let mut map = Map::new();
    for (key, value) in pairs {
        map.insert(key.to_string(), value);
    }
    Value::Object(map)
}

fn db_copy() -> Result<String, String> {
    static COPY: OnceLock<Result<String, String>> = OnceLock::new();
    COPY.get_or_init(|| {
        let source = match std::env::var("DEPOT_DB_PATH") {
            Ok(path) if !path.is_empty() => path,
            _ => return Err("Error: DEPOT_DB_PATH is not set".to_string()),
        };
        let target =
            std::env::temp_dir().join(format!("depot-add-product-{}.sqlite", std::process::id()));
        std::fs::copy(&source, &target).map_err(|e| format!("Error: {e}"))?;
        Ok(target.to_string_lossy().to_string())
    })
    .clone()
}

fn open_db() -> Result<Connection, String> {
    let path = db_copy()?;
    Connection::open(&path).map_err(|e| format!("Error: cannot open {path}: {e}"))
}

fn now_seconds() -> i64 {
    match std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
        Ok(duration) => duration.as_secs() as i64,
        Err(_) => 0,
    }
}

fn text_field(value: &Value, key: &str) -> Result<Option<String>, String> {
    match value.get(key) {
        Some(Value::String(text)) => Ok(Some(text.clone())),
        Some(Value::Number(number)) => Ok(Some(number.to_string())),
        Some(Value::Null) | None => Ok(None),
        _ => Err(format!("TypeError: productData.{key} is not text")),
    }
}

fn number_field(value: &Value, key: &str) -> Result<Option<f64>, String> {
    match value.get(key) {
        Some(Value::Number(number)) => Ok(Some(number.as_f64().unwrap_or(0.0))),
        Some(Value::Null) | None => Ok(None),
        _ => Err(format!("TypeError: productData.{key} is not a number")),
    }
}

/// `created_at` and `updated_at`: now when the caller gave none. Drizzle maps the
/// column with `mode: 'timestamp'`, so any value that is not a `Date` fails the same
/// way it does in JS.
fn date_field(value: &Value, key: &str) -> Result<i64, String> {
    match value.get(key) {
        None | Some(Value::Null) => Ok(now_seconds()),
        _ => Err("TypeError: value.getTime is not a function".to_string()),
    }
}

/// Port of `addProduct` (`electron/db/db.js:263`).
pub fn add_product(product_data: Value) -> Result<Value, String> {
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
    let created_at = date_field(&product_data, "createdAt")?;
    let updated_at = date_field(&product_data, "updatedAt")?;

    let mut connection = open_db()?;
    let transaction = connection
        .transaction()
        .map_err(|e| format!("Error: {e}"))?;

    transaction
        .execute(
            "insert into \"products\" (\"id\", \"name\", \"barcode\", \"price\", \"stock\", \
             \"category\", \"created_at\", \"updated_at\") values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id, name, barcode, price, stock, category, created_at, updated_at
            ],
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
