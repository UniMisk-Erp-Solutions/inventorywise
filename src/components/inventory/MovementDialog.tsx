import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInventoryAccess, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem, InventoryMovement, InventoryRequest, IssueType } from "@/lib/inventoryApi";
import { ConfirmDialog, Field, ignoreEnter, isQuantity, issueLabel, newOperationId, quantity, StockSummary, today } from "./shared";

export type StockAction =
  // Issuing an item directly also records the request and its approval.
  | { type: "ISSUE"; item: InventoryItem; issueType: IssueType }
  | { type: "STOCK_IN" | "DAMAGED" | "LOST" | "ADJUSTMENT"; item: InventoryItem }
  | { type: "ISSUE" | "RETURN"; request: InventoryRequest };

const TEXT = {
  STOCK_IN: { title: "Check in", verb: "Check in", done: "Stock checked in", person: "Received by" },
  OFFICE_USE: { title: "Office use", verb: "Issue for office use", done: "Issued for office use", person: "Issued by" },
  CHECK_OUT: { title: "Check out", verb: "Check out", done: "Stock checked out", person: "Issued by" },
  ISSUE: { title: "Issue stock", verb: "Issue", done: "Stock issued", person: "Issued by" },
  RETURN: { title: "Return stock", verb: "Return", done: "Return recorded", person: "Received by" },
  DAMAGED: { title: "Record damaged stock", verb: "Write off", done: "Damaged stock recorded", person: "Recorded by" },
  LOST: { title: "Record lost stock", verb: "Write off", done: "Lost stock recorded", person: "Recorded by" },
  ADJUSTMENT: { title: "Adjust stock", verb: "Adjust", done: "Adjustment recorded", person: "Approved by" },
};

/** Stock in, issue, return, damage, loss and adjustment all use this form. Mount only while open. */
export function MovementDialog({ action, onClose, onSaved }: {
  action: StockAction; onClose: () => void; onSaved?: (movement: InventoryMovement) => void;
}) {
  const { userName } = useInventoryAccess();
  const request = "request" in action ? action.request : null;
  const [issueType, setIssueType] = useState("issueType" in action ? action.issueType : null);
  const direct = issueType !== null;
  const office = issueType === "OFFICE";
  const text = TEXT[office ? "OFFICE_USE" : direct ? "CHECK_OUT" : action.type];
  const subject = "request" in action
    ? { name: action.request.item_name, unit: action.request.unit, available: action.request.available_quantity }
    : { name: action.item.name, unit: action.item.unit, available: action.item.available_quantity };
  const limit = request
    ? action.type === "ISSUE" ? request.quantity_to_issue : request.quantity_to_return
    : undefined;

  const [amount, setAmount] = useState(limit === undefined ? "" : String(limit));
  const [direction, setDirection] = useState("remove");
  const [handledBy, setHandledBy] = useState<string | null>(null);
  const [form, setForm] = useState({
    person_requesting: request?.person_requesting ?? "", project: request?.project ?? "",
    department: request?.department ?? "",
    location: request?.location ?? (action.type === "STOCK_IN" ? action.item.storage_location ?? "" : ""),
    movement_date: today(), reason: "", notes: "",
  });
  const [reference, setReference] = useState("");
  const [operationId] = useState(newOperationId);
  const [confirming, setConfirming] = useState(false);
  const save = useInventoryWrite<InventoryMovement | { movement: InventoryMovement }>(text.done);
  const set = (field: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [field]: value }));

  const valid = isQuantity(amount);
  const adds = action.type === "STOCK_IN" || action.type === "RETURN" || (action.type === "ADJUSTMENT" && direction === "add");
  const change = valid ? Number(amount) * (adds ? 1 : -1) : undefined;
  const tooMany = change !== undefined && ((change < 0 && -change > subject.available) || (limit !== undefined && Number(amount) > limit));
  const receiving = action.type === "STOCK_IN";
  const needsReason = issueType === "OUTSIDE" || action.type === "DAMAGED" || action.type === "LOST" || action.type === "ADJUSTMENT";
  const ready = valid && !tooMany && !!form.movement_date && (!needsReason || !!form.reason.trim())
    && (!direct || !!form.person_requesting.trim()) && (!office || !!form.location.trim());

  const submit = () => {
    const common = { movement_date: form.movement_date, reason: form.reason, notes: form.notes, handled_by: handledBy ?? userName, operation_id: operationId };
    save.mutate(
      "request" in action
        ? { path: `/requests/${action.request.id}/${action.type.toLowerCase()}`, body: { ...common, quantity: Number(amount) } }
        : action.type === "ISSUE"
        ? { path: `/items/${action.item.id}/issue`, body: { ...form, ...common, issue_type: issueType, quantity: Number(amount) } }
        : {
          path: "/movements",
          body: {
            ...form, ...common, ...(receiving ? { reference } : {}), item_id: action.item.id, movement_type: action.type,
            quantity: action.type === "ADJUSTMENT" ? change : Number(amount),
          },
        },
      { onSuccess: (saved) => { onSaved?.("movement" in saved ? saved.movement : saved); onClose(); }, onError: () => setConfirming(false) },
    );
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (action.type === "RETURN") submit();
    else setConfirming(true);
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>
            {subject.name}{request ? ` · ${issueLabel(request.issue_type)}` : office ? " stays in the office with this person." : direct ? " leaves the office." : ""}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} onKeyDown={ignoreEnter} className="space-y-4">
          <StockSummary available={subject.available} unit={subject.unit} change={change} />
          {direct && (
            <div className="popup-choice" role="group" aria-label="Where it will be used">
              {(["OUTSIDE", "OFFICE"] as const).map((type) => (
                <button key={type} type="button" aria-pressed={issueType === type} onClick={() => setIssueType(type)}>{issueLabel(type)}</button>
              ))}
            </div>
          )}
          {action.type === "ADJUSTMENT" && (
            <div className="popup-choice" role="group" aria-label="Adjustment direction">
              {[["remove", "Remove from stock"], ["add", "Add to stock"]].map(([value, label]) => (
                <button key={value} type="button" aria-pressed={direction === value} onClick={() => setDirection(value)}>{label}</button>
              ))}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`Quantity (${subject.unit})`} required inputMode="decimal" value={amount} onChange={setAmount}
              hint={limit === undefined ? undefined : `Up to ${quantity(limit, subject.unit)} on this request`} />
            <Field label="Date" required type="date" value={form.movement_date} onChange={set("movement_date")} />
            {receiving
              ? <Field label="Supplier / reference" value={reference} onChange={setReference} />
              : <Field label={office ? "Issued to" : direct ? "Person requesting / receiving" : "Person"} required={direct} value={form.person_requesting}
                  onChange={set("person_requesting")} disabled={!!request} />}
            <Field label={text.person} value={handledBy ?? userName} onChange={setHandledBy} />
            {!receiving && <Field label="Project" value={form.project} onChange={set("project")} disabled={!!request} />}
            {!receiving && <Field label="Department" value={form.department} onChange={set("department")} disabled={!!request} />}
            <Field label={office ? "Location in office" : direct ? "Going to" : "Location"} required={office} value={form.location} onChange={set("location")} disabled={!!request} />
          </div>
          {!receiving && <Field label="Reason" required={needsReason} multiline value={form.reason} onChange={set("reason")} />}
          <Field label="Notes" multiline value={form.notes} onChange={set("notes")} />
          {tooMany && <p role="alert" className="text-sm text-destructive">{change! < 0 && -change! > subject.available ? `Only ${quantity(subject.available, subject.unit)} available.` : `Only ${quantity(limit!, subject.unit)} on this request.`}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!ready || save.isPending}>{save.isPending ? "Saving..." : text.verb}</Button>
          </DialogFooter>
        </form>
        <ConfirmDialog open={confirming} title={`${text.title}?`} action={`Yes, ${text.verb.toLowerCase()}`} pending={save.isPending}
          description={`${subject.name}: stock changes by ${change && change > 0 ? "+" : "−"}${quantity(Math.abs(change ?? 0), subject.unit)}. This becomes a permanent record.`}
          onConfirm={submit} onCancel={() => setConfirming(false)} />
      </DialogContent>
    </Dialog>
  );
}
