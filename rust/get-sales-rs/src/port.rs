//! The Rust port of `electron/db/db.js`.
//!
//! `getSales` is ported here. It reads the SQLite file named by `DEPOT_DB_PATH`
//! without changing it.

#![forbid(unsafe_code)]

use rusqlite::{Connection, params};
use serde_json::{Map, Value};

fn obj(pairs: Vec<(&str, Value)>) -> Value {
    let mut map = Map::new();
    for (key, value) in pairs {
        map.insert(key.to_string(), value);
    }
    Value::Object(map)
}

fn open_db() -> Result<Connection, String> {
    let path = match std::env::var("DEPOT_DB_PATH") {
        Ok(path) if !path.is_empty() => path,
        _ => return Err("Error: DEPOT_DB_PATH is not set".to_string()),
    };
    Connection::open_with_flags(&path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("Error: cannot open {path}: {e}"))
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

fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

/// `new Date(text).getTime()` in milliseconds for the shapes the app sends.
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
fn date_seconds(value: Option<&Value>, name: &str) -> Result<i64, String> {
    let millis = match value {
        Some(Value::Object(marker)) => match marker.get("$date") {
            Some(Value::String(text)) if text != "Invalid" => parse_date_millis(text),
            _ => None,
        },
        Some(Value::Number(number)) => number.as_f64().map(|ms| ms as i64),
        Some(Value::String(text)) => parse_date_millis(text),
        _ => None,
    };
    match millis {
        Some(millis) => Ok(millis.div_euclid(1000)),
        None => Err(format!("Error: {name} is not a valid date")),
    }
}

fn date_value(seconds: i64) -> Value {
    let millis = seconds * 1000;
    let days = millis.div_euclid(86_400_000);
    let rest = millis.rem_euclid(86_400_000);
    let (year, month, day) = civil_from_days(days);
    let hour = rest / 3_600_000;
    let minute = rest % 3_600_000 / 60_000;
    let second = rest % 60_000 / 1000;
    let millis_part = rest % 1000;
    let mut marker = Map::new();
    marker.insert(
        "$date".to_string(),
        Value::String(format!(
            "{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{millis_part:03}Z"
        )),
    );
    Value::Object(marker)
}

fn optional_text(value: Option<String>) -> Value {
    match value {
        Some(text) => Value::String(text),
        None => Value::Null,
    }
}

fn optional_date(value: Option<i64>) -> Value {
    match value {
        Some(seconds) => date_value(seconds),
        None => Value::Null,
    }
}

/// Port of `getSales` (`electron/db/db.js:6`).
pub fn get_sales(start_date: Value, end_date: Value) -> Result<Value, String> {
    let start = date_seconds(Some(&start_date), "startDate")?;
    let end = date_seconds(Some(&end_date), "endDate")?;

    let connection = open_db()?;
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
                ("id", optional_text(row.get::<_, Option<String>>(0)?)),
                ("totalAmount", Value::from(row.get::<_, f64>(1)?)),
                (
                    "paymentMethod",
                    optional_text(row.get::<_, Option<String>>(2)?),
                ),
                ("status", optional_text(row.get::<_, Option<String>>(3)?)),
                ("createdAt", optional_date(row.get::<_, Option<i64>>(4)?)),
                (
                    "syncStatus",
                    optional_text(row.get::<_, Option<String>>(5)?),
                ),
                ("lastSyncedAt", optional_date(row.get::<_, Option<i64>>(6)?)),
                ("deletedAt", optional_date(row.get::<_, Option<i64>>(7)?)),
            ]))
        })
        .map_err(|e| format!("Error: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Error: {e}"))?;

    Ok(Value::Array(rows))
}
