import { useState } from "react";
import { ClipboardList, Plus } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { NewRequestDialog } from "@/components/inventory/RequestDialogs";
import { RequestTable } from "@/components/inventory/RequestTable";
import { DataState, FilterSelect, PageHeader, Pager, requestStatusOptions } from "@/components/inventory/shared";
import { Button } from "@/components/ui/button";
import { useInventoryAccess, useInventoryRequests } from "@/hooks/useInventory";

export default function InventoryRequests() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { can } = useInventoryAccess();
  const query = useInventoryRequests({ status, page, page_size: 25 });

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader icon={ClipboardList} title="Requests"
        description={can("requests.approve") ? "Approve, issue and take back stock" : "Requests for items from stock"}>
        <FilterSelect label="Status" value={status} onChange={(value) => { setStatus(value); setPage(1); }} options={requestStatusOptions} />
        {can("requests.create") && <Button className="gap-2" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />New request</Button>}
      </PageHeader>
      <DataState query={query} empty={!query.data?.rows.length} emptyMessage={status ? "No requests with this status." : "No requests yet."}>
        <div className="rounded-xl border border-border bg-card">
          <RequestTable rows={query.data?.rows ?? []} />
          <Pager page={page} pageSize={25} total={query.data?.total ?? 0} onPage={setPage} />
        </div>
      </DataState>
      {creating && <NewRequestDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
