import { useState } from "react";
import { ArrowLeft, Box } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { GivePermanentlyDialog } from "@/components/inventory/GivePermanentlyDialog";
import { ItemFormDialog } from "@/components/inventory/ItemFormDialog";
import { ItemImage } from "@/components/inventory/ItemImage";
import { LocationDialog } from "@/components/inventory/LocationDialog";
import { MovementDialog, StockAction } from "@/components/inventory/MovementDialog";
import { MovementTable } from "@/components/inventory/MovementTable";
import { OutList } from "@/components/inventory/OutList";
import { NewRequestDialog } from "@/components/inventory/RequestDialogs";
import { RequestTable } from "@/components/inventory/RequestTable";
import { DataState, joined, PageHeader, Pager, Panel, quantity, StockBadge } from "@/components/inventory/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useInventoryAccess, useInventoryItem, useInventoryMovements, useInventoryWrite } from "@/hooks/useInventory";

const ACTIONS = [
  { type: "DAMAGED", label: "Damaged", permission: "stock.writeoff" },
  { type: "LOST", label: "Lost", permission: "stock.writeoff" },
  { type: "ADJUSTMENT", label: "Adjust", permission: "stock.adjust" },
] as const;

export default function InventoryItemDetail() {
  const { id = "" } = useParams();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<StockAction | null>(null);
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [giving, setGiving] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const { can } = useInventoryAccess();
  const query = useInventoryItem(id);
  const history = useInventoryMovements({ item_id: id, page, page_size: 25 }, can("movements.view"));
  const generate = useInventoryWrite("Barcode created");
  const item = query.data;

  return (
    <div className="space-y-6 animate-fade-in">
      <Button asChild variant="ghost" size="sm" className="gap-2"><Link to="/inventory/items"><ArrowLeft className="h-4 w-4" />All items</Link></Button>
      <DataState query={query}>
        {item && (
          <>
            <PageHeader icon={Box} title={item.name} description={item.description ?? "No description"}>
              {item.status === "ACTIVE" && can("requests.create") && <Button onClick={() => setRequesting(true)}>Request</Button>}
              {item.status === "ACTIVE" && can("stock.receive") && (
                <Button variant="outline" onClick={() => setAction({ type: "STOCK_IN", item })}>Check In</Button>
              )}
              {item.status === "ACTIVE" && can("stock.issue") && can("requests.approve") && (
                <>
                  <Button variant="outline" disabled={item.available_quantity === 0} onClick={() => setAction({ type: "ISSUE", item, issueType: "OUTSIDE" })}>Check out</Button>
                  <Button variant="outline" disabled={item.available_quantity === 0} onClick={() => setAction({ type: "ISSUE", item, issueType: "OFFICE" })}>Office use</Button>
                </>
              )}
              {item.status === "ACTIVE" && can("stock.issue") && can("requests.approve") && (
                <Button variant="outline" disabled={item.available_quantity === 0} onClick={() => setGiving(true)}>Give permanently</Button>
              )}
              {item.barcode
                ? <Button asChild variant="outline"><Link to={`/inventory/labels?item=${item.id}`}>Print label</Link></Button>
                : item.status === "ACTIVE" && can("items.manage") && (
                  <Button variant="outline" disabled={generate.isPending}
                    onClick={() => generate.mutate({ path: "/items/barcodes", body: { item_ids: [item.id] } })}>Generate barcode</Button>
                )}
              {can("items.manage") && <Button variant="outline" onClick={() => setEditing(true)}>Edit</Button>}
              {item.status === "ACTIVE" && can("stock.move") && <Button variant="outline" onClick={() => setMoving(true)}>Change location</Button>}
              {/* Return is only in the "Who has it now" list: stock can only come back from someone who has it. */}
              {ACTIONS.filter((a) => can(a.permission) && item.status === "ACTIVE").map((a) => (
                <Button key={a.type} variant="outline" onClick={() => setAction({ type: a.type, item })}>{a.label}</Button>
              ))}
            </PageHeader>

            <div className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-xl border border-border bg-card p-6">
                {item.image_id && <ItemImage item={item} className="mb-4 h-48 w-full" />}
                <p className="text-sm text-muted-foreground">Available now</p>
                <p className="mb-3 text-3xl font-bold">{quantity(item.available_quantity, item.unit)}</p>
                <div className="flex gap-2"><StockBadge status={item.stock_status} />{item.status === "ARCHIVED" && <Badge variant="outline">Archived</Badge>}</div>
              </div>
              <dl className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-6 text-sm sm:grid-cols-4 lg:col-span-2">
                {([
                  ["Opening", quantity(item.opening_quantity)], ["Received", quantity(item.totals.received)],
                  ["Issued", quantity(item.totals.issued)], ["Returned", quantity(item.totals.returned)],
                  ["In office use", quantity(item.office_quantity)], ["Outside office", quantity(item.outside_quantity)],
                  ["Damaged", quantity(item.totals.damaged)], ["Lost", quantity(item.totals.lost)],
                  ["Adjusted", quantity(item.totals.adjusted)], ["Minimum level", quantity(item.min_stock_level)],
                  ["Barcode", item.barcode ?? "—"], ["Category", item.category ?? "—"], ["Storage location", item.storage_location ?? "—"],
                  ["Project", item.project ?? "—"], ["Added by", item.created_by_name ?? "—"],
                ]).map(([label, value]) => (
                  <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd></div>
                ))}
              </dl>
            </div>

            {item.notes && <p className="whitespace-pre-line text-sm text-muted-foreground">Notes: {item.notes}</p>}
            {item.import_source && (
              <p className="text-sm text-muted-foreground">
                Imported from {item.import_source.file}, row {item.import_source.row}.
                {item.import_source.person_requesting && ` Person: ${item.import_source.person_requesting}.`}
                {item.import_source.date && ` Date: ${item.import_source.date}.`}
              </p>
            )}

            {item.out_requests.length > 0 && (
              <Panel title="Who has it now">
                <div className="px-6"><OutList rows={item.out_requests} action="Return" onReturn={can("stock.return") ? (request) => setAction({ type: "RETURN", request }) : undefined} /></div>
              </Panel>
            )}
            {item.permanent_requests?.length > 0 && (
              <Panel title="Given permanently">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Person</TableHead><TableHead className="text-right">Quantity</TableHead>
                      <TableHead>Date</TableHead><TableHead>Given by</TableHead><TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {item.permanent_requests.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>{r.person_requesting}</TableCell>
                        <TableCell className="text-right">{quantity(r.issued_quantity, item.unit)}</TableCell>
                        <TableCell className="whitespace-nowrap">{r.issued_on ?? "—"}</TableCell>
                        <TableCell>{r.issued_by_name ?? "—"}</TableCell>
                        <TableCell className="max-w-xs text-muted-foreground">{r.notes ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Panel>
            )}
            {can("movements.view") && (
              <Panel title="Movement history">
                <DataState query={history} empty={!history.data?.rows.length} emptyMessage="No movements yet. Stock is at its opening quantity.">
                  <MovementTable rows={history.data?.rows ?? []} showItem={false} />
                  <Pager page={page} pageSize={25} total={history.data?.total ?? 0} onPage={setPage} />
                </DataState>
              </Panel>
            )}
            {can("movements.view") && (
              <Panel title="Location history">
                <DataState query={query} empty={!item.location_changes.length} emptyMessage="The location has not changed.">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead><TableHead>From</TableHead><TableHead>To</TableHead>
                        <TableHead className="text-right">Quantity moved</TableHead><TableHead>Person responsible</TableHead>
                        <TableHead>Changed by</TableHead><TableHead>Reason</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {item.location_changes.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="whitespace-nowrap">{c.change_date}</TableCell>
                          <TableCell>{c.from_location ?? "—"}</TableCell>
                          <TableCell>{c.to_location}</TableCell>
                          <TableCell className="text-right">{quantity(c.quantity, item.unit)}</TableCell>
                          <TableCell>{c.person_responsible}</TableCell>
                          <TableCell>{c.created_by_name ?? "—"}</TableCell>
                          <TableCell className="max-w-xs text-muted-foreground">{joined(c.reason, c.notes)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </DataState>
              </Panel>
            )}
            <Panel title={can("requests.view_all") ? "Related requests" : "Your requests"}>
              <DataState query={query} empty={!item.requests.length} emptyMessage="No requests for this item."><RequestTable rows={item.requests} /></DataState>
            </Panel>
            {can("movements.view") && (
              <Panel title="Usage by person and project">
                <DataState query={query} empty={!item.usage.length} emptyMessage="This item has not been issued yet.">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Person</TableHead><TableHead>Project / department</TableHead>
                        <TableHead className="text-right">Issued</TableHead><TableHead className="text-right">Returned</TableHead><TableHead>Last date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {item.usage.map((u, index) => (
                        <TableRow key={index}>
                          <TableCell>{u.person_requesting ?? "—"}</TableCell>
                          <TableCell>{joined(u.project, u.department)}</TableCell>
                          <TableCell className="text-right">{quantity(u.issued, item.unit)}</TableCell>
                          <TableCell className="text-right">{quantity(u.returned, item.unit)}</TableCell>
                          <TableCell>{u.last_date}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </DataState>
              </Panel>
            )}
            {action && <MovementDialog action={action} onClose={() => setAction(null)} />}
            {giving && <GivePermanentlyDialog item={item} onClose={() => setGiving(false)} />}
            {editing && <ItemFormDialog item={item} onClose={() => setEditing(false)} />}
            {moving && <LocationDialog item={item} onClose={() => setMoving(false)} />}
            {requesting && <NewRequestDialog item={item} onClose={() => setRequesting(false)} />}
          </>
        )}
      </DataState>
    </div>
  );
}
