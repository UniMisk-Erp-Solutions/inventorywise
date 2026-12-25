import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInventoryAccess, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem, InventoryRequest, IssueType } from "@/lib/inventoryApi";
import { ItemPicker } from "./ItemPicker";
import { Field, ignoreEnter, isQuantity, issueLabel, joined, quantity } from "./shared";

export function NewRequestDialog({ item: initial, issueType: initialType = "OUTSIDE", onClose, onSaved }: {
  item?: InventoryItem; issueType?: IssueType; onClose: () => void; onSaved?: () => void;
}) {
  const { userName } = useInventoryAccess();
  const [item, setItem] = useState<InventoryItem | null>(initial ?? null);
  const [issueType, setIssueType] = useState<IssueType>(initialType);
  const [amount, setAmount] = useState("");
  const [person, setPerson] = useState<string | null>(null);
  const [form, setForm] = useState({ project: "", department: "", location: "", required_date: "", reason: "", notes: "" });
  const save = useInventoryWrite("Request sent for approval");
  const set = (field: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [field]: value }));
  const requester = person ?? userName;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!item) return;
    save.mutate(
      { path: "/requests", body: { ...form, issue_type: issueType, item_id: item.id, requested_quantity: Number(amount), person_requesting: requester } },
      { onSuccess: () => { onSaved?.(); onClose(); } },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Request an item</DialogTitle>
          <DialogDescription>Stock changes only when an approved request is issued.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} onKeyDown={ignoreEnter} className="space-y-4">
          <ItemPicker value={item} onChange={setItem} />
          <div className="flex gap-2" role="group" aria-label="Where it will be used">
            {(["OUTSIDE", "OFFICE"] as const).map((type) => (
              <Button key={type} type="button" size="sm" aria-pressed={issueType === type}
                variant={issueType === type ? "default" : "outline"} onClick={() => setIssueType(type)}>{issueLabel(type)}</Button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={item ? `Quantity (${item.unit})` : "Quantity"} required inputMode="decimal" value={amount} onChange={setAmount}
              hint={item ? `${quantity(item.available_quantity, item.unit)} available now` : undefined} />
            <Field label="Person requesting" required value={requester} onChange={setPerson} />
            <Field label="Project" value={form.project} onChange={set("project")} />
            <Field label="Department" value={form.department} onChange={set("department")} />
            <Field label={issueType === "OFFICE" ? "Location in office" : "Going to"} required={issueType === "OFFICE"} value={form.location} onChange={set("location")} />
            <Field label="Required date" type="date" value={form.required_date} onChange={set("required_date")} />
          </div>
          <Field label="Reason" multiline value={form.reason} onChange={set("reason")} />
          <Field label="Notes" multiline value={form.notes} onChange={set("notes")} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!item || !isQuantity(amount) || !requester.trim() || (issueType === "OFFICE" && !form.location.trim()) || save.isPending}>
              {save.isPending ? "Sending..." : "Send request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DecisionDialog({ request, onClose }: { request: InventoryRequest; onClose: () => void }) {
  const [amount, setAmount] = useState(String(request.requested_quantity));
  const [notes, setNotes] = useState("");
  const approve = useInventoryWrite("Request approved");
  const reject = useInventoryWrite("Request rejected");
  const pending = approve.isPending || reject.isPending;
  const valid = isQuantity(amount) && Number(amount) <= request.requested_quantity;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Review request</DialogTitle>
          <DialogDescription>
            {request.person_requesting} asked for {quantity(request.requested_quantity, request.unit)} of {request.item_name}.
          </DialogDescription>
        </DialogHeader>
        <dl className="space-y-1 rounded-lg bg-muted/50 p-4 text-sm">
          <div><dt className="inline text-muted-foreground">Available now: </dt><dd className="inline font-medium">{quantity(request.available_quantity, request.unit)}</dd></div>
          <div><dt className="inline text-muted-foreground">For: </dt><dd className="inline">{joined(issueLabel(request.issue_type), request.project, request.department, request.location)}</dd></div>
          <div><dt className="inline text-muted-foreground">Needed by: </dt><dd className="inline">{request.required_date ?? "—"}</dd></div>
          <div><dt className="inline text-muted-foreground">Reason: </dt><dd className="inline">{joined(request.reason, request.notes)}</dd></div>
        </dl>
        <Field label={`Approved quantity (${request.unit})`} required inputMode="decimal" value={amount} onChange={setAmount}
          hint="Lower this to approve part of the request" />
        <Field label="Approval notes" multiline value={notes} onChange={setNotes} />
        <DialogFooter>
          <Button variant="softDestructive" disabled={pending}
            onClick={() => reject.mutate({ path: `/requests/${request.id}/reject`, body: { approval_notes: notes } }, { onSuccess: onClose })}>
            Reject
          </Button>
          <Button disabled={!valid || pending}
            onClick={() => approve.mutate({ path: `/requests/${request.id}/approve`, body: { approved_quantity: Number(amount), approval_notes: notes } }, { onSuccess: onClose })}>
            Approve
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
