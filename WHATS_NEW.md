# What's new

<!--
  Plain-language notes for each version of Orion Orbit, newest first.
  Before tagging a release, add a new `## x.y.z - date` section above the
  previous one. Write for someone who never reads a changelog: short
  sentences, no developer words, no commit subjects. The app reads the
  section for its own version and shows it once after an update.
-->

## 1.1.0 - 13 December 2026

### The app keeps itself up to date

- Orion Orbit now checks for a newer version by itself. If one is ready, a small message says so when you open the app. It stays quiet when you are offline.
- Settings has a new Updates page. It shows the version you have, when the app last checked, and a Check now button.
- When a newer version is ready, one button opens its download page in your browser. Nothing installs by itself.

### Bring your products in from Excel

- Inventory has an Import Excel button. Pick a file with name, barcode, price and stock, and the app shows what it will do before you confirm.
- One bad row cancels the whole import, so your list never ends up half saved.
- A barcode you already have updates that product. A barcode you deleted before comes back with the new stock.
- Every stock change from a file is named "Excel import" in stock history, so you can see where the number came from.

## 1.0.0 - 12 December 2026

### Welcome to Orion Orbit 1.0

- This is the first full release of the new desktop app.
- The app is smaller and starts faster, because the window and the database now run on Rust instead of Electron.
- Your shop data stays on your computer in one database file, and it keeps working without the internet.

### At the counter

- Press F1 for sales, F2 for inventory and F3 for reports.
- Scan a barcode or type a name to add a product, then change the quantity in the cart.
- Take cash, card or mobile wallet, and the change due is worked out for you.
- Receipts print by themselves on your default printer. No print window opens, and nothing has to be clicked.

### Stock and money

- Add products with a name, barcode, price, stock and category, or bring a whole list in from an Excel file.
- Returns are recorded against the sale they came from, with a reason.
- Reports show your revenue, how many sales you made and the average sale, as numbers and as charts.
- Sales history and stock history keep every movement, and both can be exported to Excel.

### Your language and your look

- The app reads in English or Urdu, and Urdu runs right to left.
- Pick one of eight light and dark appearances, so the screen suits your shop.
- Prices keep up to two decimals, so 55.5 shows as Rs 55.5 and 50 shows as Rs 50.

### Backups

- Turn on Cloud Sync in Settings to keep a copy of products, sales and stock in the cloud.
- Without it, the app is fully offline. Nothing leaves your computer.
