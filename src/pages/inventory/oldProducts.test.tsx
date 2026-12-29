import { expect, it } from "vitest";
import { toOldProduct } from "@/lib/oldProducts";

it("takes the quantity, and the place holding the most", () => {
  expect(toOldProduct({
    id: "p1", name: "Cable", sku: null, barcode_value: "111", unit: "pcs", cost_price: 0, selling_price: 0, reorder_level: 3,
    categories: { name: "Electrical" }, default_location: { name: "Store" }, stock_current: [{ total_qty: 9 }],
    stock_by_location: [{ qty: 2, locations: { name: "Rack 1" } }, { qty: 7, locations: { name: "Rack 2" } }],
  })).toMatchObject({
    quantity: 9, unit: "piece", min_stock_level: 3, category: "Electrical", storage_location: "Rack 2",
    notes: "Was kept in several places: Rack 2 7, Rack 1 2",
  });
});

it("copes with a product that never had stock", () => {
  expect(toOldProduct({
    id: "p2", name: "New", sku: null, barcode_value: null, unit: null, cost_price: null, selling_price: null, reorder_level: null,
    categories: null, default_location: null, stock_current: null, stock_by_location: null,
  })).toMatchObject({ quantity: 0, storage_location: null, notes: null });
});
