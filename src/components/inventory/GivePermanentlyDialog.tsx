import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { Field, ignoreEnter, isQuantity, newOperationId, quantity, today } from "./shared";

/** One name per line. "Name, 3" gives that person 3; a name alone gets the usual quantity. */
export function readPeople(text: string, each: string) {
  return text.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const own = /^(.*?)\s*,\s*(\d*\.?\d+)$/.exec(line);
    const amount = own ? own[2] : each;
    return { person: own ? own[1] : line, quantity: isQuantity(amount) ? Number(amount) : 0 };
  });
}

/** Hands stock to several people for good. Mount this only while it is open. */
export function GivePermanentlyDialog({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const [names, setNames] = useState("");
  const [each, setEach] = useState("1");
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [checking, setChecking] = useState(false);
  const [operation] = useState(newOperationId);
  const save = useInventoryWrite("Given permanently");

  const people = readPeople(names, each);
  const total = people.reduce((sum, p) => sum + Math.round(p.quantity * 1000), 0) / 1000;
  const problem = !people.length ? ""
    : people.some((p) => !p.person || !p.quantity) ? "Every person needs a name and a quantity."
    : new Set(people.map((p) => p.person.toLowerCase())).size !== people.length ? "A name is written twice."
    : total > item.available_quantity ? `Only ${quantity(item.available_quantity, item.unit)} available.`
    : "";
  const valid = people.length > 0 && !problem;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    if (!checking) return setChecking(true);
    save.mutate(
      { path: `/items/${item.id}/give-permanently`, body: { people, movement_date: date, notes, operation_id: operation } },
      { onSuccess: onClose },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{checking ? "Please check" : "Give permanently"}</DialogTitle>
          <DialogDescription>{item.name}: it leaves the stock and is not expected back.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} onKeyDown={ignoreEnter} className="space-y-4">
          {checking ? (
            <ul className="max-h-60 divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
              {people.map((p) => (
                <li key={p.person} className="flex justify-between gap-3 px-3 py-2"><span>{p.person}</span><span>{quantity(p.quantity, item.unit)}</span></li>
              ))}
            </ul>
          ) : (
            <>
              <Field label="Names, one per line" multiline value={names} onChange={setNames} hint="For a different quantity, write it after a comma: Yash, 3" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Each person gets" required inputMode="decimal" value={each} onChange={setEach} />
                <Field label="Date" required type="date" value={date} onChange={setDate} />
              </div>
              <Field label="Notes" multiline value={notes} onChange={setNotes} />
            </>
          )}
          {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
          {valid && (
            <p className="text-sm font-medium">
              {people.length} {people.length === 1 ? "person" : "people"}, {quantity(total, item.unit)} in total.{" "}
              {quantity(Math.round((item.available_quantity - total) * 1000) / 1000, item.unit)} will be left.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => (checking ? setChecking(false) : onClose())}>{checking ? "Go back" : "Cancel"}</Button>
            <Button type="submit" key={String(checking)} disabled={!valid || save.isPending}>
              {save.isPending ? "Saving..." : checking ? "Yes, give permanently" : "Continue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
