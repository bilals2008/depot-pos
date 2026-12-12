//! Replays the recordings of the JS originals against `db.rs`, so the app's
//! database layer is checked by the same cases the ports passed.

#![cfg(test)]

use serde_json::Value;

use crate::db::Db;

const UNITS: [(&str, usize); 9] = [
    ("get-sales-paginated-rs", 0),
    ("read-queries-rs", 0),
    ("create-sale-rs", 0),
    ("process-return-rs", 0),
    ("update-product-rs", 0),
    ("delete-sale-rs", 0),
    ("delete-product-rs", 0),
    ("add-product-rs", 0),
    ("get-sales-rs", 0),
];

fn temp_dir() -> std::path::PathBuf {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("depot-parity-{nanos}"));
    std::fs::create_dir_all(&dir).expect("temp dir");
    dir
}

/// Case values that legitimately change between runs: dates and generated ids.
fn normalize(value: &Value) -> Value {
    match value {
        Value::Object(map) => {
            if map.len() == 1 && map.contains_key("$date") {
                return Value::String("<date>".to_string());
            }
            Value::Object(map.iter().map(|(k, v)| (k.clone(), normalize(v))).collect())
        }
        Value::Array(items) => Value::Array(items.iter().map(normalize).collect()),
        // `20` and `20.0` come from different number types but are one JS number.
        Value::Number(number) => Value::Number(
            serde_json::Number::from_f64(number.as_f64().unwrap_or(0.0))
                .unwrap_or_else(|| 0.into()),
        ),
        Value::String(text) => {
            let is_uuid = text.len() == 36
                && text.as_bytes().iter().enumerate().all(|(i, b)| match i {
                    8 | 13 | 18 | 23 => *b == b'-',
                    _ => b.is_ascii_hexdigit(),
                });
            if is_uuid {
                Value::String("<uuid>".to_string())
            } else {
                value.clone()
            }
        }
        other => other.clone(),
    }
}

fn call(db: &Db, function: &str, args: &[Value]) -> Result<Value, String> {
    match function {
        "getAllProducts" => db.get_all_products(),
        "getStockHistory" => db.get_stock_history(),
        "getSalesPaginated" => db.get_sales_paginated(args[0].clone()),
        "getSales" => db.get_sales(args[0].clone(), args[1].clone()),
        "addProduct" => db.add_product(args[0].clone()),
        "createSale" => db.create_sale(args[0].clone()),
        "processReturn" => db.process_return(args[0].clone()),
        "updateProduct" => db.update_product(args[0].clone()),
        "deleteSale" => db.delete_sale(args[0].clone()),
        "deleteProduct" => db.delete_product(args[0].clone()),
        other => Err(format!("unknown function {other}")),
    }
}

#[test]
fn replays_every_recording() {
    let manifest = env!("CARGO_MANIFEST_DIR");
    let fixture = format!("{manifest}/../rust/fixtures/db.sqlite");
    let mut failures = Vec::new();

    for (crate_name, _) in UNITS {
        let cases_path = format!("{manifest}/../rust/{crate_name}/cases.jsonl");
        let text = std::fs::read_to_string(&cases_path).expect("cases.jsonl");
        let dir = temp_dir();
        std::fs::copy(&fixture, dir.join("database.sqlite")).expect("fixture copy");
        let db = Db::open(&dir).expect("open database");

        for (index, line) in text.lines().filter(|line| !line.trim().is_empty()).enumerate() {
            let case: Value = serde_json::from_str(line).expect("case json");
            let function = case["fn"].as_str().expect("fn");
            let args = case["args"].as_array().expect("args");
            let actual = call(&db, function, args);
            let expected_ok = case.get("ok").map(normalize);
            let expected_error = case["error"].as_str().map(str::to_string);

            let same = match (&actual, &expected_ok, &expected_error) {
                (Ok(value), Some(expected), _) => normalize(value) == *expected,
                // The recording keeps the message; the class is prefixed on the Rust side.
                (Err(message), None, Some(expected)) => {
                    let class = ["TypeError: ", "RangeError: ", "Error: ", "SqliteError: "]
                        .iter()
                        .find_map(|prefix| message.strip_prefix(prefix));
                    class.unwrap_or(message) == expected
                }
                _ => false,
            };
            if !same {
                failures.push(format!(
                    "{crate_name} case {} ({function}): expected {:?}, got {:?}",
                    index + 1,
                    expected_ok.or_else(|| expected_error.map(Value::String)),
                    actual
                ));
            }
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    assert!(failures.is_empty(), "{}", failures.join("\n"));
}
