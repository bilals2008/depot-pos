//! The Rust port of `electron/db/db.js`.
//!
//! `getAllProducts` and `getStockHistory` are ported here. Both open the SQLite
//! file named by `DEPOT_DB_PATH` read-only and return the same JSON the original
//! returns, with timestamps as `{"$date": "..."}` markers.

#![forbid(unsafe_code)]

use rusqlite::Connection;
use serde_json::{Map, Value};

fn obj(pairs: Vec<(&str, Option<Value>)>) -> Value {
    let mut map = Map::new();
    for (key, value) in pairs {
        map.insert(key.to_string(), value.unwrap_or(Value::Null));
    }
    Value::Object(map)
}

fn date_marker(seconds: Option<i64>) -> Value {
    match seconds {
        Some(seconds) => obj(vec![(
            "$date",
            Some(Value::String(iso_from_seconds(seconds))),
        )]),
        None => Value::Null,
    }
}

fn text(value: Option<String>) -> Value {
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

/// Format whole seconds since the Unix epoch the way `Date.prototype.toISOString` does.
fn iso_from_seconds(seconds: i64) -> String {
    let days = seconds.div_euclid(86_400);
    let mut rem = seconds.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    let hour = rem / 3600;
    rem %= 3600;
    let minute = rem / 60;
    let second = rem % 60;
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.000Z",
        year, month, day, hour, minute, second
    )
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

fn open_db() -> Result<Connection, String> {
    let path = match std::env::var("DEPOT_DB_PATH") {
        Ok(path) if !path.is_empty() => path,
        _ => return Err("Error: DEPOT_DB_PATH is not set".to_string()),
    };
    Connection::open(&path).map_err(|e| format!("Error: cannot open {path}: {e}"))
}

/// Port of `getAllProducts` (`electron/db/db.js:253`).
pub fn get_all_products() -> Result<Value, String> {
    let connection = open_db()?;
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
                ("id", row.get::<_, Option<String>>(0)?.map(Value::String)),
                ("name", row.get::<_, Option<String>>(1)?.map(Value::String)),
                (
                    "barcode",
                    row.get::<_, Option<String>>(2)?.map(Value::String),
                ),
                ("price", Some(number(row.get::<_, f64>(3)?))),
                ("stock", Some(integer(row.get::<_, Option<i64>>(4)?))),
                (
                    "category",
                    row.get::<_, Option<String>>(5)?.map(Value::String),
                ),
                (
                    "createdAt",
                    Some(date_marker(row.get::<_, Option<i64>>(6)?)),
                ),
                (
                    "updatedAt",
                    Some(date_marker(row.get::<_, Option<i64>>(7)?)),
                ),
                ("syncStatus", Some(text(row.get::<_, Option<String>>(8)?))),
                (
                    "lastSyncedAt",
                    Some(date_marker(row.get::<_, Option<i64>>(9)?)),
                ),
                (
                    "deletedAt",
                    Some(date_marker(row.get::<_, Option<i64>>(10)?)),
                ),
            ]))
        })
        .map_err(|e| format!("Error: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Error: {e}"))?;

    Ok(Value::Array(rows))
}

/// Port of `getStockHistory` (`electron/db/db.js:527`).
pub fn get_stock_history() -> Result<Value, String> {
    let connection = open_db()?;
    let mut statement = connection
        .prepare(
            "select \"id\", \"product_id\", \"product_name\", \"previous_stock\", \"current_stock\", \
             \"change_amount\", \"reason\", \"created_at\", \"sync_status\", \"last_synced_at\" \
             from \"stock_history\" order by \"created_at\" desc",
        )
        .map_err(|e| format!("Error: {e}"))?;

    let rows = statement
        .query_map([], |row| {
            Ok(obj(vec![
                ("id", row.get::<_, Option<String>>(0)?.map(Value::String)),
                (
                    "productId",
                    row.get::<_, Option<String>>(1)?.map(Value::String),
                ),
                (
                    "productName",
                    row.get::<_, Option<String>>(2)?.map(Value::String),
                ),
                (
                    "previousStock",
                    Some(integer(row.get::<_, Option<i64>>(3)?)),
                ),
                ("currentStock", Some(integer(row.get::<_, Option<i64>>(4)?))),
                ("changeAmount", Some(integer(row.get::<_, Option<i64>>(5)?))),
                (
                    "reason",
                    row.get::<_, Option<String>>(6)?.map(Value::String),
                ),
                (
                    "createdAt",
                    Some(date_marker(row.get::<_, Option<i64>>(7)?)),
                ),
                ("syncStatus", Some(text(row.get::<_, Option<String>>(8)?))),
                (
                    "lastSyncedAt",
                    Some(date_marker(row.get::<_, Option<i64>>(9)?)),
                ),
            ]))
        })
        .map_err(|e| format!("Error: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Error: {e}"))?;

    Ok(Value::Array(rows))
}
