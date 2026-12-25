import { FormEvent, useEffect, useRef, useState } from "react";
import { AlertCircle, ScanBarcode } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader, Panel } from "@/components/inventory/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useScan } from "@/hooks/useBarcodeScanner";

/** Typing or pasting a barcode, and recent scans. The popup itself belongs to ScanProvider. */
function Scanner() {
  const { lookUp, barcode, isPending, error, reset, recent } = useScan();
  const input = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState("");

  useEffect(() => input.current?.focus(), []);
  // Keep a failed barcode, selected, so that it can be retried or scanned over.
  useEffect(() => {
    if (!error || !input.current) return;
    input.current.value = barcode;
    input.current.select();
  }, [error, barcode]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = input.current?.value.trim() ?? "";
    if (isPending) return;
    if (!/^[ -~]{1,100}$/.test(value)) {
      setInvalid(value ? "This barcode contains characters that are not allowed, or is too long." : "Scan or type a barcode first.");
      return;
    }
    setInvalid("");
    if (input.current) input.current.value = "";
    lookUp(value);
  };

  const clear = () => {
    reset();
    setInvalid("");
    if (input.current) input.current.value = "";
    input.current?.focus();
  };

  return (
    <>
      <form onSubmit={submit} className="rounded-xl border border-border bg-card p-6">
        <label htmlFor="barcode" className="flex items-center gap-2 text-lg font-semibold"><ScanBarcode className="h-5 w-5 text-primary" />Scan barcode</label>
        <p id="barcode-help" className="mb-4 text-sm text-muted-foreground">Scan on any page with the USB scanner. Here you can also type or paste a barcode and press Enter.</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input id="barcode" ref={input} data-scan-input aria-describedby="barcode-help" aria-invalid={!!invalid} readOnly={isPending}
            autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder="Barcode" className="h-12 flex-1 font-mono text-lg" />
          <Button type="submit" size="xl" disabled={isPending}>{isPending ? "Searching..." : "Search"}</Button>
          <Button type="button" size="xl" variant="outline" disabled={isPending} onClick={clear}>Clear</Button>
        </div>
        {invalid && <p role="alert" className="mt-3 text-sm text-destructive">{invalid}</p>}
      </form>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Could not look up {barcode}</AlertTitle>
          <AlertDescription>{error.message} Scan again or press Search to retry.</AlertDescription>
        </Alert>
      )}

      <Panel title="Recent scans">
        {recent.length === 0 ? (
          <p className="px-6 py-10 text-center text-muted-foreground">Nothing scanned yet. The latest scans appear here.</p>
        ) : (
          <ul className="divide-y divide-border">
            {recent.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-3">
                <span className="font-mono text-sm">{entry.barcode}</span>
                {entry.item && <Link className="font-medium hover:underline" to={`/inventory/items/${entry.item.id}`}>{entry.item.name}</Link>}
                <span className="ml-auto text-sm text-muted-foreground">{entry.outcome}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

export default function InventoryScan() {
  const { currentOrg } = useAuth();
  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader icon={ScanBarcode} title="Barcode scanner" description="Find, add, check in, check out or move stock" />
      {currentOrg ? <Scanner /> : <p className="text-muted-foreground">Select an organization to start scanning.</p>}
    </div>
  );
}
