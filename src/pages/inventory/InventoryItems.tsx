import { useEffect, useState } from "react";
import { Boxes, MoreHorizontal, Plus, Search } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ItemFormDialog } from "@/components/inventory/ItemFormDialog";
import { ItemImage } from "@/components/inventory/ItemImage";
import { OldProductsImport } from "@/components/inventory/OldProductsImport";
import { ConfirmDialog, DataState, FilterSelect, outSummary, PageHeader, Pager, quantity, StockBadge, stockStatusOptions } from "@/components/inventory/shared";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useInventoryAccess, useInventoryFilters, useInventoryItems, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";

const same = (values: string[] = []) => values.map((value) => ({ value, label: value }));

export default function InventoryItems() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({ search: params.get("search") ?? "", category: "", location: "", stock_status: params.get("stock") ?? "", status: "" });
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ item?: InventoryItem } | null>(null);
  const [archiving, setArchiving] = useState<InventoryItem | null>(null);
  // A search from the box at the top, while this page is already open.
  const asked = params.get("search");
  useEffect(() => { if (asked !== null) setFilters((f) => ({ ...f, search: asked })); }, [asked]);
  const { can } = useInventoryAccess();
  const { data: choices } = useInventoryFilters();
  // Wait for a pause, so that a scan passing through the box does not reload the list.
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (filters.search === search) return;
    const timer = setTimeout(() => { setSearch(filters.search); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [filters.search, search]);
  const query = useInventoryItems({ ...filters, search, page, page_size: 25 });
  const archive = useInventoryWrite("Item archived");
  const restore = useInventoryWrite("Item restored");

  const set = (field: keyof typeof filters) => (value: string) => {
    setFilters((f) => ({ ...f, [field]: value }));
    if (field !== "search") setPage(1);
  };
  const filtered = Object.values(filters).some(Boolean);
  const rows = query.data?.rows ?? [];

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader icon={Boxes} title="Inventory items" description="Everything in stock, and where it is kept">
        {can("items.manage") && <OldProductsImport />}
        {can("items.manage") && <Button className="gap-2" onClick={() => setForm({})}><Plus className="h-4 w-4" />Add item</Button>}
      </PageHeader>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search items" placeholder="Search name or barcode..." className="pl-9" value={filters.search} onChange={(e) => set("search")(e.target.value)} />
        </div>
        <FilterSelect label="Category" value={filters.category} onChange={set("category")} options={same(choices?.categories)} />
        <FilterSelect label="Location" value={filters.location} onChange={set("location")} options={same(choices?.locations)} />
        <FilterSelect label="Stock" value={filters.stock_status} onChange={set("stock_status")} options={stockStatusOptions} />
        <Button variant={filters.status ? "secondary" : "outline"} aria-pressed={!!filters.status} onClick={() => set("status")(filters.status ? "" : "ARCHIVED")}>Archived</Button>
      </div>

      <DataState query={query} empty={!rows.length}
        emptyMessage={filtered ? "No items match these filters." : can("items.manage") ? "No items yet. Add your first item to start." : "No items yet."}>
        <div className="rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Location</TableHead>
                <TableHead className="text-right">Available</TableHead>
                <TableHead>Status</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <ItemImage item={item} />
                      <div>
                        <Link className="font-medium hover:underline" to={`/inventory/items/${item.id}`}>{item.name}</Link>
                        {item.barcode && <p className="font-mono text-xs text-muted-foreground">{item.barcode}</p>}
                        {item.description && <p className="max-w-sm truncate text-xs text-muted-foreground">{item.description}</p>}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{item.category ?? "—"}</TableCell>
                  <TableCell>{item.storage_location ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium">{quantity(item.available_quantity, item.unit)}
                    {outSummary(item) && <p className="text-xs font-normal text-muted-foreground">{outSummary(item)}</p>}
                  </TableCell>
                  <TableCell><StockBadge status={item.stock_status} /></TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="iconSm" aria-label={`Actions for ${item.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => navigate(`/inventory/items/${item.id}`)}>View details</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => navigate(`/inventory/labels?item=${item.id}`)}>Print label</DropdownMenuItem>
                        {can("items.manage") && <DropdownMenuItem onClick={() => setForm({ item })}>Edit</DropdownMenuItem>}
                        {can("items.manage") && (item.status === "ACTIVE"
                          ? <DropdownMenuItem onClick={() => setArchiving(item)}>Archive</DropdownMenuItem>
                          : <DropdownMenuItem onClick={() => restore.mutate({ path: `/items/${item.id}/restore` })}>Restore</DropdownMenuItem>)}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager page={page} pageSize={25} total={query.data?.total ?? 0} onPage={setPage} />
        </div>
      </DataState>

      {form && <ItemFormDialog item={form.item} onClose={() => setForm(null)} />}
      <ConfirmDialog open={!!archiving} title={`Archive ${archiving?.name}?`} action="Yes, archive" pending={archive.isPending}
        description="It disappears from lists and can no longer be issued. Its history is kept and it can be restored."
        onCancel={() => setArchiving(null)}
        onConfirm={() => archiving && archive.mutate({ path: `/items/${archiving.id}/archive` }, { onSettled: () => setArchiving(null) })} />
    </div>
  );
}
