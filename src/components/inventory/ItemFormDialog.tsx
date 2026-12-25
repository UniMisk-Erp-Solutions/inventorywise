import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { ImageField } from "./ItemImage";
import { Field, ignoreEnter, isQuantity } from "./shared";

const UNITS = ["piece", "box", "metre", "kg", "litre", "set", "roll", "sheet"];

/** Mount this only while it is open, so the form starts fresh each time. */
export function ItemFormDialog({ item, barcode, onClose, onSaved }: {
  item?: InventoryItem; barcode?: string; onClose: () => void; onSaved?: (item: InventoryItem) => void;
}) {
  const [form, setForm] = useState({
    name: item?.name ?? "", category: item?.category ?? "", description: item?.description ?? "",
    unit: item?.unit ?? "piece", min_stock_level: String(item?.min_stock_level ?? 0),
    project: item?.project ?? "", barcode: item?.barcode ?? barcode ?? "", notes: item?.notes ?? "",
  });
  const [location, setLocation] = useState("");
  const [image, setImage] = useState<string | null>();
  const [readingImage, setReadingImage] = useState(false);
  const [opening, setOpening] = useState("0");
  const save = useInventoryWrite<InventoryItem>(item ? "Item updated" : "Item added");
  const set = (field: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [field]: value }));
  const zeroOrMore = (value: string) => isQuantity(value) || Number(value || NaN) === 0;
  const valid = form.name.trim() && form.unit.trim() && zeroOrMore(form.min_stock_level) && (item || zeroOrMore(opening));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = { ...form, min_stock_level: Number(form.min_stock_level),
      // The server wants only the part of the data URL after the comma.
      ...(image === undefined ? {} : { image: image && image.slice(image.indexOf(",") + 1) }) };
    save.mutate(
      item
        ? { method: "PATCH", path: `/items/${item.id}`, body }
        : { path: "/items", body: { ...body, opening_quantity: Number(opening), storage_location: location } },
      { onSuccess: (saved) => { onSaved?.(saved); onClose(); } },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{item ? "Edit item" : "Add item"}</DialogTitle>
          <DialogDescription>
            {item ? "Stock and location have their own actions, so that each change is recorded." : "Later stock changes are recorded as movements."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} onKeyDown={ignoreEnter} className="space-y-4">
          <Field label="Barcode" data-scan="barcode" value={form.barcode} onChange={set("barcode")} hint="Scan, type or paste it. If there is none, leave it empty and generate one after saving." />
          <Field label="Item name" required value={form.name} onChange={set("name")} />
          <ImageField item={item} value={image} onChange={setImage} onBusy={setReadingImage} />
          <Field label="Description / specification" multiline value={form.description} onChange={set("description")} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" value={form.category} onChange={set("category")} />
            <Field label="Unit" required list="inventory-units" value={form.unit} onChange={set("unit")} />
            {!item && <Field label="Opening quantity" required inputMode="decimal" value={opening} onChange={setOpening} />}
            <Field label="Minimum stock level" required inputMode="decimal" value={form.min_stock_level} onChange={set("min_stock_level")} />
            {!item && <Field label="Storage location" value={location} onChange={setLocation} />}
            <Field label="Project" value={form.project} onChange={set("project")} />
          </div>
          <Field label="Notes" multiline value={form.notes} onChange={set("notes")} />
          <datalist id="inventory-units">{UNITS.map((unit) => <option key={unit} value={unit} />)}</datalist>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!valid || readingImage || save.isPending}>{save.isPending ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
