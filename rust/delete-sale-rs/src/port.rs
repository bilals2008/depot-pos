//! The Rust port of `electron/db/db.js`.
//!
//! `deleteSale` is ported here. It copies the SQLite file named by `DEPOT_DB_PATH`
//! once per process (to `%TEMP%\depot-delete-sale-<pid>.sqlite`) and works on that
//! copy, so a replay always starts from the same rows the recording started from.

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
        let target =
            std::env::temp_dir().join(format!("depot-delete-sale-{}.sqlite", std::process::id()));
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

/// Port of `deleteSale` (`electron/db/db.js:474`).
pub fn delete_sale(sale_id: Value) -> Result<Value, String> {
    let sale_id = match sale_id {
        Value::String(text) => text,
        Value::Number(number) => number.to_string(),
        Value::Null => "null".to_string(),
        _ => return Err("TypeError: saleId is not text".to_string()),
    };

    let mut connection = open_db()?;
    let transaction = connection
        .transaction()
        .map_err(|e| format!("Error: {e}"))?;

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

    // Soft delete the items, then the sale. `sales` has no `updatedAt` in `schema.js`.
    transaction
        .execute(
            "update \"sale_items\" set \"deleted_at\" = ?1 where \"sale_id\" = ?2",
            params![now_seconds(), sale_id],
        )
        .map_err(|e| format!("Error: {e}"))?;

    transaction
        .execute(
            "update \"sales\" set \"deleted_at\" = ?1, \"sync_status\" = 'pending' \
             where \"id\" = ?2",
            params![now_seconds(), sale_id],
        )
        .map_err(|e| format!("Error: {e}"))?;

    transaction.commit().map_err(|e| format!("Error: {e}"))?;

    Ok(obj(vec![("success", Value::Bool(true))]))
}
