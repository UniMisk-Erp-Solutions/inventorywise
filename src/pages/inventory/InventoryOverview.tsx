import { AlertTriangle, ArrowDownToLine, Boxes, ClipboardList, PackageX, ScanBarcode, Warehouse } from "lucide-react";
import { Link } from "react-router-dom";
import { StatCard } from "@/components/dashboard/StatCard";
import { MovementTable } from "@/components/inventory/MovementTable";
import { DataState, PageHeader, Panel, quantity } from "@/components/inventory/shared";
import { useInventoryAccess, useInventoryDashboard } from "@/hooks/useInventory";

const card = "rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// The main jobs, in the colour that goes with each.
const actions = [
  { to: "/inventory/stock-in", permission: "stock.receive", icon: ArrowDownToLine, title: "Check in", help: "New stock arrived", colour: "bg-success/10 text-success" },
  { to: "/inventory/items", permission: "stock.issue", icon: Boxes, title: "Check out or return", help: "Find the item first", colour: "bg-warning/10 text-warning" },
  { to: "/inventory/scan", permission: "items.view", icon: ScanBarcode, title: "Scan barcode", help: "See an item and act on it", colour: "bg-secondary text-secondary-foreground" },
  { to: "/inventory/requests", permission: "requests.create", icon: ClipboardList, title: "Request", help: "Ask for an item", colour: "bg-info/10 text-info" },
];

export default function InventoryOverview() {
  const query = useInventoryDashboard();
  const { can } = useInventoryAccess();
  const data = query.data;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader icon={Warehouse} title="What do you want to do?" description="Pick an action, or just scan a barcode" />
      <nav aria-label="Actions" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {actions.filter((action) => can(action.permission)).map(({ to, icon: Icon, title, help, colour }) => (
          <Link key={to} to={to} className={`${card} ${colour} flex items-center gap-3 border border-transparent p-4 hover:border-current`}>
            <Icon className="h-6 w-6 shrink-0" />
            <span><span className="block text-lg font-semibold">{title}</span><span className="text-sm">{help}</span></span>
          </Link>
        ))}
      </nav>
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
