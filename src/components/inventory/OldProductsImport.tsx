import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { inventoryApi } from "@/lib/inventoryApi";
import { OldProduct, readOldProducts } from "@/lib/oldProducts";
import { ConfirmDialog } from "./shared";

interface Report { imported: number; skipped: number; rejected: string[]; without_barcode: string[] }

/** Copies the products of the old pages into the register, after showing how many there are. */
export function OldProductsImport() {
  const { currentOrg } = useAuth();
  const queryClient = useQueryClient();
  const [found, setFound] = useState<OldProduct[] | null>(null);
  const [busy, setBusy] = useState(false);

  const look = async () => {
    if (!currentOrg) return;
    setBusy(true);
    try {
      const products = await readOldProducts(currentOrg.id);
      if (products.length) setFound(products);
      else toast.info("There are no old products to copy.");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!currentOrg || !found || busy) return;
    setBusy(true);
    const total: Report = { imported: 0, skipped: 0, rejected: [], without_barcode: [] };
    try {
      for (let from = 0; from < found.length; from += 200) {
        const report = await inventoryApi.write<Report>(currentOrg.id, "POST", "/items/import",
          { products: found.slice(from, from + 200) });
        total.imported += report.imported;
        total.skipped += report.skipped;
        total.rejected.push(...report.rejected);
        total.without_barcode.push(...report.without_barcode);
      }
      toast.success(`${total.imported} copied, ${total.skipped} were already here.`);
      if (total.rejected.length) toast.error(`Not copied: ${total.rejected.join("; ")}`, { duration: Infinity, closeButton: true });
      if (total.without_barcode.length) {
        toast.warning(`Copied without barcode (already used or not readable): ${total.without_barcode.join("; ")}`, { duration: Infinity, closeButton: true });
      }
    } catch (error) {
      toast.error(`${(error as Error).message} ${total.imported} were copied. You can press the button again.`);
    } finally {
      setBusy(false);
      setFound(null);
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
    }
  };

  return (
    <>
      <Button variant="outline" disabled={busy} onClick={look}>{busy ? "Please wait..." : "Bring in old products"}</Button>
      <ConfirmDialog open={!!found} title={`Copy ${found?.length} old products?`} action="Yes, copy" pending={busy}
        description="They are added to Items with their current quantity. Your old data is not changed, and products already copied are skipped. Old history stays on the old pages."
        onCancel={() => setFound(null)} onConfirm={copy} />
    </>
  );
}
