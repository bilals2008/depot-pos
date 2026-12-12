//! The Rust port of `electron/db/db.js`.
//!
//! `deleteProduct` is ported here. It copies the SQLite file named by
//! `DEPOT_DB_PATH` once per process (to `%TEMP%\depot-delete-product-<pid>.sqlite`)
//! and works on that copy, so a replay always starts from the same rows the
//! recording started from.

#![forbid(unsafe_code)]

use std::sync::OnceLock;

use rusqlite::{Connection, OptionalExtension, params};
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
        let target = std::env::temp_dir().join(format!(
            "depot-delete-product-{}.sqlite",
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

/// Port of `deleteProduct` (`electron/db/db.js:535`).
pub fn delete_product(id: Value) -> Result<Value, String> {
    let id = match id {
        Value::String(text) => text,
        Value::Number(number) => number.to_string(),
        Value::Null => "null".to_string(),
        _ => return Err("TypeError: id is not text".to_string()),
    };

    let mut connection = open_db()?;
    let transaction = connection
        .transaction()
        .map_err(|e| format!("Error: {e}"))?;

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
