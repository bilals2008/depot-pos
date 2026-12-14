import {
  IconBarcode,
  IconChartBar,
  IconLanguage,
  IconPackage,
  IconPrinter,
  IconReceiptRefund,
} from "@tabler/icons-react";

export const features = [
  {
    icon: IconBarcode,
    eyebrow: "Checkout",
    title: "Scan it, bag it, take payment.",
    body: "Scan or search, set the quantity, take cash, card or wallet. Change is worked out as you type.",
    bullets: ["Barcode scan or search", "Cash, card and wallet", "Change as you type"],
  },
  {
    icon: IconPackage,
    eyebrow: "Inventory",
    title: "Stock that stays honest.",
    body: "Every sale and return moves stock at once, with low-stock flags before it runs out.",
    bullets: ["Stock moves on every sale", "Low-stock flags", "Excel import"],
  },
  {
    icon: IconPrinter,
    eyebrow: "Receipts",
    title: "Receipts that print themselves.",
    body: "58 mm slips go straight to the till printer. No print window, no extra click.",
    bullets: ["58 mm ESC/POS slips", "Prints on the default printer", "No print dialog"],
  },
  {
    icon: IconReceiptRefund,
    eyebrow: "Returns",
    title: "Returns, tied back to the sale.",
    body: "Full or partial returns are recorded against the sale they came from.",
    bullets: ["Full or partial", "Against the original sale", "Reason kept"],
  },
  {
    icon: IconChartBar,
    eyebrow: "Reports",
    title: "The day, in three numbers.",
    body: "Revenue, orders and average sale, with history you can filter and export.",
    bullets: ["Revenue, orders, average", "Sales and stock history", "Excel export"],
  },
  {
    icon: IconLanguage,
    eyebrow: "Language",
    title: "English or Urdu, all the way through.",
    body: "The whole interface turns right to left in Urdu, receipts included.",
    bullets: ["Right-to-left layout", "Nastaleeq type", "Switched in Settings"],
  },
];

export const requirements = [
  ["System", "Windows 10/11 · macOS · Linux"],
  ["Disk", "About 10 MB installer"],
  ["Internet", "Not required"],
  ["Printer", "58 mm ESC/POS, optional"],
  ["Language", "English · Urdu"],
  ["Account", "None"],
];
