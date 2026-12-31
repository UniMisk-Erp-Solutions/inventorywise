import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInventoryAccess, useInventoryWrite, usePlaces } from "@/hooks/useInventory";
import { Field, ignoreEnter } from "./shared";

/** One storage place for every ticked item. Mount only while open. */
export function MoveManyDialog({ ids, onClose, onSaved }: { ids: string[]; onClose: () => void; onSaved: () => void }) {
  const { userName } = useInventoryAccess();
  const places = usePlaces().data ?? [];
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [person, setPerson] = useState<string | null>(null);
  const save = useInventoryWrite("Location set");
  const responsible = (person ?? userName).trim();
  const ready = !!(to.trim() && reason.trim() && responsible);
  const items = ids.length === 1 ? "1 item" : `${ids.length} items`;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    save.mutate(
      { path: "/items/location", body: { item_ids: ids, to_location: to, reason, person_responsible: responsible } },
      { onSuccess: () => { onSaved(); onClose(); } },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set location</DialogTitle>
          <DialogDescription>All stock of the {items} you ticked moves there. Each change is kept in the history.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} onKeyDown={ignoreEnter} className="space-y-4">
          <Field label="New location" required list="places-for-many" value={to} onChange={setTo} />
          <datalist id="places-for-many">{places.map((p) => <option key={p.name} value={p.name} />)}</datalist>
          <Field label="Reason" required value={reason} onChange={setReason} />
          <Field label="Person responsible" required value={person ?? userName} onChange={setPerson} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!ready || save.isPending}>Set location for {items}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
