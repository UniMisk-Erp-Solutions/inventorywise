import { useState } from "react";
import { Link } from "react-router-dom";
import { useInventoryAccess } from "@/hooks/useInventory";
import type { InventoryRequest } from "@/lib/inventoryApi";
import { MovementDialog } from "./MovementDialog";
import { joined, quantity } from "./shared";

/** Who has what, with the button that takes it back. */
export function LoanRows({ rows }: { rows: InventoryRequest[] }) {
  const { can } = useInventoryAccess();
  const [loan, setLoan] = useState<InventoryRequest | null>(null);
  return (
    <>
      {rows.map((r) => (
        <div key={r.id} className="row loan">
          <div className="sgrow">
            <b>{r.person_requesting}</b> has {quantity(r.quantity_to_return, r.unit)} of{" "}
            <Link className="name" to={`/inventory/items/${r.item_id}`}>{r.item_name}</Link>
            <div className="muted">
              {r.issue_type === "OFFICE" ? "In office" : "Outside office"}: {joined(r.location)} · given by {joined(r.issued_by_name)}
            </div>
          </div>
          {can("stock.return") && <button type="button" className="btn" onClick={() => setLoan(r)}>Return</button>}
        </div>
      ))}
      {loan && <MovementDialog action={{ type: "RETURN", request: loan }} onClose={() => setLoan(null)} />}
    </>
  );
}
