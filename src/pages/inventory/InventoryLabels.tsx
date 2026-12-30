import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { Card, Empty } from "@/components/inventory/design";
import { LabelSheet } from "@/components/inventory/LabelSheet";
import { DataState, Pager, quantity } from "@/components/inventory/shared";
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

  const number = (id: string, label: string, value: string, change: (value: string) => void) => (
    <div key={id} className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} inputMode="decimal" value={value} onChange={(e) => change(e.target.value)} />
    </div>
  );

  return (
    <div>
      <h1>Print labels</h1>
      <p className="sub">Choose items, pick the sticker sheet, then print. The bars are Code 128 and can be scanned.</p>
      <div className="filters">
        <input type="search" aria-label="Search items" placeholder="Search name or barcode" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <button type="button" className="btn" disabled={!rows.length} onClick={() => add(rows)}>Add all shown</button>
      </div>

      <div className="split">
        <div>
          <Card title="1. Choose items">
            <DataState query={query} empty={!rows.length} emptyMessage="No items found.">
              <div className="picklist">
                {rows.map((item) => (
                  <div key={item.id} className="row">
                    <div className="sgrow"><b>{item.name}</b><div className="muted">{item.barcode ?? "No barcode yet"}</div></div>
                    <button type="button" className="btn" aria-label={`Add ${item.name}`}
                      disabled={chosen.some((c) => c.item.id === item.id)} onClick={() => add([item])}>Add</button>
                  </div>
                ))}
              </div>
              <Pager page={page} pageSize={25} total={query.data?.total ?? 0} onPage={setPage} />
            </DataState>
          </Card>

          <Card title="3. Sticker sheet">
            <div className="pad">
              <select aria-label="Sticker sheet" value={preset < 0 ? "custom" : String(preset)} onChange={(e) => {
                const value = e.target.value;
                if (value !== "custom") { setSize({ ...asText(SHEETS[Number(value)]), right: sizes.right, down: sizes.down }); setStart("1"); }
              }}>
                {SHEETS.map((s, index) => <option key={index} value={String(index)}>{sheetName(s)}</option>)}
                <option value="custom">My own size</option>
              </select>
              <div className="fields">
                {SIZES.map(([key, label]) => number(`size-${key}`, label, sizes[key], (value) => setSize({ ...sizes, [key]: value })))}
                {number("size-start", "Start at sticker number", start, setStart)}
                <div className="field wide">
                  <label><input type="checkbox" checked={location} onChange={(e) => setLocation(e.target.checked)} /> Show the storage location</label>
                </div>
              </div>
              <p className="muted">Sizes are in millimetres. On a part-used sheet, count across, then down, to the first unused sticker.</p>
              {problem && <p role="alert" className="error">{problem}</p>}
              {badStart && <p role="alert" className="error">Start at a sticker from 1 to {perSheet(sheet)}.</p>}
              {thin.length > 0 && <p role="alert" className="error">
                The barcode of {thin[0].item.name}{thin.length > 1 && ` and ${thin.length - 1} more`} is long for this label and may not scan. Use a wider label.</p>}
            </div>
          </Card>
        </div>

        <div>
          <Card title="2. Labels to print">
            {!chosen.length && <Empty>Add items from the list.</Empty>}
            {chosen.length > 0 && (
              <div className="row">
                <button type="button" className="btn" onClick={() => setAll(STOCK)}>Match stock</button>
                <button type="button" className="btn" onClick={() => setAll(FILL)}>Fill the page</button>
                <button type="button" className="btn" onClick={() => setAll("1")}>1 each</button>
              </div>
            )}
            {missing.length > 0 && (
              <div className="row low">
                <div className="sgrow">{missing.length === 1 ? "1 item has" : `${missing.length} items have`} no barcode, so no label is printed.
                  {!can("items.manage") && " Ask an admin to create it."}</div>
                {can("items.manage") && <button type="button" className="btn" disabled={generate.isPending} onClick={createMissing}>
                  {generate.isPending ? "Creating..." : missing.length === 1 ? "Generate barcode" : `Generate ${Math.min(missing.length, BATCH)} barcodes`}</button>}
              </div>
            )}
            {chosen.map((c, index) => (
              <div key={c.item.id} className="row">
                <div className="sgrow">
                  <b>{c.item.name}</b>
                  <div className="muted">{c.item.barcode ?? "No barcode yet"}</div>
                  <div className="muted">{quantity(c.item.available_quantity, c.item.unit)} available</div>
                </div>
                <input style={{ width: 90 }} inputMode="numeric" maxLength={4} aria-label={`Copies of ${c.item.name}`} aria-invalid={isBad(c)}
                  value={c.copies === STOCK || c.copies === FILL ? String(copies[index]) : c.copies}
                  onChange={(e) => setChosen((list) => list.map((other) => (other.item.id === c.item.id ? { ...other, copies: e.target.value } : other)))} />
                <button type="button" className="btn" aria-label={`Remove ${c.item.name}`}
                  onClick={() => setChosen((list) => list.filter((other) => other.item.id !== c.item.id))}>Remove</button>
              </div>
            ))}
            {badCopies && <div className="pad"><p role="alert" className="error">Copies must be a whole number, 1 or more.</p></div>}
            {tooMany && <div className="pad"><p role="alert" className="error">Print at most {MOST_LABELS} labels at a time.</p></div>}
          </Card>

          <Card title={pages.length > 1 ? `Preview (page 1 of ${pages.length})` : "Preview"} extra={
            <button type="button" className="btn main" disabled={!ready} onClick={() => window.print()}>
              {ready ? `Print ${count} ${count === 1 ? "label" : "labels"}` : "Print labels"}
            </button>
          }>
            <div className="pad">
              {pages.length ? (
                <>
                  <div className="mx-auto overflow-hidden border border-border" style={{ width: `${210 * PREVIEW}mm`, height: `${297 * PREVIEW}mm` }}>
                    <div style={{ transform: `scale(${PREVIEW})`, transformOrigin: "0 0" }}><LabelSheet labels={pages[0]} sheet={sheet} location={location} outlines /></div>
                  </div>
                  <p className="muted">
                    In the print window choose paper size A4 and scale 100% (not "Fit to page"). Test on plain paper first and hold it against the sticker sheet.
                  </p>
                </>
              ) : <p className="muted">The first page appears here.</p>}
            </div>
          </Card>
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
