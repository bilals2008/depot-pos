# Changelog

All notable changes to Orion Orbit will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Sections are generated from the conventional commits each release carries;
edit one before its release ships if a bullet needs better words.

---

## [1.1.0] - 13 December 2026

### Added

- **updates:** Check GitHub for a newer release on launch and from a new Settings page, with the last check time and a download link
- **updates:** Open the download page in the system browser through a new `open_url` Tauri command
- **inventory:** Import products from an Excel or CSV file in one transaction; a known barcode updates that product, even one deleted earlier
- **history:** Show the reason for each stock change, and name the reason for an import "Excel import"

### Removed

- Unused mock data files and the Supabase trigger script left over from the Electron build

## [1.0.0] - 12 December 2026

### Added

- **app:** Move the desktop shell from Electron to Tauri 2 with a Rust main process
- **pos:** Keyboard-first checkout with F1 to F3 shortcuts, barcode lookup and rapid cart entry
- **pos:** Cash, card and mobile wallet payments, with discounts and change due
- **receipts:** Silent printing to the default printer; the receipt window closes by itself after the job
- **inventory:** Products with name, barcode, price, stock and category, plus bulk Excel import and export
- **returns:** Full and partial returns with a reason kept against the original sale
- **reports:** Revenue, transaction count and average order value, drawn as area, bar and pie charts
- **history:** Paginated sales history and a full stock movement trail, both filterable and exportable
- **settings:** Shop profile, appearance, language, printer and cloud sync pages
- **themes:** Eight light and dark appearances, each with its own accent
- **language:** English and Urdu, with right-to-left layout for Urdu
- **sync:** Optional Supabase cloud backup of products, sales and stock
- **release:** One version in five files, a changelog built from commits, friendly release notes, and a check that all of them agree

### Changed

- The database layer lives in Rust and speaks to the React app over Tauri commands
- README and AGENTS.md describe the Tauri build instead of Electron
- The number format keeps up to two decimals, so a price like 55.5 reads as `Rs 55.5`

### Removed

- The Electron main process, its preload bridge and its build scripts
