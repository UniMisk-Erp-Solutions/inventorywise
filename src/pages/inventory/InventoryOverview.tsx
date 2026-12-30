import { Link } from "react-router-dom";
import { ActionCards } from "@/components/inventory/ActionCards";
import { Card, Empty } from "@/components/inventory/design";
import { ItemRows } from "@/components/inventory/ItemRows";
import { LoanRows } from "@/components/inventory/LoanRows";
import { MovementTable } from "@/components/inventory/MovementTable";
import { DataState, quantity, today } from "@/components/inventory/shared";
import {
  useInventoryAccess, useInventoryDashboard, useInventoryItems, useInventoryMovements, useOutNow, usePlaces,
} from "@/hooks/useInventory";

export function ManyButtons() {
  const { can } = useInventoryAccess();
  const receive = can("stock.receive");
  const issue = can("stock.issue") && can("requests.approve");
  if (!receive && !issue) return null;
  return (
    <div className="btns">
      {receive && <Link className="btn" to="/inventory/bulk/in">Check in many items</Link>}
      {issue && <Link className="btn" to="/inventory/bulk/out">Check out many items</Link>}
    </div>
  );
}

const Stat = ({ to, title, value }: { to: string; title: string; value: number }) => (
  <Link className="stat" to={to}><span className="muted">{title}</span><b>{value}</b></Link>
);

export default function InventoryOverview() {
  const query = useInventoryDashboard();
  const { can } = useInventoryAccess();
  const data = query.data;
  const places = usePlaces().data?.length ?? 0;
  const none = useInventoryItems({ stock_status: "OUT_OF_STOCK", page_size: 50 }).data?.rows ?? [];
  const low = useInventoryItems({ stock_status: "LOW_STOCK", page_size: 50 }).data?.rows ?? [];
  const received = useInventoryMovements({ movement_type: "STOCK_IN", from: today(), to: today(), page_size: 1 }, can("movements.view")).data?.total ?? 0;
  const out = useOutNow();

  return (
    <div>
      <h1>What do you want to do?</h1>
      <p className="sub">Pick an action, or just scan a barcode.</p>
      <ActionCards />
      <ManyButtons />
      <DataState query={query}>
        {data && (
          <>
            <div className="sgrid">
              <Stat to="/inventory/items" title="Total items" value={data.total_items} />
              <Stat to="/inventory/items?stock=LOW_STOCK" title="Low stock" value={data.low_stock} />
              <Stat to="/inventory/items?stock=OUT_OF_STOCK" title="Out of stock" value={data.out_of_stock} />
              <Stat to="/inventory/requests" title="Waiting requests" value={data.pending_requests} />
              <Stat to="/inventory/locations" title="Active places" value={places} />
              <Stat to="/inventory/history" title="Received today" value={received} />
            </div>
            <Card title="Total available quantity">
              <div className="pad">
                <dl>{data.available_by_unit.map(({ unit, quantity: total }) => <div key={unit}><dt>{unit}</dt><dd>{quantity(total)}</dd></div>)}</dl>
              </div>
            </Card>
            <Card title="Needs attention">
              {none.length + low.length ? <ItemRows items={[...none, ...low]} /> : <Empty>All stock is fine.</Empty>}
            </Card>
            <Card title="With people now">{out.length ? <LoanRows rows={out} /> : <Empty>Nothing is out.</Empty>}</Card>
            {can("movements.view") && (
              <>
                <Card title="Recently issued">
                  {data.recent_issues.length ? <MovementTable rows={data.recent_issues} /> : <Empty>Nothing has been issued yet.</Empty>}
                </Card>
                <Card title="Recent activity">
                  {data.recent_movements.length ? <MovementTable rows={data.recent_movements} /> : <Empty>Nothing has happened yet.</Empty>}
                </Card>
              </>
            )}
          </>
        )}
      </DataState>
    </div>
  );
}
