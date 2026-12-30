import { useState } from "react";
import { toast } from "sonner";
import { Card, Empty } from "@/components/inventory/design";
import { MovementTable } from "@/components/inventory/MovementTable";
import { DataState, joined, movementTypeOptions, Pager, quantity } from "@/components/inventory/shared";
import { useAuth } from "@/contexts/AuthContext";
import { useInventoryAccess, useInventoryMovements, useLocationChanges } from "@/hooks/useInventory";
import { inventoryApi } from "@/lib/inventoryApi";

const REPORTS = [
  ["movements", "Movements (dates above)"], ["requests", "Requests (dates above)"],
  ["location-changes", "Location changes (dates above)"], ["stock", "Current stock"], ["low-stock", "Low and out of stock"],
];

export default function InventoryHistory() {
  const { currentOrg } = useAuth();
  const { can, isLoading } = useInventoryAccess();
  const [filters, setFilters] = useState({ movement_type: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  // "ISSUE:OFFICE" and "ISSUE:OUTSIDE" are one movement type with two uses.
  const [type, issueType] = filters.movement_type.split(":");
  const query = useInventoryMovements({ ...filters, movement_type: type, issue_type: issueType, page, page_size: 50 }, can("movements.view"));
  const set = (field: keyof typeof filters) => (value: string) => { setFilters((f) => ({ ...f, [field]: value })); setPage(1); };

  const places = useLocationChanges(can("movements.view")).data ?? [];

  const download = (report: string) =>
    inventoryApi.download(currentOrg!.id, report, { from: filters.from, to: filters.to })
      .catch((error: Error) => toast.error(error.message));

  return (
    <div>
      <h1>History and reports</h1>
      <p className="sub">Every stock change, in order. Nothing is deleted.</p>
      {!isLoading && !can("movements.view") ? (
        <p className="muted">Your role does not include the stock history.</p>
      ) : (
        <>
          <div className="filters">
            <select aria-label="Type" value={filters.movement_type} onChange={(e) => set("movement_type")(e.target.value)}>
              <option value="">All types</option>
              {movementTypeOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <input type="date" aria-label="From date" value={filters.from} onChange={(e) => set("from")(e.target.value)} />
            <input type="date" aria-label="To date" value={filters.to} onChange={(e) => set("to")(e.target.value)} />
          </div>
          {can("reports.view") && (
            <Card title="Download reports (CSV)">
              <div className="pad">
                <div className="btns" style={{ margin: 0 }}>
                  {REPORTS.map(([name, label]) => <button key={name} type="button" className="btn" onClick={() => download(name)}>{label}</button>)}
                </div>
              </div>
            </Card>
          )}
          <Card title="Stock movements">
            <DataState query={query} empty={!query.data?.rows.length} emptyMessage="No stock movements found.">
              <MovementTable rows={query.data?.rows ?? []} />
              <Pager page={page} pageSize={50} total={query.data?.total ?? 0} onPage={setPage} />
            </DataState>
          </Card>
          <Card title="Location changes">
            {places.length ? (
              <div className="scroll">
                <table>
                  <thead><tr>{["Date", "Item", "From", "To", "Quantity", "Responsible", "Changed by", "Reason"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>{places.map((c) => (
                    <tr key={c.id}>
                      <td>{c.change_date}</td><td>{c.item_name}</td><td>{c.from_location ?? "—"}</td><td>{c.to_location}</td><td>{quantity(c.quantity)}</td>
                      <td>{c.person_responsible}</td><td>{c.created_by_name ?? "—"}</td><td>{joined(c.reason, c.notes)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <Empty>Nothing has been moved yet.</Empty>}
          </Card>
        </>
      )}
    </div>
  );
}
