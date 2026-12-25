import { AlertTriangle, Boxes, ClipboardList, PackageX, Warehouse } from "lucide-react";
import { Link } from "react-router-dom";
import { StatCard } from "@/components/dashboard/StatCard";
import { MovementTable } from "@/components/inventory/MovementTable";
import { DataState, PageHeader, Panel, quantity } from "@/components/inventory/shared";
import { useInventoryAccess, useInventoryDashboard } from "@/hooks/useInventory";

const card = "rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function InventoryOverview() {
  const query = useInventoryDashboard();
  const { can } = useInventoryAccess();
  const data = query.data;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader icon={Warehouse} title="Inventory" description="Stock, requests and recent activity" />
      <DataState query={query}>
        {data && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Link className={card} to="/inventory/items"><StatCard title="Total items" value={data.total_items} icon={Boxes} /></Link>
              <Link className={card} to="/inventory/items?stock=LOW_STOCK"><StatCard title="Low stock" value={data.low_stock} icon={AlertTriangle} iconColor="warning" /></Link>
              <Link className={card} to="/inventory/items?stock=OUT_OF_STOCK"><StatCard title="Out of stock" value={data.out_of_stock} icon={PackageX} iconColor="destructive" /></Link>
              <Link className={card} to="/inventory/requests?status=PENDING"><StatCard title="Pending requests" value={data.pending_requests} icon={ClipboardList} iconColor="info" /></Link>
            </div>
            <Panel title="Total available quantity">
              <DataState query={query} empty={!data.available_by_unit.length} emptyMessage="No items yet.">
                <dl className="flex flex-wrap gap-x-10 gap-y-4 px-6 py-4">
                  {data.available_by_unit.map(({ unit, quantity: total }) => (
                    <div key={unit}><dt className="text-sm text-muted-foreground">{unit}</dt><dd className="text-xl font-semibold">{quantity(total)}</dd></div>
                  ))}
                </dl>
              </DataState>
            </Panel>
            {can("movements.view") && (
              <>
                <Panel title="Recently issued">
                  <DataState query={query} empty={!data.recent_issues.length} emptyMessage="Nothing has been issued yet."><MovementTable rows={data.recent_issues} /></DataState>
                </Panel>
                <Panel title="Recent movements">
                  <DataState query={query} empty={!data.recent_movements.length} emptyMessage="No stock movements yet."><MovementTable rows={data.recent_movements} /></DataState>
                </Panel>
              </>
            )}
          </>
        )}
      </DataState>
    </div>
  );
}
