import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "@/components/inventory/design";
import { ConfirmDialog, DataState } from "@/components/inventory/shared";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NamedRow, useCategories, useInventoryAccess, useInventoryWrite, usePlaces } from "@/hooks/useInventory";

type Field = { key: "name" | "color" | "type" | "code" | "parent" | "capacity"; label: string; choices?: string[]; input?: string };
type Kind = "categories" | "places";

/** The add and edit form shared by categories and places. */
function NamedForm({ kind, title, fields, row, onClose }: { kind: Kind; title: string; fields: Field[]; row?: NamedRow; onClose: () => void }) {
  const save = useInventoryWrite("Saved");
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(
    fields.map((f) => [f.key, String(row?.[f.key] ?? (f.key === "color" ? "#15803d" : f.key === "type" ? "Room" : ""))])));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ path: `/${kind}`, body: { ...values, ...(row && { old: row.name }) } }, { onSuccess: onClose });
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Items that use this name follow a rename.</DialogDescription>
        </DialogHeader>
        <form className="sr" onSubmit={submit}>
          <div className="fields">
            {fields.map((f) => (
              <div key={f.key} className="field">
                <label htmlFor={`n-${f.key}`}>{f.label}</label>
                {f.choices ? (
                  <select id={`n-${f.key}`} value={values[f.key]} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}>
                    {f.key === "parent" && <option value="">Nothing</option>}
                    {f.choices.map((c) => <option key={c}>{c}</option>)}
                  </select>
                ) : (
                  <input id={`n-${f.key}`} type={f.input ?? "text"} required={f.key === "name"} value={values[f.key]}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
                )}
              </div>
            ))}
          </div>
          <div className="foot">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn main" disabled={save.isPending}>Save</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function useNamed(kind: Kind) {
  const { can } = useInventoryAccess();
  const [form, setForm] = useState<{ row?: NamedRow } | null>(null);
  const [deleting, setDeleting] = useState<NamedRow | null>(null);
  const remove = useInventoryWrite("Deleted");
  return {
    manage: can("items.manage"), form, setForm, setDeleting,
    confirm: (
      <ConfirmDialog open={!!deleting} title={`Delete ${deleting?.name}?`} action="Yes, delete" pending={remove.isPending} description="No item uses it."
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate({ path: `/${kind}/delete`, body: { name: deleting.name } }, { onSettled: () => setDeleting(null) })} />
    ),
  };
}

/** Opens the items list showing only what carries this name. */
const itemsOf = (filter: "category" | "location", name: string) => `/inventory/items?${filter}=${encodeURIComponent(name)}`;

const matching = (rows: NamedRow[] | undefined, find: string) =>
  (rows ?? []).filter((r) => r.name.toLowerCase().includes(find.trim().toLowerCase()));

export function Categories() {
  const query = useCategories();
  const [find, setFind] = useState("");
  const named = useNamed("categories");
  const rows = matching(query.data, find);
  return (
    <div>
      <h1>Categories</h1>
      <p className="sub">Group similar items.</p>
      <div className="filters"><input type="search" aria-label="Search categories" placeholder="Search categories" value={find} onChange={(e) => setFind(e.target.value)} /></div>
      <Card title="Categories" extra={named.manage && <button type="button" className="btn main" onClick={() => named.setForm({})}>Add category</button>}>
        <DataState query={query} empty={!rows.length} emptyMessage="No categories.">
          {rows.map((c) => (
            <div key={c.name} className="row">
              <span style={{ width: 14, height: 14, borderRadius: 4, background: c.color ?? "#15803d" }} />
              <div className="sgrow"><b>{c.name}</b><div className="muted">{c.items} items</div></div>
              {c.items > 0 && <Link className="btn" to={itemsOf("category", c.name)}>View items</Link>}
              {named.manage && (
                <>
                  <button type="button" className="btn" onClick={() => named.setForm({ row: c })}>Edit</button>
                  <button type="button" className="btn danger" disabled={c.items > 0} onClick={() => named.setDeleting(c)}>Delete</button>
                </>
              )}
            </div>
          ))}
        </DataState>
      </Card>
      {named.form && (
        <NamedForm kind="categories" title={named.form.row ? "Edit category" : "Add category"} row={named.form.row} onClose={() => named.setForm(null)}
          fields={[{ key: "name", label: "Name" }, { key: "color", label: "Colour", input: "color" }]} />
      )}
      {named.confirm}
    </div>
  );
}

export function Locations() {
  const query = usePlaces();
  const [find, setFind] = useState("");
  const named = useNamed("places");
  const rows = matching(query.data, find);
  return (
    <div>
      <h1>Locations</h1>
      <p className="sub">Warehouses, rooms, racks and shelves.</p>
      <div className="filters"><input type="search" aria-label="Search locations" placeholder="Search locations" value={find} onChange={(e) => setFind(e.target.value)} /></div>
      <Card title="Locations" extra={named.manage && <button type="button" className="btn main" onClick={() => named.setForm({})}>Add location</button>}>
        <DataState query={query} empty={!rows.length} emptyMessage="No locations.">
          <div className="scroll">
            <table>
              <thead><tr>{["Name", "Type", "Code", "Inside", "Capacity", "Items", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.name}>
                    <td>{l.items > 0 ? <Link className="font-bold underline" to={itemsOf("location", l.name)}>{l.name}</Link> : <b>{l.name}</b>}</td><td>{l.type ?? "Room"}</td><td>{l.code ?? "—"}</td><td>{l.parent ?? "—"}</td><td>{l.capacity ?? "—"}</td><td>{l.items}</td>
                    <td>
                        <div className="flex gap-1.5">
                          {l.items > 0 && <Link className="btn whitespace-nowrap" to={itemsOf("location", l.name)}>View items</Link>}
                          {named.manage && (
                            <>
                              <button type="button" className="btn" onClick={() => named.setForm({ row: l })}>Edit</button>
                              <button type="button" className="btn danger" disabled={l.items > 0} onClick={() => named.setDeleting(l)}>Delete</button>
                            </>
                          )}
                        </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DataState>
      </Card>
      {named.form && (
        <NamedForm kind="places" title={named.form.row ? "Edit location" : "Add location"} row={named.form.row} onClose={() => named.setForm(null)}
          fields={[
            { key: "name", label: "Name" }, { key: "type", label: "Type", choices: ["Warehouse", "Room", "Rack", "Shelf", "Box"] },
            { key: "code", label: "Code (optional)" },
            { key: "parent", label: "Inside (optional)", choices: (query.data ?? []).map((l) => l.name).filter((n) => n !== named.form?.row?.name) },
            { key: "capacity", label: "Capacity (optional)" },
          ]} />
      )}
      {named.confirm}
    </div>
  );
}
