// File: depot-pos/src/components/inventory/ImportProductsDialog.jsx
import { useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { downloadImportTemplate, readProductsFromFile } from "@/lib/product-import";

/**
 * Excel import for the Inventory page. Rows with a barcode that already exists
 * update that product; new barcodes become new products.
 */
const ImportProductsDialog = ({ open, onOpenChange, onImport }) => {
  const inputRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setFileName("");
    setParsed(null);
    setError("");
    setBusy(false);
  };

  const close = (next) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const result = await readProductsFromFile(file);
      setFileName(file.name);
      setParsed(result);
    } catch (err) {
      setParsed(null);
      setFileName(file.name);
      setError("Could not read the file. Use .xlsx, .xls or .csv.");
      console.error("Import read failed:", err);
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!parsed || parsed.valid.length === 0) return;
    setBusy(true);
    try {
      const result = await onImport(parsed.valid);
      if (result.ok) close(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle>Import Products from Excel</DialogTitle>
          <DialogDescription>
            The file needs a header row. Use the columns Name, Barcode, Price and Stock.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFile}
            className="hidden"
          />

          <div className="rounded-lg border border-dashed border-border p-4 space-y-3">
            <Button
              variant="outline"
              className="w-full gap-2 h-10"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
            >
              {busy && !parsed ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-4 w-4" />
              )}
              {fileName || "Choose Excel file"}
            </Button>
            <button
              type="button"
              onClick={downloadImportTemplate}
              className="flex w-full items-center justify-center gap-2 text-xs text-muted-foreground hover:text-primary transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Download the sample file
            </button>
          </div>

          {error && (
            <p className="text-sm text-red-500">{error}</p>
          )}

          {parsed && !error && (
            <div className="rounded-lg bg-muted/60 p-3 text-sm space-y-1">
              <p className="font-semibold text-foreground">
                {parsed.valid.length} ready to import
              </p>
              <p className="text-muted-foreground">
                Known barcodes update that product. New barcodes add a new product.
              </p>
              {parsed.invalid.length > 0 && (
                <div className="text-amber-600 dark:text-amber-500 text-xs space-y-0.5 pt-1">
                  <p className="font-semibold">{parsed.invalid.length} rows will be skipped:</p>
                  {parsed.invalid.slice(0, 4).map((row) => (
                    <p key={`${row.line}-${row.reason}`}>
                      Line {row.line}: {row.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => close(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={handleImport}
            disabled={busy || !parsed || parsed.valid.length === 0}
            className="gap-2"
          >
            {busy && parsed ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Import {parsed ? parsed.valid.length : 0}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ImportProductsDialog;
