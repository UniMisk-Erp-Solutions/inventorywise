import { useState } from "react";
import { useInventoryAccess } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { ItemFormDialog } from "./ItemFormDialog";
import { ItemRows } from "./ItemRows";
import { Card, Empty } from "./design";

/** What is inside an item such as a box. Each entry is an item of its own, with its own stock. */
export function Contents({ box, contents }: { box: InventoryItem; contents: InventoryItem[] }) {
  const { can } = useInventoryAccess();
  const [adding, setAdding] = useState(false);

  return (
    <Card title={`Inside ${box.name} (${contents.length})`} extra={can("items.manage") && box.status === "ACTIVE" && (
      <button type="button" className="btn main" onClick={() => setAdding(true)}>Add inside</button>
    )}>
      {contents.length ? <ItemRows items={contents} /> : <Empty>Nothing has been added inside yet.</Empty>}
      {adding && <ItemFormDialog box={box} onClose={() => setAdding(false)} />}
    </Card>
  );
}
