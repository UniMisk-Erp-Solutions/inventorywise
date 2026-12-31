import { FormEvent, useState } from "react";
import { useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { isQuantity, newOperationId } from "./shared";

/**
 * Check in without the form. Each press of + counts one more, and nothing is saved until "Add",
 * because a stock record cannot be deleted afterwards.
 */
export function QuickAdd({ item }: { item: InventoryItem }) {
  const [amount, setAmount] = useState<string | null>(null);
  const [operationId, setOperationId] = useState(newOperationId);
  const save = useInventoryWrite(`Stock added to ${item.name}`);
  const close = () => { setAmount(null); setOperationId(newOperationId()); };
  const more = () => setAmount((now) => (now === null ? "1" : String(Math.round(((Number(now) || 0) + 1) * 1000) / 1000)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (amount === null || !isQuantity(amount)) return;
    save.mutate(
      { path: "/movements", body: { movement_type: "STOCK_IN", item_id: item.id, quantity: Number(amount), operation_id: operationId } },
      { onSuccess: close },
    );
  };

  return (
    <form onSubmit={submit} className="flex items-center gap-1.5">
      {amount !== null && (
        <>
          <input style={{ width: 70 }} inputMode="decimal" aria-label={`How many ${item.name} to add`} value={amount}
            onChange={(e) => setAmount(e.target.value)} />
          <button type="submit" className="btn main" disabled={!isQuantity(amount) || save.isPending}>Add</button>
          <button type="button" className="btn" aria-label="Cancel adding" onClick={close}>✕</button>
        </>
      )}
      <button type="button" className="btn text-lg" aria-label={`Add one ${item.name}`} title="Add stock quickly" onClick={more}>+</button>
    </form>
  );
}
