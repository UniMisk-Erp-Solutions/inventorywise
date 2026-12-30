import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { NewRequestDialog } from "@/components/inventory/RequestDialogs";
import { Card } from "@/components/inventory/design";
import { RequestTable } from "@/components/inventory/RequestTable";
import { DataState, Pager, requestStatusOptions } from "@/components/inventory/shared";
import { useInventoryAccess, useInventoryRequests } from "@/hooks/useInventory";

export default function InventoryRequests() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { can } = useInventoryAccess();
  const query = useInventoryRequests({ status, page, page_size: 25 });

  return (
    <div>
      <h1>Requests</h1>
      <p className="sub">{can("requests.approve") ? "Approve, give and take back stock." : "Requests for items from stock."}</p>
      <div className="filters">
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {requestStatusOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <Card title="Requests" extra={can("requests.create") && <button type="button" className="btn main" onClick={() => setCreating(true)}>New request</button>}>
        <DataState query={query} empty={!query.data?.rows.length} emptyMessage={status ? "No requests with this status." : "No requests yet."}>
          <RequestTable rows={query.data?.rows ?? []} />
          <Pager page={page} pageSize={25} total={query.data?.total ?? 0} onPage={setPage} />
        </DataState>
      </Card>
      {creating && <NewRequestDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
