//! The Rust port of `electron/db/db.js`.
//!
//! `processReturn` is ported here. It copies the SQLite file named by
//! `DEPOT_DB_PATH` once per process (to `%TEMP%\depot-process-return-<pid>.sqlite`)
//! and works on that copy, so a replay always starts from the same rows the
//! recording started from.

#![forbid(unsafe_code)]

use std::sync::OnceLock;

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value;

fn db_copy() -> Result<String, String> {
    static COPY: OnceLock<Result<String, String>> = OnceLock::new();
    COPY.get_or_init(|| {
        let source = match std::env::var("DEPOT_DB_PATH") {
            Ok(path) if !path.is_empty() => path,
            _ => return Err("Error: DEPOT_DB_PATH is not set".to_string()),
        };
        let target = std::env::temp_dir().join(format!(
            "depot-process-return-{}.sqlite",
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

/// A string field as a JS template literal prints it: missing becomes `undefined`.
fn text_field(value: &Value, key: &str) -> String {
    match value.get(key) {
        Some(Value::String(text)) => text.clone(),
        Some(Value::Number(number)) => number.to_string(),
        Some(Value::Bool(flag)) => flag.to_string(),
        _ => "undefined".to_string(),
    }
}

fn quantity_field(value: &Value) -> Result<i64, String> {
    match value.get("quantity") {
        Some(Value::Number(number)) => Ok(number.as_i64().unwrap_or(0)),
        _ => Err("Error: item.quantity is missing".to_string()),
    }
}

fn items_field(value: &Value, key: &str) -> Result<Vec<Value>, String> {
    match value.get(key) {
        Some(Value::Array(items)) => Ok(items.clone()),
        Some(Value::Null) | None => Ok(Vec::new()),
        _ => Err(format!("TypeError: {key} is not iterable")),
    }
}

struct Product {
    name: String,
    stock: i64,
}

fn apply_change(
    transaction: &rusqlite::Transaction<'_>,
    product_id: &str,
    delta: i64,
    reason: String,
) -> Result<(), String> {
    let product = transaction
        .query_row(
            "select \"name\", \"stock\" from \"products\" where \"id\" = ?1",
            params![product_id],
            |row| {
                Ok(Product {
                    name: row.get(0)?,
                    stock: row.get(1)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Error: {e}"))?;

    let Some(product) = product else {
        return Ok(());
    };

    let previous_stock = product.stock;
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
                product.name,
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

/// Port of `processReturn` (`electron/db/db.js:351`).
pub fn process_return(arg0: Value) -> Result<Value, String> {
    let sale_id = text_field(&arg0, "saleId");
    let return_mode = text_field(&arg0, "returnMode");
    let reason = text_field(&arg0, "reason");
    let returned_items = items_field(&arg0, "returnedItems")?;
    let exchange_items = items_field(&arg0, "exchangeItems")?;

    let mut connection = open_db()?;
    let transaction = connection
        .transaction()
        .map_err(|e| format!("Error: {e}"))?;

    let status = if return_mode == "cash" {
        "Returned"
    } else {
        "Exchanged"
    };
    // The sales table in `schema.js` has no `updatedAt`, so drizzle drops it from the set.
    transaction
        .execute(
            "update \"sales\" set \"status\" = ?1, \"sync_status\" = 'pending' \
             where \"id\" = ?2",
            params![status, sale_id],
        )
        .map_err(|e| format!("Error: {e}"))?;

    for item in &returned_items {
        let product_id = text_field(item, "id");
        let quantity = quantity_field(item)?;
        apply_change(
            &transaction,
            &product_id,
            quantity,
            format!("Return: {reason} (Sale #{sale_id})"),
        )?;
    }

    if return_mode == "exchange" {
        for item in &exchange_items {
            let product_id = text_field(item, "id");
            let quantity = quantity_field(item)?;
            apply_change(
                &transaction,
                &product_id,
                -quantity,
                format!("Exchange: {reason} (Sale #{sale_id})"),
            )?;
        }
    }

    transaction.commit().map_err(|e| format!("Error: {e}"))?;

    let mut out = serde_json::Map::new();
    out.insert("success".to_string(), Value::Bool(true));
    Ok(Value::Object(out))
}
