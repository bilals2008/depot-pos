//! The Rust port of `electron/db/db.js`.
//!
//! `createSale` is ported here. It copies the SQLite file named by
//! `DEPOT_DB_PATH` once per process (to `%TEMP%\depot-create-sale-<pid>.sqlite`)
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
        let target =
            std::env::temp_dir().join(format!("depot-create-sale-{}.sqlite", std::process::id()));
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

fn text_field(value: &Value, key: &str) -> Result<String, String> {
    match value.get(key) {
        Some(Value::String(text)) => Ok(text.clone()),
        Some(Value::Number(number)) => Ok(number.to_string()),
        _ => Err(format!("TypeError: saleData.{key} is missing")),
    }
}

fn number_field(value: &Value, key: &str) -> Result<f64, String> {
    match value.get(key) {
        Some(Value::Number(number)) => Ok(number.as_f64().unwrap_or(0.0)),
        _ => Err(format!("TypeError: saleData.{key} is missing")),
    }
}

fn integer_field(value: &Value, key: &str) -> Result<i64, String> {
    match value.get(key) {
        Some(Value::Number(number)) => Ok(number.as_i64().unwrap_or(0)),
        _ => Err(format!("TypeError: item.{key} is missing")),
    }
}

/// Port of `createSale` (`electron/db/db.js:285`).
pub fn create_sale(arg0: Value) -> Result<Value, String> {
    let id = text_field(&arg0, "id")?;
    let total_amount = number_field(&arg0, "totalAmount")?;
    let payment_method = text_field(&arg0, "paymentMethod")?;
    let items = match arg0.get("items") {
        Some(Value::Array(items)) => items.clone(),
        _ => {
            return Err(
                "TypeError: Cannot read properties of undefined (reading 'Symbol.iterator')"
                    .to_string(),
            );
        }
    };

    let mut connection = open_db()?;
    let transaction = connection
        .transaction()
        .map_err(|e| format!("Error: {e}"))?;

    transaction
        .execute(
            "insert into \"sales\" (\"id\", \"total_amount\", \"payment_method\", \"created_at\") \
             values (?1, ?2, ?3, ?4)",
            params![id, total_amount, payment_method, now_seconds()],
        )
        .map_err(|e| format!("SqliteError: {e}"))?;

    for item in &items {
        let product_id = text_field(item, "productId")?;
        let quantity = integer_field(item, "quantity")?;
        let price = number_field(item, "price")?;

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
