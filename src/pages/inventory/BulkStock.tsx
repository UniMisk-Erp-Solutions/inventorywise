import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card, Empty, Thumb } from "@/components/inventory/design";
import { ItemPicker } from "@/components/inventory/ItemPicker";
import { ConfirmDialog, isQuantity, quantity, today } from "@/components/inventory/shared";
import { useInventoryAccess, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";

interface Line { item: InventoryItem; qty: string }
const BLANK = { movement_date: "", person_requesting: "", reference: "", location: "", project: "", department: "", reason: "", notes: "" };

export default function BulkStock() {
  const { mode = "in" } = useParams();
  // Each mode starts with its own empty list.
  return <Bulk key={mode} out={mode === "out"} />;
}

function Bulk({ out }: { out: boolean }) {
  const { can, isLoading } = useInventoryAccess();
  const [lines, setLines] = useState<Line[]>([]);
  const [values, setValues] = useState(() => ({ ...BLANK, movement_date: today() }));
  const [office, setOffice] = useState(true);
  const [asking, setAsking] = useState(false);
  const save = useInventoryWrite("Saved");
  const title = out ? "Check out many items" : "Check in many items";

  if (isLoading) return null;
  if (!(out ? can("stock.issue") && can("requests.approve") : can("stock.receive"))) {
    return <div><h1>{title}</h1><p className="muted">Your role does not include this screen.</p></div>;
  }

  const add = (item: InventoryItem) => setLines((now) => now.some((l) => l.item.id === item.id)
    ? now.map((l) => l.item.id === item.id ? { ...l, qty: String((Number(l.qty) || 0) + 1) } : l)
    : [...now, { item, qty: "1" }]);

  const problem = !lines.length ? "Add at least one item."
    : lines.some((l) => !isQuantity(l.qty)) ? "Every quantity must be more than 0."
    : out && lines.some((l) => Number(l.qty) > l.item.available_quantity) ? "There is not enough stock for one of the items."
    : !values.movement_date ? "Choose the date."
    : out && !values.person_requesting.trim() ? "Say who is taking it."
    : out && office && !values.location.trim() ? "Say which room or desk."
    : out && !office && !values.reason.trim() ? "Give a reason." : "";

  const field = (key: keyof typeof BLANK, label: string, type = "text", wide = false) => (
    <div className={`field ${wide ? "wide" : ""}`}>
      <label htmlFor={`b-${key}`}>{label}</label>
      <input id={`b-${key}`} type={type} autoComplete="off" value={values[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} />
    </div>
  );

  const send = () => {
    const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));
    const details = out ? { ...filled, issue_type: office ? "OFFICE" : "OUTSIDE" }
      : { movement_date: values.movement_date, reference: values.reference, location: values.location, notes: values.notes };
    save.mutate(
      { path: "/bulk", body: { mode: out ? "out" : "in", details, lines: lines.map((l) => ({ item_id: l.item.id, quantity: Number(l.qty) })) } },
      { onSuccess: () => setLines([]), onSettled: () => setAsking(false) });
  };

  return (
    <div>
      <p><Link to="/inventory/items">← All items</Link></p>
      <h1>{title}</h1>
      <p className="sub">Choose each item. Choosing the same one again adds 1. Then save them all together.</p>
      <Card title="1. Add items"><div className="pad"><ItemPicker value={null} onChange={(item) => item && add(item)} /></div></Card>
      <Card title={`2. List (${lines.length})`}>
        {!lines.length && <Empty>Nothing added yet.</Empty>}
        {lines.map(({ item, qty }) => (
          <div key={item.id} className="row">
            <Thumb item={item} />
            <div className="sgrow"><b>{item.name}</b><div className="muted">{quantity(item.available_quantity, item.unit)} in stock</div></div>
            <input style={{ width: 90 }} inputMode="decimal" aria-label={`Quantity of ${item.name}`} value={qty}
              onChange={(e) => setLines(lines.map((l) => l.item.id === item.id ? { ...l, qty: e.target.value } : l))} />
            <button type="button" className="btn" onClick={() => setLines(lines.filter((l) => l.item.id !== item.id))}>Remove</button>
          </div>
        ))}
      </Card>
      <Card title="3. Details" extra={<button type="button" className="btn main" disabled={!!problem} onClick={() => setAsking(true)}>Check and save all</button>}>
        <div className="pad">
          <div className="fields" style={{ marginTop: 0 }}>
            {out ? (
              <>
                <div className="field wide">
                  <label>Where is it going?</label>
                  <div className="choice">
                    {[true, false].map((value) => (
                      <button key={String(value)} type="button" className={office === value ? "on" : ""} aria-pressed={office === value}
                        onClick={() => setOffice(value)}>{value ? "Stays in office" : "Leaves the office"}</button>
                    ))}
                  </div>
                </div>
                {field("person_requesting", office ? "Issued to *" : "Who is taking it? *")}
                {field("location", office ? "Room or desk *" : "Going to")}
                {field("project", "Project")}
                {field("department", "Department")}
                {field("reason", office ? "Reason" : "Reason *", "text", true)}
              </>
            ) : (
              <>
                {field("reference", "Supplier / reference")}
                {field("location", "Location")}
              </>
            )}
            {field("movement_date", "Date *", "date")}
            {field("notes", "Notes", "text", true)}
          </div>
          <div className="error" role="alert">{lines.length ? problem : ""}</div>
        </div>
      </Card>
      <ConfirmDialog open={asking} title="Please check" action="Yes, save all" pending={save.isPending}
        description={lines.map((l) => `${l.item.name}: ${l.qty} ${l.item.unit}`).join(", ")}
        onCancel={() => setAsking(false)} onConfirm={send} />
    </div>
  );
}
