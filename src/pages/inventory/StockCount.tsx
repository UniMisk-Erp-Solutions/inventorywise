import { useState } from "react";
import { Card, Empty } from "@/components/inventory/design";
import { ConfirmDialog, DataState, quantity } from "@/components/inventory/shared";
import { useAuth } from "@/contexts/AuthContext";
import { useInventoryAccess, useInventoryFilters, useInventoryItems, useInventoryWrite, useStockCounts } from "@/hooks/useInventory";

const valid = (text: string) => /^\d+(\.\d{1,3})?$/.test(text.trim());

export default function StockCount() {
  const { currentOrg } = useAuth();
  const { can, isLoading } = useInventoryAccess();
  const allowed = can("stock.adjust");
  // A half-done count stays in this browser until it is saved or discarded.
  const key = `stock-count:${currentOrg?.id}`;
  const [draft, setDraft] = useState<Record<string, string>>(() => JSON.parse(localStorage.getItem(key) ?? "{}"));
  const [place, setPlace] = useState("");
  const [find, setFind] = useState("");
  const [page, setPage] = useState(1);
  const [asking, setAsking] = useState(false);
  const places = useInventoryFilters().data?.locations ?? [];
  const query = useInventoryItems({ location: place, search: find, page, page_size: 100 }, allowed);
  const past = useStockCounts(allowed);
  const save = useInventoryWrite("Count saved");

  if (isLoading) return null;
  if (!allowed) return <div><h1>Stock count</h1><p className="muted">Your role does not include this screen.</p></div>;

  const rows = query.data?.rows ?? [];
  const keep = (next: Record<string, string>) => { setDraft(next); localStorage.setItem(key, JSON.stringify(next)); };
  const entered = Object.entries(draft).filter(([, v]) => v.trim() !== "");
  const bad = entered.some(([, v]) => !valid(v));

  return (
    <div>
      <h1>Stock count</h1>
      <p className="sub">Count what is on the shelf. The app shows the differences before fixing them.</p>
      <div className="filters">
        <select aria-label="Location" value={place} onChange={(e) => { setPlace(e.target.value); setPage(1); }}>
          <option value="">All places</option>
          {places.map((p) => <option key={p}>{p}</option>)}
        </select>
        <input type="search" aria-label="Search the count" placeholder="Search the count" value={find} onChange={(e) => { setFind(e.target.value); setPage(1); }} />
      </div>
      <Card title={entered.length ? `Count in progress: ${entered.length} counted` : "Count"} extra={
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" disabled={!entered.length} onClick={() => keep({})}>Discard</button>
          <button type="button" className="btn main" disabled={!entered.length || bad} onClick={() => setAsking(true)}>Check differences</button>
        </div>
      }>
        {bad && <Empty>Counted numbers must be 0 or more.</Empty>}
        <DataState query={query} empty={!rows.length} emptyMessage="No items here.">
          {rows.map((i) => (
            <div key={i.id} className="row">
              <div className="sgrow"><b>{i.name}</b><div className="muted">{i.storage_location ?? "No place"} · app says {quantity(i.available_quantity, i.unit)}</div></div>
              <input style={{ width: 130 }} inputMode="decimal" aria-label={`Counted ${i.name}`} placeholder="Counted" value={draft[i.id] ?? ""}
                onChange={(e) => keep({ ...draft, [i.id]: e.target.value })} />
            </div>
          ))}
        </DataState>
        {(query.data?.total ?? 0) > page * 100 && <div className="row"><button type="button" className="btn" onClick={() => setPage(page + 1)}>Next 100</button></div>}
        {page > 1 && <div className="row"><button type="button" className="btn" onClick={() => setPage(page - 1)}>Previous 100</button></div>}
      </Card>
      <Card title="Past counts">
        {past.data?.length ? (
          <div className="scroll">
            <table>
              <thead><tr>{["Date", "Items checked", "Differences", "By"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{past.data.map((c) => (
                <tr key={c.id}><td>{new Date(c.created_at).toLocaleDateString()}</td><td>{c.checked}</td><td>{c.differences}</td><td>{c.counted_by ?? "—"}</td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty>No counts yet.</Empty>}
      </Card>
      <ConfirmDialog open={asking} title="Please check" action="Yes, save the count" pending={save.isPending}
        description={`Stock is changed to the numbers you typed for ${entered.length} items.`}
        onCancel={() => setAsking(false)}
        onConfirm={() => save.mutate(
          { path: "/counts", body: { lines: entered.map(([item_id, v]) => ({ item_id, counted: Number(v) })) } },
          { onSuccess: () => keep({}), onSettled: () => setAsking(false) })} />
    </div>
  );
}
