import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/migrate.ts";
import { testApi, type TestApi } from "./helpers.ts";

let api: TestApi;
beforeAll(async () => { api = await testApi(); });
afterAll(() => api.close());

const move = (item_id: string, movement_type: string, quantity: number, extra: object = {}) =>
  api.post("admin", "/movements", { item_id, movement_type, quantity, reason: "test", ...extra });

describe("stock calculation", () => {
  it("applies every movement type to the opening quantity", async () => {
    const { id } = await api.item(100);
    await move(id, "STOCK_IN", 50);
    const request = await api.request(id, 30);
    await api.post("manager", `/requests/${request}/issue`, { quantity: 30 });
    await api.post("manager", `/requests/${request}/return`, { quantity: 10 });
    await move(id, "DAMAGED", 4);
    await move(id, "LOST", 1);
    await move(id, "ADJUSTMENT", -5);
    await move(id, "ADJUSTMENT", 2);

    const { data } = await api.get("admin", `/items/${id}`);
    expect(data.available_quantity).toBe(100 + 50 - 30 + 10 - 4 - 1 - 5 + 2);
    expect(data.totals).toEqual({ received: 50, issued: 30, returned: 10, damaged: 4, lost: 1, adjusted: -3 });

    const history = (await api.get("admin", `/movements?item_id=${id}`)).data;
    expect(history.total).toBe(7);
    expect(history.rows[0].balance_after).toBe(122);
  });

  it("handles decimal quantities exactly", async () => {
    const { id } = await api.item(0, { unit: "metre" });
    for (let i = 0; i < 3; i++) await move(id, "STOCK_IN", 0.1);
    expect(await api.available(id)).toBe(0.3);
    expect((await move(id, "LOST", 0.3)).status).toBe(201);
    expect(await api.available(id)).toBe(0);
  });

  it("records who received stock, from whom and when", async () => {
    const { id } = await api.item(0);
    const { status, data } = await move(id, "STOCK_IN", 5, { reference: "INV-7", movement_date: "2026-01-31" });
    expect(status).toBe(201);
    expect(data).toMatchObject({ reference: "INV-7", movement_date: "2026-01-31", created_by_name: "Admin", balance_after: 5 });
  });
});

describe("invalid quantities", () => {
  it.each(["STOCK_IN", "DAMAGED", "LOST"])("rejects zero and negative %s", async (type) => {
    const { id } = await api.item(10);
    for (const quantity of [0, -1, 1.2345, "5"]) {
      expect((await move(id, type, quantity as number)).status).toBe(400);
    }
    expect(await api.available(id)).toBe(10);
  });

  it.each(["DAMAGED", "LOST"])("rejects %s above available stock", async (type) => {
    const { id } = await api.item(3);
    const { status, data } = await move(id, type, 4);
    expect(status).toBe(409);
    expect(data.error.code).toBe("insufficient_stock");
    expect(await api.available(id)).toBe(3);
  });

  it("rejects a zero adjustment, one without a reason, and one that goes negative", async () => {
    const { id } = await api.item(3);
    expect((await move(id, "ADJUSTMENT", 0)).status).toBe(400);
    expect((await move(id, "ADJUSTMENT", 1, { reason: "" })).status).toBe(400);
    expect((await move(id, "ADJUSTMENT", -4)).status).toBe(409);
    expect(await api.available(id)).toBe(3);
  });

  it("takes a return only against stock that is out, and no more than that", async () => {
    const { id } = await api.item(10);
    expect((await move(id, "RETURN", 5)).status).toBe(400);
    const request = await api.request(id, 3);
    await api.post("manager", `/requests/${request}/issue`, { quantity: 3 });
    const back = (quantity: number) => api.post("manager", `/requests/${request}/return`, { quantity });
    for (const quantity of [0, -1]) expect((await back(quantity)).status).toBe(400);
    expect((await back(4)).data.error.code).toBe("over_issued");
    expect((await back(3)).status).toBe(200);
    expect((await back(1)).status).toBe(409);
    expect(await api.available(id)).toBe(10);
  });

  it("does not accept an issue without a request", async () => {
    const { id } = await api.item(3);
    expect((await move(id, "ISSUE", 1)).status).toBe(400);
  });
});

describe("history cannot be bypassed", () => {
  it("refuses a quantity in an item update", async () => {
    const { id } = await api.item(10);
    for (const field of ["available_quantity", "opening_quantity"]) {
      expect((await api.call("admin", "PATCH", `/items/${id}`, { [field]: 999 })).status).toBe(400);
    }
    expect(await api.available(id)).toBe(10);
  });

  it("is enforced by the database itself", async () => {
    const { id } = await api.item(10);
    await move(id, "STOCK_IN", 1);
    const run = (sql: string) => api.db.query(sql, [id]);
    await expect(run("UPDATE inventory_items SET available_quantity = 999 WHERE id = $1")).rejects.toThrow(/movement/);
    await expect(run("UPDATE inventory_items SET opening_quantity = 999 WHERE id = $1")).rejects.toThrow(/adjustment/);
    await expect(run("UPDATE inventory_movements SET quantity = 999 WHERE item_id = $1")).rejects.toThrow(/permanent/);
    await expect(run("DELETE FROM inventory_movements WHERE item_id = $1")).rejects.toThrow(/permanent/);
    await expect(run("DELETE FROM inventory_items WHERE id = $1")).rejects.toThrow();
    await expect(api.db.query("TRUNCATE inventory_movements")).rejects.toThrow(/permanent/);
    expect(await api.available(id)).toBe(11);
  });
});

describe("simultaneous changes", () => {
  it("never issues the same stock twice", async () => {
    const { id } = await api.item(5);
    const requests = await Promise.all(Array.from({ length: 12 }, () => api.request(id, 1)));
    const results = await Promise.all(requests.map((r) => api.post("manager", `/requests/${r}/issue`, { quantity: 1 })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(5);
    expect(results.filter((r) => r.data.error?.code === "insufficient_stock")).toHaveLength(7);
    expect(await api.available(id)).toBe(0);
    expect((await api.get("admin", `/movements?item_id=${id}&movement_type=ISSUE`)).data.total).toBe(5);
  });

  it("issues one request only once when submitted twice", async () => {
    const { id } = await api.item(50);
    const request = await api.request(id, 5);
    const results = await Promise.all(Array.from({ length: 6 }, () =>
      api.post("manager", `/requests/${request}/issue`, { quantity: 5 })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await api.available(id)).toBe(45);
  });

  it("loses no update when different movements arrive together", async () => {
    const { id } = await api.item(100);
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => move(id, i % 2 ? "STOCK_IN" : "LOST", 1 + (i % 2))));
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(await api.available(id)).toBe(100 + 20 - 10);
  });
});

it("applies each migration only once", async () => {
  expect(await migrate(api.db)).toEqual([]);
});
