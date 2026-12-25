import { useState } from "react";
import { Download, History } from "lucide-react";
import { toast } from "sonner";
import { MovementTable } from "@/components/inventory/MovementTable";
import { DataState, Field, FilterSelect, movementTypeOptions, PageHeader, Pager } from "@/components/inventory/shared";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useInventoryAccess, useInventoryMovements } from "@/hooks/useInventory";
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

  const download = (report: string) =>
    inventoryApi.download(currentOrg!.id, report, { from: filters.from, to: filters.to })
      .catch((error: Error) => toast.error(error.message));

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader icon={History} title="History and reports" description="Every stock change, in order">
        {can("reports.view") && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" className="gap-2"><Download className="h-4 w-4" />Export CSV</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {REPORTS.map(([name, label]) => <DropdownMenuItem key={name} onClick={() => download(name)}>{label}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </PageHeader>
      {!isLoading && !can("movements.view") ? (
        <p className="text-muted-foreground">Your role does not include the stock history.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <FilterSelect label="Type" value={filters.movement_type} onChange={set("movement_type")} options={movementTypeOptions} />
            <Field label="From" type="date" value={filters.from} onChange={set("from")} />
            <Field label="To" type="date" value={filters.to} onChange={set("to")} />
          </div>
          <DataState query={query} empty={!query.data?.rows.length} emptyMessage="No stock movements found.">
            <div className="rounded-xl border border-border bg-card">
              <MovementTable rows={query.data?.rows ?? []} />
              <Pager page={page} pageSize={50} total={query.data?.total ?? 0} onPage={setPage} />
            </div>
          </DataState>
        </>
      )}
    </div>
  );
}
