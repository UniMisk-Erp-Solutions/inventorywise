import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ItemFormDialog } from "@/components/inventory/ItemFormDialog";
import { ItemRows } from "@/components/inventory/ItemRows";
import { MoveManyDialog } from "@/components/inventory/MoveManyDialog";
import { ConfirmDialog, DataState, Pager, stockStatusOptions } from "@/components/inventory/shared";
import { useInventoryAccess, useInventoryFilters, useInventoryItems, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { ManyButtons } from "./InventoryOverview";

export default function InventoryItems() {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({ search: params.get("search") ?? "", category: params.get("category") ?? "", location: params.get("location") ?? "", stock_status: params.get("stock") ?? "", status: "" });
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ item?: InventoryItem } | null>(null);
  // A search from the box at the top, while this page is already open.
  const asked = params.get("search");
  useEffect(() => { if (asked !== null) setFilters((f) => ({ ...f, search: asked })); }, [asked]);
  const { can } = useInventoryAccess();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState<"archive" | "delete" | null>(null);
  const write = useInventoryWrite("Done");
  const [moving, setMoving] = useState(false);
  const pick = (id: string, on: boolean) => setPicked((now) => {
    const next = new Set(now);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const { data: choices } = useInventoryFilters();
  // Wait for a pause, so that a scan passing through the box does not reload the list.
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (filters.search === search) return;
    const timer = setTimeout(() => { setSearch(filters.search); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [filters.search, search]);
  // Searching or filtering looks inside boxes too.
  const top = search || filters.category || filters.location || filters.stock_status ? "" : "1";
  const query = useInventoryItems({ ...filters, search, top, page, page_size: 25 });
  // The count at the top includes what is inside boxes, though the list does not show those.
  const everything = useInventoryItems({ status: filters.status, page: 1, page_size: 1 }, !!top);

  const set = (field: keyof typeof filters) => (value: string) => {
    setFilters((f) => ({ ...f, [field]: value }));
    if (field !== "search") setPage(1);
  };
  const filtered = Object.values(filters).some(Boolean);
  const rows = query.data?.rows ?? [];

  /** One at a time, so that one refusal does not stop the rest. */
  const forPicked = async (what: "archive" | "delete") => {
    const action = what === "archive" && filters.status ? "restore" : what;
    const [first, ...rest] = [...picked];
    if (!first) return;
    write.mutate({ path: `/items/${first}/${action}` }, {
      onSettled: () => { setPicked(new Set(rest)); if (!rest.length) setAsking(null); },
    });
  };

  return (
    <div>
      <h1>Items</h1>
      <p className="sub">Everything in stock, and where it is kept.</p>
      <div className="filters">
        <input type="search" aria-label="Search items" placeholder="Search name or barcode" value={filters.search} onChange={(e) => set("search")(e.target.value)} />
        <select aria-label="Category" value={filters.category} onChange={(e) => set("category")(e.target.value)}>
          <option value="">All categories</option>
          {choices?.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="Location" value={filters.location} onChange={(e) => set("location")(e.target.value)}>
          <option value="">All places</option>
          {choices?.locations.map((l) => <option key={l}>{l}</option>)}
        </select>
        <select aria-label="Stock" value={filters.stock_status} onChange={(e) => set("stock_status")(e.target.value)}>
          <option value="">Any stock</option>
          {stockStatusOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button type="button" className={`btn ${filters.status ? "main" : ""}`} aria-pressed={!!filters.status}
          onClick={() => { setPicked(new Set()); set("status")(filters.status ? "" : "ARCHIVED"); }}>
          {filters.status ? "Showing archived" : "Show archived"}
        </button>
      </div>
      <ManyButtons />
      {can("items.manage") && rows.length > 0 && (
        <div className="btns">
          <button type="button" className="btn" onClick={() => setPicked(new Set(rows.map((r) => r.id)))}>Select all shown</button>
          {picked.size > 0 && (
            <>
              <button type="button" className="btn" onClick={() => setPicked(new Set())}>Clear</button>
              {can("stock.move") && !filters.status && (
                <button type="button" className="btn main" onClick={() => setMoving(true)}>Set location {picked.size}</button>
              )}
              <button type="button" className="btn" onClick={() => setAsking("archive")}>{filters.status ? "Restore" : "Archive"} {picked.size}</button>
              <button type="button" className="btn danger" onClick={() => setAsking("delete")}>Delete {picked.size}</button>
              <Link className="btn" to={`/inventory/labels?item=${[...picked][0]}`}>Print label</Link>
            </>
          )}
        </div>
      )}

      <section className="card">
        <div className="head">
          <h2>{(top ? everything.data?.total : undefined) ?? query.data?.total ?? 0} items</h2>
          {can("items.manage") && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn main" onClick={() => setForm({})}>Add item</button>
            </div>
          )}
        </div>
        <DataState query={query} empty={!rows.length}
          emptyMessage={filtered ? "No items match these filters." : can("items.manage") ? "No items yet. Add your first item to start." : "No items yet."}>
          <ItemRows items={rows} picked={picked} onPick={can("items.manage") ? pick : undefined} />
          <Pager page={page} pageSize={25} total={query.data?.total ?? 0} onPage={setPage} totalLabel={top ? "in this list" : undefined} />
        </DataState>
      </section>

      {moving && <MoveManyDialog ids={[...picked]} onClose={() => setMoving(false)} onSaved={() => setPicked(new Set())} />}
      {form && <ItemFormDialog item={form.item} onClose={() => setForm(null)} />}
      <ConfirmDialog open={!!asking} pending={write.isPending}
        title={asking === "delete" ? `Delete ${picked.size} selected?` : `${filters.status ? "Restore" : "Archive"} ${picked.size} selected?`}
        action={asking === "delete" ? "Yes, delete the next one" : "Yes, do the next one"}
        description={asking === "delete"
          ? "Each item, its photo, its whole history and any record of who has it are removed for good. This cannot be undone. Press once for each item."
          : "Their history is kept. Press once for each item."}
        onCancel={() => setAsking(null)} onConfirm={() => asking && forPicked(asking)} />
    </div>
  );
}
