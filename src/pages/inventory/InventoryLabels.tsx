import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Printer, Trash2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { LabelSheet } from "@/components/inventory/LabelSheet";
import { DataState, Field, PageHeader, Pager, Panel, quantity } from "@/components/inventory/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useInventoryAccess, useInventoryItem, useInventoryItems, useInventoryWrite } from "@/hooks/useInventory";
import type { InventoryItem } from "@/lib/inventoryApi";
import { barcodePath, barWidth, MOST_LABELS, perSheet, shareCopies, Sheet, SHEETS, sheetProblem, stockCopies, THINNEST_BAR } from "@/lib/labels";

/** The server creates at most this many barcodes in one go. */
const BATCH = 200;
const SAVED = "stock-register-label-sheet";
const PREVIEW = 0.5;
/** Prints only the labels, whatever else is on the page. */
const PRINT_CSS = `
@media screen { .label-print { display: none; } }
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  body > *:not(.label-print) { display: none !important; }
  .label-print { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .label-sheet:not(:last-child) { break-after: page; }
}`;

type SheetText = Record<keyof Sheet, string>;
const asText = (s: Sheet) => Object.fromEntries(Object.entries(s).map(([key, value]) => [key, String(value)])) as SheetText;
const asSheet = (text: SheetText) =>
  Object.fromEntries(Object.entries(text).map(([key, value]) => [key, value.trim() ? Number(value) : NaN])) as unknown as Sheet;
const sheetName = (s: Sheet) => `${perSheet(s)} per page (${s.width} × ${s.height} mm)`;

/** The sheet used last time on this computer. */
function savedSheet(): SheetText {
  const usual = asText(SHEETS[0]);
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED) ?? "{}");
    const text = Object.fromEntries(Object.keys(usual).map((key) => [key, String(saved[key] ?? "")])) as SheetText;
    return sheetProblem(asSheet(text)) ? usual : text;
  } catch {
    return usual;
  }
}

const SIZES: [keyof Sheet, string][] = [
  ["width", "Label width"], ["height", "Label height"], ["columns", "Labels across"], ["rows", "Labels down"],
  ["gapX", "Gap across"], ["gapY", "Gap down"], ["right", "Move right"], ["down", "Move down"],
];

/** Instead of a typed number: one for each piece in stock, or a share of what fills the page. */
const STOCK = "stock";
const FILL = "fill";
interface Chosen { item: InventoryItem; copies: string }
const typedCopies = (copies: string) => (/^\d{1,4}$/.test(copies.trim()) ? Number(copies) : 0);

export default function InventoryLabels() {
  const [params] = useSearchParams();
  const { can } = useInventoryAccess();
  const [picked, setChosen] = useState<Chosen[]>([]);
  const [sizes, setSizes] = useState(savedSheet);
  const [start, setStart] = useState("1");
  const [location, setLocation] = useState(true);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (typed === search) return;
    const timer = setTimeout(() => { setSearch(typed); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [typed, search]);
  const query = useInventoryItems({ search, page, page_size: 25 });
  const rows = query.data?.rows ?? [];
  const generate = useInventoryWrite<{ rows: InventoryItem[] }>("Barcodes created");

  const add = (items: InventoryItem[]) => setChosen((list) =>
    [...list, ...items.filter((item) => !list.some((c) => c.item.id === item.id)).map((item) => ({ item, copies: STOCK }))]);
  const setAll = (copies: string) => setChosen((list) => list.map((c) => ({ ...c, copies })));

  // Opened from an item: start with that item, once.
  const wanted = params.get("item") ?? "";
  const { data: opened } = useInventoryItem(wanted);
  const [added, setAdded] = useState("");
  useEffect(() => {
    if (!opened || added === opened.id) return;
    setAdded(opened.id);
    add([opened]);
  }, [opened, added]);

  // Stock may change while this page is open, for example through a scan.
  const chosen = useMemo(() => {
    const latest = new Map([...(query.data?.rows ?? []), ...(opened ? [opened] : [])].map((item) => [item.id, item]));
    return picked.map((c) => ({ ...c, item: latest.get(c.item.id) ?? c.item }));
  }, [picked, query.data, opened]);

  const sheet = asSheet(sizes);
  const problem = sheetProblem(sheet);
  const setSize = (next: SheetText) => {
    setSizes(next);
    if (sheetProblem(asSheet(next))) return;
    try { localStorage.setItem(SAVED, JSON.stringify(next)); } catch { /* Only a convenience. */ }
  };
  const preset = SHEETS.findIndex((s) => Object.entries(asText({ ...s, right: 0, down: 0 }))
    .every(([key, value]) => key === "right" || key === "down" || sizes[key as keyof Sheet] === value));

  const missing = chosen.filter((c) => !c.item.barcode);
  const isBad = ({ copies: n }: Chosen) => n !== STOCK && n !== FILL && !typedCopies(n);
  const badCopies = chosen.some(isBad);
  const first = Number(start);
  const badStart = !problem && !(Number.isInteger(first) && first >= 1 && first <= perSheet(sheet));
  // An item without a barcode takes no sticker.
  const copies = useMemo(() => {
    const now = asSheet(sizes);
    const usable = !sheetProblem(now) && !badStart;
    return shareCopies(chosen.map((c) => (!c.item.barcode ? 0 : c.copies === FILL ? null
      : c.copies === STOCK ? stockCopies(c.item.available_quantity, c.item.unit) : typedCopies(c.copies))),
      usable ? first - 1 : 0, usable ? perSheet(now) : 1);
  }, [chosen, sizes, first, badStart]);
  const count = copies.reduce((sum, n) => sum + n, 0);
  const tooMany = count > MOST_LABELS;
  const ready = count > 0 && !problem && !badCopies && !badStart && !tooMany;

  const pages = useMemo(() => {
    if (!ready) return [];
    const labels = [
      ...Array<null>(first - 1).fill(null),
      ...chosen.flatMap((c, i) => Array<InventoryItem>(copies[i]).fill(c.item)),
    ];
    const size = perSheet(asSheet(sizes));
    return Array.from({ length: Math.ceil(labels.length / size) }, (_, i) => labels.slice(i * size, (i + 1) * size));
  }, [ready, first, chosen, copies, sizes]);
  const thin = problem ? [] : chosen.filter(({ item }) =>
    item.barcode && barWidth(barcodePath(item.barcode).units, sheet.width) < THINNEST_BAR);

  const createMissing = () => generate.mutate(
    { path: "/items/barcodes", body: { item_ids: missing.slice(0, BATCH).map((c) => c.item.id) } },
    { onSuccess: ({ rows: saved }) => setChosen((list) => list.map((c) => ({ ...c, item: saved.find((s) => s.id === c.item.id) ?? c.item }))) },
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader icon={Printer} title="Print labels" description="Barcode stickers on A4 sheets">
        <Button className="gap-2" disabled={!ready} onClick={() => window.print()}>
          <Printer className="h-4 w-4" />{ready ? `Print ${count} ${count === 1 ? "label" : "labels"}` : "Print labels"}
        </Button>
      </PageHeader>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Panel title="1. Choose items">
            <div className="flex gap-3 p-4">
              <Input aria-label="Search items" placeholder="Search name or barcode..." value={typed} onChange={(e) => setTyped(e.target.value)} />
              <Button variant="outline" disabled={!rows.length} onClick={() => add(rows)}>Add all shown</Button>
            </div>
            <DataState query={query} empty={!rows.length} emptyMessage="No items found.">
              <ul className="max-h-80 divide-y divide-border overflow-y-auto border-t border-border text-sm">
                {rows.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.name}</p>
                      <p className="truncate font-mono text-xs text-muted-foreground">{item.barcode ?? "No barcode yet"}</p>
                    </div>
                    <Button size="sm" variant="ghost" className="gap-1" aria-label={`Add ${item.name}`}
                      disabled={chosen.some((c) => c.item.id === item.id)} onClick={() => add([item])}><Plus className="h-4 w-4" />Add</Button>
                  </li>
                ))}
              </ul>
              <Pager page={page} pageSize={25} total={query.data?.total ?? 0} onPage={setPage} />
            </DataState>
          </Panel>

          <Panel title="2. Labels to print">
            {!chosen.length && <p className="p-6 text-sm text-muted-foreground">Add items from the list above.</p>}
            {chosen.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 text-sm">
                <span className="text-muted-foreground">Number of stickers for each item</span>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setAll(STOCK)}>Match stock</Button>
                  <Button size="sm" variant="outline" onClick={() => setAll(FILL)}>Fill the page</Button>
                  <Button size="sm" variant="outline" onClick={() => setAll("1")}>1 each</Button>
                </div>
              </div>
            )}
            {missing.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/50 px-4 py-3 text-sm">
                <span>{missing.length === 1 ? "1 item has" : `${missing.length} items have`} no barcode, so no label is printed.
                  {!can("items.manage") && " Ask an admin to create it."}</span>
                {can("items.manage") && <Button size="sm" disabled={generate.isPending} onClick={createMissing}>
                  {generate.isPending ? "Creating..." : missing.length === 1 ? "Generate barcode" : `Generate ${Math.min(missing.length, BATCH)} barcodes`}</Button>}
              </div>
            )}
            <ul className="divide-y divide-border text-sm">
              {chosen.map((c, index) => (
                <li key={c.item.id} className="flex items-center gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.item.name}</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">{c.item.barcode ?? "No barcode yet"}</p>
                    <p className="text-xs text-muted-foreground">{quantity(c.item.available_quantity, c.item.unit)} available</p>
                  </div>
                  <Input className="w-20" inputMode="numeric" maxLength={4} aria-label={`Copies of ${c.item.name}`} aria-invalid={isBad(c)}
                    value={c.copies === STOCK || c.copies === FILL ? String(copies[index]) : c.copies}
                    onChange={(e) => setChosen((list) => list.map((other) => (other.item.id === c.item.id ? { ...other, copies: e.target.value } : other)))} />
                  <Button size="iconSm" variant="ghost" aria-label={`Remove ${c.item.name}`}
                    onClick={() => setChosen((list) => list.filter((other) => other.item.id !== c.item.id))}><Trash2 className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
            {badCopies && <p role="alert" className="px-4 pb-4 text-sm text-destructive">Copies must be a whole number, 1 or more.</p>}
            {tooMany && <p role="alert" className="px-4 pb-4 text-sm text-destructive">Print at most {MOST_LABELS} labels at a time.</p>}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="3. Label size">
            <div className="space-y-4 p-4">
              <Select value={preset < 0 ? "custom" : String(preset)} onValueChange={(value) => {
                if (value !== "custom") { setSize({ ...asText(SHEETS[Number(value)]), right: sizes.right, down: sizes.down }); setStart("1"); }
              }}>
                <SelectTrigger aria-label="Sticker sheet"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SHEETS.map((s, index) => <SelectItem key={index} value={String(index)}>{sheetName(s)}</SelectItem>)}
                  <SelectItem value="custom">My own size</SelectItem>
                </SelectContent>
              </Select>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {SIZES.map(([key, label]) => <Field key={key} label={label} value={sizes[key]} onChange={(value) => setSize({ ...sizes, [key]: value })} />)}
              </div>
              <p className="text-xs text-muted-foreground">Sizes are in millimetres.</p>
              <Field label="Start at sticker number" value={start} onChange={setStart} hint="On a part-used sheet, count across, then down, to the first unused sticker." />
              <div className="flex items-center gap-2">
                <Checkbox id="label-location" checked={location} onCheckedChange={(checked) => setLocation(checked === true)} />
                <Label htmlFor="label-location">Show the storage location</Label>
              </div>
              {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
              {badStart && <p role="alert" className="text-sm text-destructive">Start at a sticker from 1 to {perSheet(sheet)}.</p>}
              {thin.length > 0 && <p role="alert" className="text-sm text-warning">
                The barcode of {thin[0].item.name}{thin.length > 1 && ` and ${thin.length - 1} more`} is long for this label and may not scan. Use a wider label.</p>}
            </div>
          </Panel>

          <Panel title={pages.length > 1 ? `Preview (page 1 of ${pages.length})` : "Preview"}>
            {pages.length ? (
              <div className="space-y-3 p-4">
                <div className="mx-auto overflow-hidden border border-border" style={{ width: `${210 * PREVIEW}mm`, height: `${297 * PREVIEW}mm` }}>
                  <div style={{ transform: `scale(${PREVIEW})`, transformOrigin: "0 0" }}><LabelSheet labels={pages[0]} sheet={sheet} location={location} outlines /></div>
                </div>
                <p className="text-sm text-muted-foreground">
                  In the print window choose paper size A4 and scale 100% (not "Fit to page"). Test on plain paper first and hold it against the sticker sheet.
                </p>
              </div>
            ) : <p className="p-6 text-sm text-muted-foreground">The first page appears here.</p>}
          </Panel>
        </div>
      </div>

      {pages.length > 0 && createPortal(
        <div className="label-print">
          <style>{PRINT_CSS}</style>
          {pages.map((labels, index) => <LabelSheet key={index} labels={labels} sheet={sheet} location={location} />)}
        </div>, document.body)}
    </div>
  );
}
