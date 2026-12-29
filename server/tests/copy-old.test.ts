import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { testApi } from "./helpers.ts";

let api: Awaited<ReturnType<typeof testApi>>;
beforeAll(async () => { api = await testApi(); });
afterAll(async () => { await api.db.end(); });

const product = (over: object = {}) => ({
  source_id: randomUUID(), name: "Cable", sku: "CB-1", barcode: "111", category: "Electrical", unit: "piece",
  quantity: 7, min_stock_level: 2, storage_location: "Rack 1", cost_price: 10, selling_price: 0, notes: null, ...over,
});

it("copies old products once, keeping stock, place, price and barcode", async () => {
  const products = [product(), product({ name: "Plug" }), product({ name: "Broken", barcode: null, quantity: -1 })];
  const first = await api.post("admin", "/items/import", { products });
  expect(first.status).toBe(200);
  expect(first.data).toMatchObject({ imported: 2, skipped: 0, rejected: ["Broken: the old quantity is below zero"], without_barcode: ["Plug (111)"] });
  const again = await api.post("admin", "/items/import", { products: products.slice(0, 2) });
  expect(again.data).toMatchObject({ imported: 0, skipped: 2 });

  const items = (await api.get("admin", "/items")).data.rows;
  expect(items).toHaveLength(2);
  expect(items[0]).toMatchObject({ name: "Cable", available_quantity: 7, barcode: "111", storage_location: "Rack 1", category: "Electrical" });
  expect(items[0].notes).toBe("SKU: CB-1\nCost price: 10");
  expect(items[1]).toMatchObject({ barcode: null });
  expect(items[1].notes).toContain("Old barcode: 111");
});

it("lets only people who manage items copy", async () => {
  for (const who of ["manager", "staff", "viewer"]) {
    expect((await api.post(who, "/items/import", { products: [product()] })).status).toBe(403);
  }
});
