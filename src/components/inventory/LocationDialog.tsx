import { FormEvent, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInventoryAccess, useInventoryFilters, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem, LocationChange } from "@/lib/inventoryApi";
import { ConfirmDialog, Field, ignoreEnter, newOperationId, quantity, today } from "./shared";

/** Mount only while open. */
export function LocationDialog({ item, onClose, onSaved }: {
  item: InventoryItem; onClose: () => void; onSaved?: (change: LocationChange) => void;
}) {
  const { userName } = useInventoryAccess();
  const { data: choices } = useInventoryFilters();
  const [form, setForm] = useState({ to_location: "", change_date: today(), reason: "", notes: "" });
  const [person, setPerson] = useState<string | null>(null);
  const [operationId] = useState(newOperationId);
  const [confirming, setConfirming] = useState(false);
  const save = useInventoryWrite<{ location_change: LocationChange }>("Location changed");
  const set = (field: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [field]: value }));

  const to = form.to_location.trim();
  const responsible = (person ?? userName).trim();
  const same = to !== "" && to === item.storage_location;
  const ready = to && !same && responsible && form.change_date && form.reason.trim();
  const from = item.storage_location ?? "No location";
  const all = quantity(item.available_quantity, item.unit);

  const submit = () => save.mutate(
    { path: `/items/${item.id}/location`, body: { ...form, person_responsible: responsible, operation_id: operationId } },
    { onSuccess: (saved) => { onSaved?.(saved.location_change); onClose(); }, onError: () => setConfirming(false) },
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Change location</DialogTitle>
          <DialogDescription>{item.name}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (ready) setConfirming(true); }} onKeyDown={ignoreEnter} className="space-y-4">
          <div className="rounded-lg bg-muted/50 p-4 text-sm">
            <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
              {from}<ArrowRight className="h-4 w-4 text-muted-foreground" aria-label="to" />{to || "?"}
            </p>
            <p className="mt-1 text-muted-foreground">All {all} will move. An item has one location, so it cannot be split.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New location" required list="inventory-locations" value={form.to_location} onChange={set("to_location")}
              hint={same ? "The item is already here" : undefined} />
            <Field label="Date" required type="date" value={form.change_date} onChange={set("change_date")} />
            <Field label="Person responsible" required value={person ?? userName} onChange={setPerson} />
          </div>
          <datalist id="inventory-locations">{choices?.locations.map((l) => <option key={l} value={l} />)}</datalist>
          <Field label="Reason" required multiline value={form.reason} onChange={set("reason")} />
          <Field label="Notes" multiline value={form.notes} onChange={set("notes")} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!ready || save.isPending}>Change location</Button>
          </DialogFooter>
        </form>
        <ConfirmDialog open={confirming} title="Change location?" action="Yes, change location" pending={save.isPending}
          description={`${item.name}: ${all} from ${from} to ${to}. This becomes a permanent record.`}
          onConfirm={submit} onCancel={() => setConfirming(false)} />
      </DialogContent>
    </Dialog>
  );
}
