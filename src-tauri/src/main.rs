#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod db;
mod parity;

use db::Db;
use serde_json::Value;
use tauri::Manager;

struct AppState {
    db: Db,
}

#[tauri::command]
fn get_all_products(state: tauri::State<'_, AppState>) -> Result<Value, String> {
    state.db.get_all_products()
}

#[tauri::command]
fn get_stock_history(state: tauri::State<'_, AppState>) -> Result<Value, String> {
    state.db.get_stock_history()
}

#[tauri::command]
fn get_sales_paginated(
    state: tauri::State<'_, AppState>,
    params: Value,
) -> Result<Value, String> {
    state.db.get_sales_paginated(params)
}

#[tauri::command]
fn get_sales(
    state: tauri::State<'_, AppState>,
    start_date: Value,
    end_date: Value,
) -> Result<Value, String> {
    state.db.get_sales(start_date, end_date)
}

#[tauri::command]
fn add_product(state: tauri::State<'_, AppState>, product: Value) -> Result<Value, String> {
    state.db.add_product(product)
}

#[tauri::command]
fn create_sale(state: tauri::State<'_, AppState>, sale: Value) -> Result<Value, String> {
    state.db.create_sale(sale)
}

#[tauri::command]
fn process_return(state: tauri::State<'_, AppState>, data: Value) -> Result<Value, String> {
    state.db.process_return(data)
}

#[tauri::command]
fn update_product(state: tauri::State<'_, AppState>, product: Value) -> Result<Value, String> {
    state.db.update_product(product)
}

#[tauri::command]
fn import_products(state: tauri::State<'_, AppState>, rows: Value) -> Result<Value, String> {
    state.db.import_products(rows)
}

#[tauri::command]
fn delete_product(state: tauri::State<'_, AppState>, id: Value) -> Result<Value, String> {
    state.db.delete_product(id)
}

#[tauri::command]
fn delete_sale(state: tauri::State<'_, AppState>, id: Value) -> Result<Value, String> {
    state.db.delete_sale(id)
}

/// Cloud sync is off in the Electron build too; this keeps the UI offline.
#[tauri::command]
fn check_connection() -> bool {
    false
}

fn escape_html(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// The 58mm receipt the Electron build prints, as one HTML page that prints itself.
fn receipt_html(data: &Value) -> String {
    let text = |key: &str| data[key].as_str().map(str::to_string).unwrap_or_default();
    let id = escape_html(&text("id"));
    let date = escape_html(&text("date"));
    let total = data["total"]
        .as_f64()
        .map(|value| value.to_string())
        .unwrap_or_else(|| "0".to_string());

    let mut rows = String::new();
    if let Some(items) = data["items"].as_array() {
        for item in items {
            let name = escape_html(item["name"].as_str().unwrap_or(""));
            let quantity = item["quantity"].as_f64().unwrap_or(0.0);
            let price = item["price"].as_f64().unwrap_or(0.0);
            rows.push_str(&format!(
                "<div class=\"row\"><div style=\"width:60%\">{name}</div>\
                 <div style=\"width:15%\">{quantity}</div>\
                 <div style=\"width:25%;text-align:right\">{}</div></div>",
                price * quantity
            ));
        }
    }

    format!(
        r#"<html><head><meta charset="utf-8"><title>Receipt</title><style>
            body {{ width: 58mm; margin: 0; padding: 5px; font-family: 'Courier New', monospace; font-size: 12px; }}
            .header {{ text-align: center; margin-bottom: 10px; }}
            .divider {{ border-top: 1px dashed black; margin: 5px 0; }}
            .row {{ display: flex; justify-content: space-between; }}
            .bold {{ font-weight: bold; }}
            @media print {{ body {{ width: auto; }} }}
        </style></head><body>
          <div class="header"><div class="bold">Orion Orbit by The Orion School</div><div>Shop #12, Market Area</div></div>
          <div class="divider"></div>
          <div>Order: {id}</div>
          <div>Date: <span id="receipt-date">{date}</span></div>
          <div class="divider"></div>
          {rows}
          <div class="divider"></div>
          <div class="row bold"><div>TOTAL</div><div>PKR {total}</div></div>
          <div class="divider"></div>
          <div style="text-align: center; margin-top: 10px;">Thank You!</div>
          <div style="margin-top: 10px; border-top: 1px dashed black; padding-top: 5px; text-align: center;">
            <div class="bold" style="margin-bottom: 2px;">Terms &amp; Conditions</div>
            <div>Pencils and pens are not returnable after use.</div>
          </div>
        </body></html>"#
    )
}

/// Opens a hidden window with the receipt; the page prints on the default
/// printer (kiosk printing, so no dialog) and calls `receipt_ready`.
/// The window label is fixed, so prints never pile up.
#[tauri::command]
async fn print_receipt(app: tauri::AppHandle, data: Value) -> Result<Value, String> {
    if let Some(old) = app.get_webview_window("receipt-print") {
        let _ = old.close();
    }

    let dry_run = std::env::var("DEPOT_PRINT_DRY_RUN").as_deref() == Ok("1");
    let html = receipt_html(&data);
    let init = format!(
        "window.__RECEIPT_AUTO__ = true; window.__RECEIPT_DRY__ = {dry_run}; window.__RECEIPT_HTML__ = {};",
        serde_json::to_string(&html).map_err(|e| format!("Error: {e}"))?
    );

    tauri::WebviewWindowBuilder::new(
        &app,
        "receipt-print",
        tauri::WebviewUrl::App("receipt.html".into()),
    )
    .title("Receipt")
    .visible(false)
    .skip_taskbar(true)
    .initialization_script(&init)
    .build()
    .map_err(|e| format!("Error: {e}"))?;

    Ok(serde_json::json!({ "success": true }))
}

/// The hidden receipt page calls this after it asked the printer: close the window.
#[tauri::command]
async fn receipt_ready(webview: tauri::Webview) -> Result<(), String> {
    eprintln!("Receipt sent to the default printer");
    let window = webview.window();
    std::thread::spawn(move || {
        // Give the spooler a moment before the webview goes away.
        std::thread::sleep(std::time::Duration::from_millis(1500));
        let _ = window.close();
    });
    Ok(())
}

/// Not wired yet: the cloud config the Setup page saves lives in the Electron build.
#[tauri::command]
fn save_config() -> bool {
    true
}

/// Open a link in the shop's browser. Only web links open.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only http and https links can open.".into());
    }

    #[cfg(target_os = "windows")]
    let spawned = std::process::Command::new("rundll32.exe")
        .arg("url.dll,FileProtocolHandler")
        .arg(&url)
        .spawn();

    #[cfg(not(target_os = "windows"))]
    let spawned = std::process::Command::new("xdg-open").arg(&url).spawn();

    spawned.map_err(|e| format!("Error: {e}"))?;
    Ok(())
}

fn main() {
    // WebView2 prints with no dialog when this Chromium flag is on. It must be
    // set before the first webview exists, so it goes here and not on a window.
    let args = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").unwrap_or_default();
    if !args.contains("--kiosk-printing") {
        let merged = format!("{args} --kiosk-printing");
        std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", merged.trim());
    }

    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let db = Db::open(&dir).map_err(|e| {
                eprintln!("Failed to initialize database: {e}");
                std::io::Error::other(e)
            })?;
            eprintln!("Database initialized at {}", dir.join("database.sqlite").display());
            app.manage(AppState { db });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_all_products,
            get_stock_history,
            get_sales_paginated,
            get_sales,
            add_product,
            create_sale,
            process_return,
            update_product,
            import_products,
            delete_product,
            delete_sale,
            check_connection,
            print_receipt,
            receipt_ready,
            save_config,
            open_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running the app");
}
