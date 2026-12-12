//! The Rust port of `electron/db/db.js`.
//!
//! `getSalesPaginated` is ported here. It opens the same SQLite file the original
//! uses and returns the same JSON values the original returns: page rows with
//! their items, `date` and `total` aliases, `status` defaulted to "Completed",
//! and timestamps as `{"$date": "..."}` markers (seconds stored, ISO out).
//!
//! Database file: the path in the `DEPOT_DB_PATH` environment variable, opened
//! read-only. The Tauri build will pass its own app-data path here instead.

#![forbid(unsafe_code)]

use rusqlite::Connection;
use rusqlite::types::Value as SqlValue;
use serde_json::{Map, Value};

// ---------- small JSON helpers ----------

fn obj(pairs: Vec<(&str, Value)>) -> Value {
    let mut map = Map::new();
    for (key, value) in pairs {
        map.insert(key.to_string(), value);
    }
    Value::Object(map)
}

fn date_marker(seconds: Option<i64>) -> Value {
    match seconds {
        Some(seconds) => obj(vec![("$date", Value::String(iso_from_seconds(seconds)))]),
        None => Value::Null,
    }
}

fn opt_text(value: Option<String>) -> Value {
    match value {
        Some(text) => Value::String(text),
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

// ---------- argument reading ----------

struct Params {
    page: f64,
    page_size: f64,
    sort_by: String,
    sort_order: String,
    search_term: Option<String>,
}

/// JS number coercion for `page` and `pageSize`: a number stays, a numeric string
/// is parsed, anything else falls back to the default.
fn number_or(value: Option<&Value>, default: f64) -> Result<f64, String> {
    match value {
        None | Some(Value::Null) => Ok(default),
        Some(Value::Number(n)) => Ok(n.as_f64().unwrap_or(default)),
        Some(Value::Bool(_)) => Ok(default),
        Some(Value::String(text)) => Ok(text.trim().parse::<f64>().unwrap_or(default)),
        Some(_) => Ok(default),
    }
}

/// JS truthiness for `searchTerm`; strings and numbers are used as the pattern base.
fn search_text(value: Option<&Value>) -> Option<String> {
    match value {
        None | Some(Value::Null) => None,
        Some(Value::Bool(true)) => Some("true".to_string()),
        Some(Value::Bool(false)) => None,
        Some(Value::Number(n)) => {
            let number = n.as_f64().unwrap_or(0.0);
            if number == 0.0 {
                None
            } else {
                Some(js_number_text(number))
            }
        }
        Some(Value::String(text)) => {
            if text.is_empty() {
                None
            } else {
                Some(text.clone())
            }
        }
        Some(Value::Array(_)) | Some(Value::Object(_)) => None,
    }
}

/// `String(number)` for the values that reach a LIKE pattern.
fn js_number_text(number: f64) -> String {
    if number.fract() == 0.0 && number.abs() < 1e21 {
        format!("{}", number as i64)
    } else {
        format!("{}", number)
    }
}

fn read_params(arg: &Value) -> Result<Params, String> {
    let object = match arg {
        Value::Object(map) => Some(map),
        Value::Null => {
            return Err("TypeError: Cannot read properties of null (reading 'page')".to_string());
        }
        Value::Array(_) | Value::String(_) | Value::Number(_) | Value::Bool(_) => None,
    };
    let get = |key: &str| object.and_then(|map| map.get(key));
    Ok(Params {
        page: number_or(get("page"), 1.0)?,
        page_size: number_or(get("pageSize"), 13.0)?,
        sort_by: match get("sortBy") {
            Some(Value::String(text)) => text.clone(),
            _ => "date".to_string(),
        },
        sort_order: match get("sortOrder") {
            Some(Value::String(text)) => text.clone(),
            _ => "desc".to_string(),
        },
        search_term: search_text(get("searchTerm")),
    })
}

// ---------- the query ----------

fn db_file() -> Result<String, String> {
    match std::env::var("DEPOT_DB_PATH") {
        Ok(path) if !path.is_empty() => Ok(path),
        _ => Err("Error: DEPOT_DB_PATH is not set".to_string()),
    }
}

fn open_db() -> Result<Connection, String> {
    let path = db_file()?;
    Connection::open(&path).map_err(|e| format!("Error: cannot open {path}: {e}"))
}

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

struct ItemRow {
    sale_id: String,
    product_id: String,
    quantity: i64,
    price: f64,
    product_name: Option<String>,
}

/// Port of `getSalesPaginated` (`electron/db/db.js:28`).
pub fn get_sales_paginated(arg0: Value) -> Result<Value, String> {
    let params = read_params(&arg0)?;
    let connection = open_db()?;

    let mut where_sql = String::from("\"sales\".\"deleted_at\" is null");
    let mut filter_binds: Vec<SqlValue> = Vec::new();
    if let Some(term) = &params.search_term {
        where_sql.push_str(" and \"sales\".\"id\" like ?");
        filter_binds.push(SqlValue::Text(format!("%{term}%")));
    }

    let count_sql = format!("select count(*) from \"sales\" where {where_sql}");
    let total_count: i64 = connection
        .query_row(
            &count_sql,
            rusqlite::params_from_iter(filter_binds.iter()),
            |row| row.get(0),
        )
        .map_err(|e| format!("Error: {e}"))?;

    let offset = (params.page - 1.0) * params.page_size;
    if !offset.is_finite() || !params.page_size.is_finite() {
        return Err("RangeError: page or pageSize is not a finite number".to_string());
    }

    let column = match params.sort_by.as_str() {
        "total" => "\"sales\".\"total_amount\"",
        "status" => "\"sales\".\"status\"",
        "id" => "\"sales\".\"id\"",
        _ => "\"sales\".\"created_at\"",
    };
    let direction = if params.sort_order == "asc" {
        "asc"
    } else {
        "desc"
    };

    let page_sql = format!(
        "select \"sales\".\"id\", \"sales\".\"total_amount\", \"sales\".\"payment_method\", \
         \"sales\".\"status\", \"sales\".\"created_at\", \"sales\".\"sync_status\", \
         \"sales\".\"last_synced_at\", \"sales\".\"deleted_at\" \
         from \"sales\" where {where_sql} order by {column} {direction} limit ? offset ?"
    );

    let mut page_binds = filter_binds;
    page_binds.push(SqlValue::Integer(params.page_size as i64));
    page_binds.push(SqlValue::Integer(offset as i64));

    let mut statement = connection
        .prepare(&page_sql)
        .map_err(|e| format!("Error: {e}"))?;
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
    let items_sql = format!(
        "select \"sale_items\".\"sale_id\", \"sale_items\".\"product_id\", \
         \"sale_items\".\"quantity\", \"sale_items\".\"price_at_sale\", \"products\".\"name\" \
         from \"sale_items\" left join \"products\" \
         on \"sale_items\".\"product_id\" = \"products\".\"id\" \
         where \"sale_items\".\"sale_id\" in ({placeholders})"
    );
    let item_binds: Vec<SqlValue> = ids.into_iter().map(SqlValue::Text).collect();

    let mut items_statement = connection
        .prepare(&items_sql)
        .map_err(|e| format!("Error: {e}"))?;
    let items = items_statement
        .query_map(rusqlite::params_from_iter(item_binds.iter()), |row| {
            Ok(ItemRow {
                sale_id: row.get(0)?,
                product_id: row.get(1)?,
                quantity: row.get(2)?,
                price: row.get(3)?,
                product_name: row.get(4)?,
            })
        })
        .map_err(|e| format!("Error: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Error: {e}"))?;

    let mut sales = Vec::with_capacity(rows.len());
    for row in rows {
        let mut mapped_items = Vec::new();
        for item in items.iter().filter(|item| item.sale_id == row.id) {
            let name = match &item.product_name {
                Some(name) if !name.is_empty() => name.clone(),
                _ => "Unknown Product".to_string(),
            };
            mapped_items.push(obj(vec![
                ("id", Value::String(item.product_id.clone())),
                ("name", Value::String(name)),
                ("quantity", Value::Number(item.quantity.into())),
                (
                    "price",
                    Value::Number(serde_json::Number::from_f64(item.price).unwrap_or(0.into())),
                ),
            ]));
        }

        let status = match &row.status {
            Some(status) if !status.is_empty() => status.clone(),
            _ => "Completed".to_string(),
        };
        let total = serde_json::Number::from_f64(row.total_amount).unwrap_or(0.into());

        sales.push(obj(vec![
            ("id", Value::String(row.id)),
            ("totalAmount", Value::Number(total.clone())),
            ("paymentMethod", Value::String(row.payment_method)),
            ("status", Value::String(status)),
            ("createdAt", date_marker(row.created_at)),
            ("syncStatus", opt_text(row.sync_status)),
            ("lastSyncedAt", date_marker(row.last_synced_at)),
            ("deletedAt", date_marker(row.deleted_at)),
            ("date", date_marker(row.created_at)),
            ("total", Value::Number(total)),
            ("items", Value::Array(mapped_items)),
        ]));
    }

    Ok(obj(vec![
        ("sales", Value::Array(sales)),
        ("totalCount", Value::Number(total_count.into())),
    ]))
}
