import { FormEvent, useState } from "react";
import { useInventoryAccess, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { ItemRows } from "./ItemRows";
import { Card, Empty } from "./design";
import { isQuantity } from "./shared";

const blank = { name: "", quantity: "1", unit: "piece" };

/** What is inside an item such as a box. Each entry is an item of its own, with its own stock. */
export function Contents({ box, contents }: { box: InventoryItem; contents: InventoryItem[] }) {
  const { can } = useInventoryAccess();
  const [form, setForm] = useState(blank);
  const save = useInventoryWrite(`Added to ${box.name}`);
  const adding = can("items.manage") && box.status === "ACTIVE";
  const ready = !!form.name.trim() && !!form.unit.trim() && (isQuantity(form.quantity) || Number(form.quantity || NaN) === 0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    save.mutate(
      { path: "/items", body: { name: form.name, unit: form.unit, opening_quantity: Number(form.quantity), parent_id: box.id } },
      // the unit is kept, for typing the next one
      { onSuccess: () => setForm({ ...blank, unit: form.unit }) },
    );
  };

  return (
    <Card title={`Inside ${box.name} (${contents.length})`}>
      {contents.length ? <ItemRows items={contents} /> : <Empty>Nothing has been added inside yet.</Empty>}
      {adding && (
        <form className="row" onSubmit={submit}>
          <div className="sgrow"><input aria-label="Name of the thing inside" placeholder="Name of the thing inside" value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <input style={{ width: 90 }} aria-label="How many" inputMode="decimal" value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          <input style={{ width: 110 }} aria-label="Unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          <button className="btn main" disabled={!ready || save.isPending}>Add inside</button>
        </form>
      )}
    </Card>
  );
}
