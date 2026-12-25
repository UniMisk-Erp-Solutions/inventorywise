import { Link } from "react-router-dom";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { InventoryMovement } from "@/lib/inventoryApi";
import { joined, MovementBadge, quantity } from "./shared";

export function MovementTable({ rows, showItem = true }: { rows: InventoryMovement[]; showItem?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          {showItem && <TableHead>Item</TableHead>}
          <TableHead>Type</TableHead>
          <TableHead className="text-right">Change</TableHead>
          <TableHead className="text-right">Balance</TableHead>
          <TableHead>Person / project</TableHead>
          <TableHead>Location</TableHead>
          <TableHead>Issued / handled by</TableHead>
          <TableHead>Details</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((m) => (
          <TableRow key={m.id}>
            <TableCell className="whitespace-nowrap">{m.movement_date}</TableCell>
            {showItem && <TableCell><Link className="font-medium hover:underline" to={`/inventory/items/${m.item_id}`}>{m.item_name}</Link></TableCell>}
            <TableCell><MovementBadge movement={m} /></TableCell>
            <TableCell className={`whitespace-nowrap text-right font-medium ${m.quantity_change < 0 ? "text-destructive" : "text-success"}`}>
              {m.quantity_change > 0 ? "+" : "−"}{quantity(Math.abs(m.quantity_change), m.unit)}
            </TableCell>
            <TableCell className="whitespace-nowrap text-right">{quantity(m.balance_after)}</TableCell>
            <TableCell>{joined(m.person_requesting, m.project, m.department)}</TableCell>
            <TableCell>{m.location ?? "—"}</TableCell>
            <TableCell>{m.handled_by ?? m.created_by_name ?? "—"}</TableCell>
            <TableCell className="max-w-xs text-muted-foreground">{joined(m.reference, m.reason, m.notes)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
