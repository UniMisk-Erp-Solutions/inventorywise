import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ActionCards } from "@/components/inventory/ActionCards";
import { Contents } from "@/components/inventory/Contents";
import { ItemFormDialog } from "@/components/inventory/ItemFormDialog";
import { Card, Chip } from "@/components/inventory/design";
import { LoanRows } from "@/components/inventory/LoanRows";
import { QuickAdd } from "@/components/inventory/QuickAdd";
import { MovementDialog, StockAction } from "@/components/inventory/MovementDialog";
import { MovementTable } from "@/components/inventory/MovementTable";
import { RequestTable } from "@/components/inventory/RequestTable";
import { ConfirmDialog, DataState, joined, Pager, quantity } from "@/components/inventory/shared";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useInventoryAccess, useInventoryItem, useInventoryMovements, useInventoryWrite, useItemImage } from "@/hooks/useInventory";

const ACTIONS = [
  { type: "DAMAGED", label: "Damaged", permission: "stock.writeoff" },
  { type: "LOST", label: "Lost", permission: "stock.writeoff" },
  { type: "ADJUSTMENT", label: "Fix a wrong count", permission: "stock.adjust" },
] as const;

export default function InventoryItemDetail() {
  const { id = "" } = useParams();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<StockAction | null>(null);
  const [editing, setEditing] = useState(false);
  const { can } = useInventoryAccess();
  const query = useInventoryItem(id);
  const history = useInventoryMovements({ item_id: id, page, page_size: 25 }, can("movements.view"));
  const generate = useInventoryWrite("Barcode created");
  const [archiving, setArchiving] = useState(false);
  const status = useInventoryWrite("Item updated");
  const item = query.data;
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const remove = useInventoryWrite("Item deleted");
  const photo = useItemImage(item ?? { id: "", image_id: null }).data;

  return (
    <div>
      <p><Link to="/inventory/items">← All items</Link></p>
      <DataState query={query}>
        {item && (
          <>
            <h1>{item.name}</h1>
            <p className="sub">{item.description ?? "No description"}</p>
            {item.parent_id && <p>Inside <Link to={`/inventory/items/${item.parent_id}`}>{item.parent_name}</Link></p>}
            {item.status === "ACTIVE" && <ActionCards key={item.id} item={item} nothingOut={!item.out_requests.length} />}
            <div className="btns">
              {ACTIONS.filter((a) => can(a.permission) && item.status === "ACTIVE").map((a) => (
                <button key={a.type} type="button" className="btn" onClick={() => setAction({ type: a.type, item })}>{a.label}</button>
              ))}
              {item.barcode
                ? <Link className="btn" to={`/inventory/labels?item=${item.id}`}>Print label</Link>
                : item.status === "ACTIVE" && can("items.manage") && (
                  <button type="button" className="btn" disabled={generate.isPending}
                    onClick={() => generate.mutate({ path: "/items/barcodes", body: { item_ids: [item.id] } })}>Generate barcode</button>
                )}
              {can("items.manage") && (
                <>
                  <button type="button" className="btn" onClick={() => setEditing(true)}>Edit</button>
                  <button type="button" className="btn danger" onClick={() => item.status === "ACTIVE" ? setArchiving(true) : status.mutate({ path: `/items/${item.id}/restore` })}>
                    {item.status === "ACTIVE" ? "Archive" : "Restore"}
                  </button>
                  <button type="button" className="btn danger" onClick={() => setDeleting(true)}>Delete</button>
                </>
              )}
            </div>

            <section className="card">
              <div className="pad flex flex-wrap gap-7">
                <div>
                  {item.image_id && photo && <><img className="photo" src={photo} alt={`Photo of ${item.name}`} /><br /></>}
                  <span className="muted">Available now</span>
                  <div className="big">{quantity(item.available_quantity)}</div>
                  {item.unit} <Chip item={item} />
                  {item.status === "ACTIVE" && can("stock.receive") && <div className="mt-2"><QuickAdd key={item.id} item={item} /></div>}
                </div>
                <dl>
                  {([
                    ["Opening", quantity(item.opening_quantity)], ["Received", quantity(item.totals.received)],
                    ["Issued", quantity(item.totals.issued)],
                    ["Given permanently", quantity((item.permanent_requests ?? []).reduce((sum, r) => sum + r.issued_quantity, 0))],
                    ["Returned", quantity(item.totals.returned)],
                    ["In office use", quantity(item.office_quantity)], ["Outside office", quantity(item.outside_quantity)],
                    ["Damaged", quantity(item.totals.damaged)], ["Lost", quantity(item.totals.lost)],
                    ["Count fixes", quantity(item.totals.adjusted)], ["Warn me at", quantity(item.min_stock_level)],
                    ["Barcode", item.barcode ?? "—"], ["Category", item.category ?? "—"], ["Kept in", item.storage_location ?? "—"],
                    ["Project", item.project ?? "—"], ["SKU", item.import_source?.sku || "—"],
                    ["Cost price", item.import_source?.cost || "—"], ["Selling price", item.import_source?.price || "—"],
                    ["Added by", item.created_by_name ?? "—"],
                  ]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
              </div>
              {item.notes && <div className="pad muted whitespace-pre-line">Notes: {item.notes}</div>}
            </section>
            {item.import_source?.file && (
              <p className="muted">
                Imported from {item.import_source.file}, row {item.import_source.row}.
                {item.import_source.person_requesting && ` Person: ${item.import_source.person_requesting}.`}
                {item.import_source.date && ` Date: ${item.import_source.date}.`}
              </p>
            )}

            {!item.parent_id && (item.contents?.length > 0 || can("items.manage")) && <Contents key={`inside-${item.id}`} box={item} contents={item.contents ?? []} />}
            {item.out_requests.length > 0 && <Card title="Who has it now"><LoanRows rows={item.out_requests} /></Card>}
            {item.permanent_requests?.length > 0 && (
              <Card title="Given permanently">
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
              </Card>
            )}
            {can("movements.view") && (
              <Card title="Movement history">
                <DataState query={history} empty={!history.data?.rows.length} emptyMessage="No movements yet. Stock is at its opening quantity.">
                  <MovementTable rows={history.data?.rows ?? []} showItem={false} />
                  <Pager page={page} pageSize={25} total={history.data?.total ?? 0} onPage={setPage} />
                </DataState>
              </Card>
            )}
            {can("movements.view") && (
              <Card title="Location history">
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
              </Card>
            )}
            <Card title={can("requests.view_all") ? "Related requests" : "Your requests"}>
              <DataState query={query} empty={!item.requests.length} emptyMessage="No requests for this item."><RequestTable rows={item.requests} /></DataState>
            </Card>
            {can("movements.view") && (
              <Card title="Usage by person and project">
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
              </Card>
            )}
            <ConfirmDialog open={deleting} title={`Delete ${item.name}?`} action="Yes, delete" pending={remove.isPending}
              description="The item, its photo, its whole history and any record of who has it are removed for good. This cannot be undone. To keep the records, use Archive instead."
              onCancel={() => setDeleting(false)}
              onConfirm={() => remove.mutate({ path: `/items/${item.id}/delete` }, {
                onSuccess: () => navigate("/inventory/items"), onSettled: () => setDeleting(false),
              })} />
            <ConfirmDialog open={archiving} title={`Archive ${item.name}?`} action="Yes, archive" pending={status.isPending}
              description="It disappears from lists and can no longer be issued. Its history is kept and it can be restored."
              onCancel={() => setArchiving(false)}
              onConfirm={() => status.mutate({ path: `/items/${item.id}/archive` }, { onSettled: () => setArchiving(false) })} />
            {action && <MovementDialog action={action} onClose={() => setAction(null)} />}
            {editing && <ItemFormDialog item={item} onClose={() => setEditing(false)} />}
          </>
        )}
      </DataState>
    </div>
  );
}
