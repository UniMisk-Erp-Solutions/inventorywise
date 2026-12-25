import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Pool } from "../src/db.ts";
import { importRows, readRows } from "../src/import.ts";
import { testDatabase } from "./helpers.ts";

let db: Pool;
let folder: string;
beforeAll(async () => {
  db = await testDatabase();
  folder = await mkdtemp(path.join(tmpdir(), "inventory-import-"));
});
afterAll(async () => {
  await db.end();
  await rm(folder, { recursive: true, force: true });
});

const count = async (org: string) =>
  (await db.query("SELECT count(*) AS n FROM inventory_items WHERE org_id = $1", [org])).rows[0].n;

async function workbook(name: string, rows: unknown[][]) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Stock").addRows(rows);
  const file = path.join(folder, name);
  await book.xlsx.writeFile(file);
  return file;
}

it("imports a spreadsheet once, and reports skipped and rejected rows", async () => {
  const org = randomUUID();
  const file = await workbook("stock.xlsx", [
    ["Our stock register"],
    ["Item Name", "Quantity", "Category", "Person Requesting", "Date", "Project / Location", "Colour"],
    ["Exhibition panel", 40, "Panels", "Asha", new Date("2026-01-05T00:00:00Z"), "Expo", "white"],
    ["Sunmica strip", "25.5 m", "Laminate", "", "", "", ""],
    ["Cable", "1,200", "Electrical", "", "", "", ""],
    ["Exhibition panel", 40, "Panels", "Asha", "2026-01-05", "Expo", ""],
    ["Cable", 900, "Electrical", "", "", "", ""],
    ["", 5, "", "", "", "", ""],
    ["Lamp", "", "", "", "", "", ""],
    ["Drill", "about 3", "", "", "", "", ""],
    ["Tape", -2, "", "", "", "", ""],
  ]);
  const { rows, unmapped } = await readRows(file);
  expect(unmapped).toEqual(["Colour"]);

  expect((await importRows(db, org, "stock.xlsx", rows, { dryRun: true })).imported).toBe(3);
  expect(await count(org)).toBe(0);

  const first = await importRows(db, org, "stock.xlsx", rows);
  expect(first.imported).toBe(3);
  expect(first.skipped.map((r) => r.row)).toEqual([6]);
  expect(first.rejected.map((r) => r.row)).toEqual([7, 8, 9, 10, 11]);

  const { rows: saved } = await db.query(
    "SELECT name, unit, available_quantity, project, import_source FROM inventory_items WHERE org_id = $1 ORDER BY name", [org]);
  expect(saved).toMatchObject([
    { name: "Cable", unit: "piece", available_quantity: 1200 },
    { name: "Exhibition panel", available_quantity: 40, project: "Expo", import_source: { person_requesting: "Asha", date: "2026-01-05", row: 3 } },
    { name: "Sunmica strip", unit: "m", available_quantity: 25.5 },
  ]);

  const second = await importRows(db, org, "stock.xlsx", rows);
  expect(second.imported).toBe(0);
  expect(await count(org)).toBe(3);
});

it("does not duplicate rows when two imports run together", async () => {
  const org = randomUUID();
  const rows = [{ row: 2, values: { name: "Panel", quantity: 1 } }, { row: 3, values: { name: "Cable", quantity: 2 } }];
  const results = await Promise.all([1, 2, 3].map(() => importRows(db, org, "a.csv", rows)));
  expect(results.reduce((sum, r) => sum + r.imported, 0)).toBe(2);
  expect(await count(org)).toBe(2);
});

it("does not overwrite stock when the file's quantity changes", async () => {
  const org = randomUUID();
  await importRows(db, org, "a.csv", [{ row: 2, values: { name: "Panel", quantity: 10 } }]);
  const again = await importRows(db, org, "a.csv", [{ row: 2, values: { name: "Panel", quantity: 99 } }]);
  expect(again.skipped[0].reason).toContain("Record an adjustment");
  const { rows } = await db.query("SELECT available_quantity FROM inventory_items WHERE org_id = $1", [org]);
  expect(rows[0].available_quantity).toBe(10);
});

it("reads CSV and explains an unusable file", async () => {
  const good = path.join(folder, "good.csv");
  await writeFile(good, "Item,Qty,Unit\nCable,007,metre\n");
  expect((await readRows(good)).rows).toEqual([{ row: 2, values: { name: "Cable", quantity: "007", unit: "metre" } }]);
  const bad = path.join(folder, "bad.csv");
  await writeFile(bad, "a,b\n1,2\n");
  await expect(readRows(bad)).rejects.toThrow(/No heading row/);
});
