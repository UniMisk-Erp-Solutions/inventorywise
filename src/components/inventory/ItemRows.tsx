import { useState } from "react";
import { Link } from "react-router-dom";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useInventoryAccess, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { ActionDialogs, ItemAction, useAllowedActions } from "./ActionCards";
import { ItemFormDialog } from "./ItemFormDialog";
import { QuickAdd } from "./QuickAdd";
import { Chip, Thumb } from "./design";
import { ConfirmDialog, outSummary, quantity } from "./shared";

/** One line per item: photo, name, stock, the two everyday buttons and the rest under More. */
export function ItemRows({ items, picked, onPick }: {
  items: InventoryItem[]; picked?: Set<string>; onPick?: (id: string, on: boolean) => void;
}) {
  const { can } = useInventoryAccess();
  const allowed = useAllowedActions();
  const [action, setAction] = useState<ItemAction | null>(null);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [archiving, setArchiving] = useState<InventoryItem | null>(null);
  const archive = useInventoryWrite("Item archived");
  const restore = useInventoryWrite("Item restored");

  return (
    <>
      {items.map((item) => {
        const active = item.status === "ACTIVE";
        return (
          <div key={item.id} className="row">
            {onPick && (
              <input type="checkbox" className="pick" aria-label={`Select ${item.name}`} checked={picked?.has(item.id) ?? false}
                onChange={(e) => onPick(item.id, e.target.checked)} />
            )}
            <Thumb item={item} />
            <div className="sgrow">
              <Link className="name" to={`/inventory/items/${item.id}`}>{item.name}</Link>
              {!!item.contents_count && <span className="muted"> ({item.contents_count} inside)</span>}
              {/* Tells apart items that share a name, such as adapters of different wattage. */}
              {item.description?.trim() && <span className="font-semibold"> · {item.description.trim().split(/\s*\n+\s*/).join(", ")}</span>}
              <div className="muted">{[item.barcode ?? "No barcode yet", item.category ?? "No category",
                // Something inside a box is wherever the box is, so only the box is named.
                item.parent_name ? `inside ${item.parent_name}` : item.storage_location ?? "No place"].join(" · ")}</div>
              {outSummary(item) && <div className="muted">{outSummary(item)}</div>}
            </div>
            <Chip item={item} />
            <div className="qty">{quantity(item.available_quantity, item.unit)}</div>
            {active && allowed.checkin && <QuickAdd item={item} />}
            {active && allowed.checkin && <button type="button" className="btn" onClick={() => setAction({ kind: "checkin", item })}>Check in</button>}
            {active && allowed.checkout && (
              <button type="button" className="btn" disabled={item.available_quantity <= 0} onClick={() => setAction({ kind: "checkout", item })}>Check out</button>
            )}
            {active && !allowed.checkout && allowed.request && <button type="button" className="btn" onClick={() => setAction({ kind: "request", item })}>Request</button>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="btn" aria-label={`Actions for ${item.name}`}>More ▾</button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {can("items.manage") && <DropdownMenuItem onClick={() => setEditing(item)}>Edit</DropdownMenuItem>}
                {can("items.manage") && (active
                  ? <DropdownMenuItem onClick={() => setArchiving(item)}>Archive</DropdownMenuItem>
                  : <DropdownMenuItem onClick={() => restore.mutate({ path: `/items/${item.id}/restore` })}>Restore</DropdownMenuItem>)}
                <DropdownMenuItem asChild><Link to={`/inventory/labels?item=${item.id}`}>Print label</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      })}
      <ActionDialogs action={action} onClose={() => setAction(null)} />
      {editing && <ItemFormDialog item={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!archiving} title={`Archive ${archiving?.name}?`} action="Yes, archive" pending={archive.isPending}
        description="It disappears from lists and can no longer be issued. Its history is kept and it can be restored."
        onCancel={() => setArchiving(null)}
        onConfirm={() => archiving && archive.mutate({ path: `/items/${archiving.id}/archive` }, { onSettled: () => setArchiving(null) })} />
    </>
  );
}
