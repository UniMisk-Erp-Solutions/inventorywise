import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useInventoryAccess, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryRequest } from "@/lib/inventoryApi";
import { MovementDialog, StockAction } from "./MovementDialog";
import { DecisionDialog } from "./RequestDialogs";
import { ConfirmDialog, issueLabel, joined, quantity, RequestBadge } from "./shared";

export function RequestTable({ rows }: { rows: InventoryRequest[] }) {
  const { can, userId } = useInventoryAccess();
  const [deciding, setDeciding] = useState<InventoryRequest | null>(null);
  const [action, setAction] = useState<StockAction | null>(null);
  const [ending, setEnding] = useState<{ request: InventoryRequest; how: "cancel" | "close" } | null>(null);
  const end = useInventoryWrite("Request updated");

  const buttons = (r: InventoryRequest) => {
    const open = r.status === "APPROVED" || r.status === "PARTIALLY_ISSUED";
    const out = r.status === "PARTIALLY_ISSUED" || r.status === "ISSUED";
    const mayCancel = can("requests.approve") || (can("requests.create") && r.requested_by === userId);
    return (
      <div className="flex justify-end gap-2">
        {r.status === "PENDING" && can("requests.approve") && <Button size="sm" onClick={() => setDeciding(r)}>Review</Button>}
        {open && can("stock.issue") && <Button size="sm" onClick={() => setAction({ type: "ISSUE", request: r })}>Issue</Button>}
        {out && r.quantity_to_return > 0 && can("stock.return") &&
          <Button size="sm" variant="outline" onClick={() => setAction({ type: "RETURN", request: r })}>Return</Button>}
        {out && can("stock.issue") &&
          <Button size="sm" variant="ghost" onClick={() => setEnding({ request: r, how: "close" })}>Close</Button>}
        {(r.status === "PENDING" || r.status === "APPROVED") && mayCancel &&
          <Button size="sm" variant="ghost" onClick={() => setEnding({ request: r, how: "cancel" })}>Cancel</Button>}
      </div>
    );
  };

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead>Requested by</TableHead>
            <TableHead className="text-right">Requested</TableHead>
            <TableHead className="text-right">Approved</TableHead>
            <TableHead className="text-right">Issued / returned</TableHead>
            <TableHead>Needed by</TableHead>
            <TableHead>Status</TableHead>
            <TableHead><span className="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell><Link className="font-medium hover:underline" to={`/inventory/items/${r.item_id}`}>{r.item_name}</Link></TableCell>
              <TableCell>
                <p>{r.person_requesting}</p>
                <p className="text-xs text-muted-foreground">{joined(issueLabel(r.issue_type), r.project, r.department, r.location)}</p>
              </TableCell>
              <TableCell className="whitespace-nowrap text-right">{quantity(r.requested_quantity, r.unit)}</TableCell>
              <TableCell className="whitespace-nowrap text-right">{r.approved_quantity === null ? "—" : quantity(r.approved_quantity)}</TableCell>
              <TableCell className="whitespace-nowrap text-right">{quantity(r.issued_quantity)} / {quantity(r.returned_quantity)}
                {r.issued_by_name && <p className="text-xs text-muted-foreground">by {r.issued_by_name}</p>}
              </TableCell>
              <TableCell className="whitespace-nowrap">{r.required_date ?? "—"}</TableCell>
              <TableCell>
                {r.issue_type === "PERMANENT" ? <Badge variant="secondary">Given</Badge> : <RequestBadge status={r.status} />}
                {r.approval_notes && <p className="mt-1 text-xs text-muted-foreground">{r.approval_notes}</p>}
              </TableCell>
              <TableCell>{buttons(r)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {deciding && <DecisionDialog request={deciding} onClose={() => setDeciding(null)} />}
      {action && <MovementDialog action={action} onClose={() => setAction(null)} />}
      <ConfirmDialog open={!!ending} pending={end.isPending}
        title={ending?.how === "close" ? "Close this request?" : "Cancel this request?"}
        action={ending?.how === "close" ? "Yes, close" : "Yes, cancel request"}
        description={ending?.how === "close"
          ? "Nothing more can be issued or returned on it. Stock does not change."
          : "It can no longer be issued. Stock does not change."}
        onCancel={() => setEnding(null)}
        onConfirm={() => ending && end.mutate({ path: `/requests/${ending.request.id}/${ending.how}` }, { onSettled: () => setEnding(null) })} />
    </>
  );
}
