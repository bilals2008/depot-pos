// Tauri IPC bridge: gives the React app the same `window.electron` API the
// Electron preload exposes. Loaded before the app; does nothing in Electron.

const core = typeof window !== 'undefined' ? window.__TAURI__?.core : undefined;

// Rust sends dates as `{ $date: "..." }` and `undefined` as `{ $undefined: true }`.
// Turn those back into the values the Electron build passes.
const revive = (value) => {
  if (Array.isArray(value)) return value.map(revive);
  if (value === null || typeof value !== 'object') return value;
  const keys = Object.keys(value);
  if (keys.length === 1) {
    if (keys[0] === '$date') return new Date(value.$date);
    if (keys[0] === '$undefined') return undefined;
  }
  return Object.fromEntries(keys.map((key) => [key, revive(value[key])]));
};

const iso = (value) => (value instanceof Date ? value.toISOString() : value);

const call = async (command, args) => revive(await core.invoke(command, args));

if (core && !window.electron) {
  window.electron = {
    getAllProducts: () => call('get_all_products'),
    getStockHistory: () => call('get_stock_history'),
    getSalesPaginated: (params) => call('get_sales_paginated', { params }),
    getSales: (startDate, endDate) =>
      call('get_sales', { startDate: iso(startDate), endDate: iso(endDate) }),
    addProduct: (product) => call('add_product', { product }),
    createSale: (sale) => call('create_sale', { sale }),
    processReturn: (data) => call('process_return', { data }),
    updateProduct: (product) => call('update_product', { product }),
    importProducts: (rows) => call('import_products', { rows }),
    deleteProduct: (id) => call('delete_product', { id }),
    deleteSale: (id) => call('delete_sale', { id }),
    checkConnection: () => call('check_connection'),
    printReceipt: (data) => call('print_receipt', { data }),
    saveConfig: () => call('save_config'),
    openUrl: (url) => call('open_url', { url }),
    onSyncLog: () => () => {},
  };
}
