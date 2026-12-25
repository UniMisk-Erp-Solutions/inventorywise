import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import ExcelJS from "exceljs";
import { createPool, transaction, type Pool } from "./db.ts";
import { barcode as barcodeRule } from "./validation.ts";

/** Spreadsheet headings (lower case, letters and digits only) accepted for each field. */
const HEADINGS: Record<string, string[]> = {
  name: ["itemname", "item", "name", "material", "materialname", "product", "productname", "particulars"],
  barcode: ["barcode", "barcodenumber", "barcodeno", "barcodevalue", "ean", "upc"],
  quantity: ["quantity", "qty", "openingquantity", "openingqty", "stock", "availablequantity", "balance"],
  category: ["category", "type", "group"],
  description: ["description", "specification", "specifications", "specs", "details"],
  unit: ["unit", "uom", "units", "unitofmeasurement"],
  min_stock_level: ["minimumstock", "minstock", "minimumstocklevel", "minstocklevel", "reorderlevel"],
  storage_location: ["storagelocation", "location", "store", "rack", "godown", "warehouse"],
  project: ["project", "projectname", "projectlocation", "site", "department"],
  person_requesting: ["personrequesting", "requestedby", "person", "requester", "issuedto", "takenby"],
  date: ["date", "issuedate", "dateofissue", "requestdate", "dateofrequest"],
};

export interface SourceRow {
  row: number;
  values: Record<string, unknown>;
}
export interface ImportReport {
  imported: number;
  skipped: { row: number; reason: string }[];
  rejected: { row: number; reason: string }[];
  unmapped_columns: string[];
}

const normalise = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ");
const headingKey = (value: unknown) => normalise(value).toLowerCase().replace(/[^a-z0-9]/g, "");

function cellValue(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("result" in value) return cellValue(value.result as ExcelJS.CellValue);
    if ("richText" in value) return value.richText.map((part) => part.text).join("");
    if ("text" in value) return value.text;
    return "";
  }
  return value;
}

export async function readRows(file: string, sheetName?: string) {
  const workbook = new ExcelJS.Workbook();
  const extension = extname(file).toLowerCase();
  if (extension === ".xlsx") await workbook.xlsx.load(await readFile(file) as unknown as ExcelJS.Buffer);
  else if (extension === ".csv") await workbook.csv.readFile(file, { map: (value: string) => value });
  else throw new Error("Use an .xlsx or .csv file (save older .xls files as .xlsx first)");

  const sheet = sheetName ? workbook.getWorksheet(sheetName) : workbook.worksheets[0];
  if (!sheet) throw new Error(`Sheet not found. Available: ${workbook.worksheets.map((s) => s.name).join(", ")}`);

  // The heading row is the first one that names both an item and a quantity.
  let columns: Map<number, string> | undefined;
  let unmapped: string[] = [];
  const rows: SourceRow[] = [];
  sheet.eachRow((row, number) => {
    const cells = new Map<number, unknown>();
    row.eachCell((cell, column) => cells.set(column, cellValue(cell.value)));
    if (!columns) {
      const found = new Map<number, string>();
      const missed: string[] = [];
      for (const [column, value] of cells) {
        const field = Object.keys(HEADINGS).find((f) => HEADINGS[f].includes(headingKey(value)));
        if (field && ![...found.values()].includes(field)) found.set(column, field);
        else if (normalise(value)) missed.push(normalise(value));
      }
      const fields = [...found.values()];
      if (fields.includes("name") && fields.includes("quantity")) {
        columns = found;
        unmapped = missed;
      }
      return;
    }
    const values: Record<string, unknown> = {};
    for (const [column, field] of columns) values[field] = cells.get(column) ?? "";
    if (Object.values(values).some((value) => normalise(value))) rows.push({ row: number, values });
  });
  if (!columns) throw new Error("No heading row found. The file needs at least an item name and a quantity column.");
  return { rows, unmapped };
}

function parseQuantity(value: unknown): number | null {
  const text = normalise(value).replace(/,(?=\d{3}(\D|$))/g, "");
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return null;
  const number = Number(text);
  return number <= 99_999_999_999 ? number : null;
}

/** Splits "25 m" into quantity and unit when there is no separate unit column. */
function splitUnit(value: unknown) {
  const match = /^([\d.,]+)\s*([a-zA-Z]+)\.?$/.exec(normalise(value));
  return match ? { quantity: match[1], unit: match[2].toLowerCase() } : { quantity: value, unit: "" };
}

/**
 * Imports rows as items with opening quantities. A row is identified by its item,
 * category, specification, location, project, person and date, so running the same
 * file again skips what is already there and never changes stock.
 */
export async function importRows(db: Pool, orgId: string, source: string, rows: SourceRow[],
  { dryRun = false, unmapped = [] as string[] } = {}): Promise<ImportReport> {
  const report: ImportReport = { imported: 0, skipped: [], rejected: [], unmapped_columns: unmapped };
  const seen = new Map<string, { row: number; quantity: number }>();

  await transaction(db, async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`inventory-import:${orgId}`]);
    for (const { row, values } of rows) {
      const get = (field: string) => normalise(values[field]);
      const split = splitUnit(values.quantity);
      const quantity = parseQuantity(split.quantity);
      const minimum = get("min_stock_level") ? parseQuantity(values.min_stock_level) : 0;
      const reject = (reason: string) => report.rejected.push({ row, reason });

      if (!get("name")) { reject("Item name is missing"); continue; }
      if (!get("quantity")) { reject("Quantity is missing"); continue; }
      if (quantity === null) { reject(`Quantity "${get("quantity")}" is not a valid positive number`); continue; }
      if (minimum === null) { reject(`Minimum stock "${get("min_stock_level")}" is not a valid number`); continue; }

      const barcode = get("barcode") ? barcodeRule.safeParse(get("barcode")) : null;
      if (barcode && !barcode.success) { reject(`Barcode "${get("barcode")}" is not valid`); continue; }

      const identity = ["name", "category", "description", "storage_location", "project", "person_requesting", "date"]
        .map((field) => get(field).toLowerCase());
      const key = createHash("sha256").update(JSON.stringify(identity)).digest("hex");

      const earlier = seen.get(key);
      if (earlier) {
        if (earlier.quantity === quantity) {
          report.skipped.push({ row, reason: `Same as row ${earlier.row}` });
        } else {
          reject(`Same item as row ${earlier.row} but a different quantity (${quantity} and ${earlier.quantity})`);
        }
        continue;
      }
      seen.set(key, { row, quantity });

      if (barcode) {
        const { rows: [owner] } = await tx.query(
          "SELECT name FROM inventory_items WHERE org_id = $1 AND barcode = $2 AND import_key IS DISTINCT FROM $3",
          [orgId, barcode.data, key]);
        if (owner) { reject(`Barcode ${barcode.data} already belongs to "${owner.name}"`); continue; }
      }

      const original = { file: source, row, ...Object.fromEntries(Object.keys(values).map((f) => [f, get(f)])) };
      const inserted = await tx.query(
        `INSERT INTO inventory_items (org_id, name, category, description, unit, opening_quantity,
           min_stock_level, storage_location, project, import_key, import_source, barcode, created_by_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Spreadsheet import')
         ON CONFLICT (org_id, import_key) DO NOTHING RETURNING id`,
        [orgId, get("name"), get("category") || null, get("description") || null,
          get("unit") || split.unit || "piece", quantity, minimum, get("storage_location") || null,
          get("project") || null, key, JSON.stringify(original), barcode?.data ?? null]);
      if (inserted.rowCount) report.imported++;
      else {
        const { rows: [existing] } = await tx.query(
          "SELECT opening_quantity FROM inventory_items WHERE org_id = $1 AND import_key = $2", [orgId, key]);
        report.skipped.push({
          row,
          reason: existing.opening_quantity === quantity
            ? "Already imported"
            : `Already imported with quantity ${existing.opening_quantity}; the file now says ${quantity}. Record an adjustment if this is right.`,
        });
      }
    }
    if (dryRun) await tx.query("ROLLBACK");
  });
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { org: { type: "string" }, sheet: { type: "string" }, "dry-run": { type: "boolean", default: false } },
  });
  const file = positionals[0];
  if (!file || !/^[0-9a-f-]{36}$/i.test(values.org ?? "") || !process.env.DATABASE_URL) {
    console.error("Usage: DATABASE_URL=... npm run inventory:import -- <file.xlsx|file.csv> --org <organisation id> [--sheet name] [--dry-run]");
    process.exit(1);
  }
  const db = createPool(process.env.DATABASE_URL);
  try {
    const { rows, unmapped } = await readRows(file, values.sheet);
    const result = await importRows(db, values.org!, basename(file), rows, { dryRun: values["dry-run"], unmapped });
    console.log(`${values["dry-run"] ? "Dry run, nothing saved. " : ""}Imported: ${result.imported}, skipped: ${result.skipped.length}, rejected: ${result.rejected.length}`);
    for (const { row, reason } of result.skipped) console.log(`  skipped  row ${row}: ${reason}`);
    for (const { row, reason } of result.rejected) console.log(`  REJECTED row ${row}: ${reason} (needs manual correction)`);
    if (unmapped.length) console.log(`  Columns not imported: ${unmapped.join(", ")}`);
  } finally {
    await db.end();
  }
}
