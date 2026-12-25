import { FormEvent, useState } from "react";
import { PackagePlus } from "lucide-react";
import { ItemPicker } from "@/components/inventory/ItemPicker";
import { Field, isQuantity, PageHeader, StockSummary, today } from "@/components/inventory/shared";
import { Button } from "@/components/ui/button";
import { useInventoryAccess, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";

const blank = () => ({ quantity: "", reference: "", movement_date: today(), location: "", notes: "" });

export default function InventoryStockIn() {
  const { can, isLoading } = useInventoryAccess();
  const [item, setItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState(blank);
  const save = useInventoryWrite("Stock received");
  const set = (field: keyof ReturnType<typeof blank>) => (value: string) => setForm((f) => ({ ...f, [field]: value }));
  const valid = item && isQuantity(form.quantity) && form.movement_date;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    save.mutate(
      { path: "/movements", body: { ...form, item_id: item.id, movement_type: "STOCK_IN", quantity: Number(form.quantity) } },
      { onSuccess: () => { setItem(null); setForm(blank()); } },
    );
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader icon={PackagePlus} title="Stock in" description="Record stock that has arrived" />
      {!isLoading && !can("stock.receive") ? (
        <p className="text-muted-foreground">Only an organisation admin can record stock in.</p>
      ) : (
        <form onSubmit={submit} className="max-w-2xl space-y-4 rounded-xl border border-border bg-card p-6">
          <ItemPicker value={item} onChange={(next) => { setItem(next); set("location")(next.storage_location ?? ""); }} />
          {item && <StockSummary available={item.available_quantity} unit={item.unit} change={isQuantity(form.quantity) ? Number(form.quantity) : undefined} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={item ? `Quantity (${item.unit})` : "Quantity"} required inputMode="decimal" value={form.quantity} onChange={set("quantity")} />
            <Field label="Date" required type="date" value={form.movement_date} onChange={set("movement_date")} />
            <Field label="Supplier / reference" value={form.reference} onChange={set("reference")} />
            <Field label="Storage location" value={form.location} onChange={set("location")} />
          </div>
          <Field label="Notes" multiline value={form.notes} onChange={set("notes")} />
          <Button type="submit" disabled={!valid || save.isPending}>{save.isPending ? "Saving..." : "Record stock in"}</Button>
        </form>
      )}
    </div>
  );
}
