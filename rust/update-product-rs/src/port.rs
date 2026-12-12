//! The Rust port of `electron/db/db.js`.
//!
//! `updateProduct` is ported here. It copies the SQLite file named by
//! `DEPOT_DB_PATH` once per process (to `%TEMP%\depot-update-product-<pid>.sqlite`)
//! and works on that copy, so a replay always starts from the same rows the
//! recording started from.

#![forbid(unsafe_code)]

use std::sync::OnceLock;

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Map, Value};

/// What the JS function returns: `undefined`.
fn undefined() -> Value {
    let mut marker = Map::new();
    marker.insert("$undefined".to_string(), Value::Bool(true));
    Value::Object(marker)
}

fn db_copy() -> Result<String, String> {
    static COPY: OnceLock<Result<String, String>> = OnceLock::new();
    COPY.get_or_init(|| {
        let source = match std::env::var("DEPOT_DB_PATH") {
            Ok(path) if !path.is_empty() => path,
            _ => return Err("Error: DEPOT_DB_PATH is not set".to_string()),
        };
        let target = std::env::temp_dir().join(format!(
            "depot-update-product-{}.sqlite",
            std::process::id()
        ));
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

fn number_field(value: &Value, key: &str) -> Result<f64, String> {
    match value.get(key) {
        Some(Value::Number(number)) => Ok(number.as_f64().unwrap_or(0.0)),
        Some(Value::Null) | None => Ok(f64::NAN),
        _ => Err(format!("TypeError: productData.{key} is not a number")),
    }
}

/// Port of `updateProduct` (`electron/db/db.js:437`).
pub fn update_product(arg0: Value) -> Result<Value, String> {
    let id = text_field(&arg0, "id")?.unwrap_or_default();
    let name = text_field(&arg0, "name")?;
    let barcode = text_field(&arg0, "barcode")?;
    let price = number_field(&arg0, "price")?;
    let stock = number_field(&arg0, "stock")?;
    let category = text_field(&arg0, "category")?;
    // Callers such as the Excel import can name the stock change themselves.
    let reason = text_field(&arg0, "reason")?
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "Manual Adjustment".to_string());

    let mut connection = open_db()?;
    let transaction = connection
        .transaction()
        .map_err(|e| format!("Error: {e}"))?;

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

    if let Some(previous_stock) = old_stock
        && previous_stock as f64 != stock
    {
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
