import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { importRows } from "../src/import.ts";
import { testApi, type TestApi } from "./helpers.ts";

let api: TestApi;
beforeAll(async () => { api = await testApi(); });
afterAll(() => api.close());

let next = 8901000000000;
const code = () => String(next++);
const find = (who: string, barcode: string) => api.get(who, `/items/by-barcode?barcode=${encodeURIComponent(barcode)}`);
const putOut = (who: string, id: string, quantity: number, extra: object = {}) =>
  api.post(who, `/items/${id}/issue`, { quantity, person_requesting: "Asha", reason: "Expo", project: "Hall 3", ...extra });
const move = (who: string, id: string, to_location: string, extra: object = {}) =>
  api.post(who, `/items/${id}/location`, { to_location, person_responsible: "Ravi", reason: "Tidy up", ...extra });

describe("lookup", () => {
  it("finds an item with its latest activity", async () => {
    const barcode = code();
    const { id } = await api.item(10, { barcode, storage_location: "Rack 1" });
    await api.post("admin", "/movements", { item_id: id, movement_type: "STOCK_IN", quantity: 5 });
    const { status, data } = await find("admin", ` ${barcode} `);
    expect(status).toBe(200);
    expect(data.item).toMatchObject({ id, barcode, available_quantity: 15, storage_location: "Rack 1" });
    expect(data.last_movement).toMatchObject({ movement_type: "STOCK_IN", quantity: 5 });
  });

  it("answers null for an unknown barcode and creates nothing", async () => {
    const count = async () => (await api.db.query(
      `SELECT (SELECT count(*) FROM inventory_items) + (SELECT count(*) FROM inventory_movements)
        + (SELECT count(*) FROM inventory_requests) + (SELECT count(*) FROM inventory_audit_logs) AS n`)).rows[0].n;
    const before = await count();
    expect(await find("admin", code())).toMatchObject({ status: 200, data: { item: null } });
    expect(await count()).toBe(before);
  });

  it("rejects an empty or unreadable barcode", async () => {
    for (const bad of ["", "   ", "abc\u0007", "é", "x".repeat(101)]) expect((await find("admin", bad)).status).toBe(400);
    expect((await api.get("admin", "/items/by-barcode")).status).toBe(400);
  });

  it("keeps leading zeros, symbols and letter case apart", async () => {
    const { id } = await api.item(1, { barcode: "0012/A-b%?" });
    expect((await find("admin", "0012/A-b%?")).data.item.id).toBe(id);
    for (const other of ["12/A-b%?", "0012/a-b%?"]) expect((await find("admin", other)).data.item).toBeNull();
  });
});

describe("uniqueness", () => {
  it("allows a barcode once per organisation, archived items included", async () => {
    const barcode = code();
    const { id } = await api.item(1, { barcode });
    const again = () => api.post("admin", "/items", { name: "Copy", unit: "piece", barcode: `${barcode} ` });
    expect((await again()).data.error.code).toBe("barcode_in_use");
    await api.post("admin", `/items/${id}/archive`);
    expect((await again()).status).toBe(409);
    expect((await api.post("otherAdmin", "/items", { name: "Theirs", unit: "piece", barcode })).status).toBe(201);
  });

  it("creates one item when the same new barcode is saved many times at once", async () => {
    const barcode = code();
    const results = await Promise.all(Array.from({ length: 8 }, () =>
      api.post("admin", "/items", { name: "Panel", unit: "piece", barcode, opening_quantity: 5 })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.data.error?.code === "barcode_in_use")).toHaveLength(7);
    expect((await find("admin", barcode)).data.item.available_quantity).toBe(5);
  });

  it("lets an admin add a barcode to an existing item, but not a used one", async () => {
    const barcode = code();
    const first = await api.item(1);
    const second = await api.item(1);
    const set = (id: string, value: string | null) => api.call("admin", "PATCH", `/items/${id}`, { barcode: value });
    expect((await set(first.id, barcode)).data.barcode).toBe(barcode);
    expect((await set(second.id, barcode)).status).toBe(409);
    expect((await set(first.id, "")).data.barcode).toBeNull();
    expect((await api.item(1, { barcode: "" })).barcode).toBeNull();
  });

  it("imports barcodes and reports one that is already used", async () => {
    const org = randomUUID();
    const rows = [
      { row: 2, values: { name: "Panel", quantity: 1, barcode: "00123" } },
      { row: 3, values: { name: "Cable", quantity: 1, barcode: "00123" } },
    ];
    const first = await importRows(api.db, org, "a.csv", rows);
    expect(first.imported).toBe(1);
    expect(first.rejected[0].reason).toContain("already belongs");
    expect((await importRows(api.db, org, "a.csv", rows)).imported).toBe(0);
  });
});

describe("check out", () => {
  it("records request, approval and issue together", async () => {
    const { id } = await api.item(10);
    const { status, data } = await putOut("manager", id, 4, { movement_date: "2026-03-01" });
    expect(status).toBe(201);
    expect(data.request).toMatchObject({ status: "ISSUED", approved_by_name: "Manager", issued_quantity: 4 });
    expect(data.movement).toMatchObject({
      movement_type: "ISSUE", balance_after: 6, person_requesting: "Asha", project: "Hall 3", reason: "Expo", movement_date: "2026-03-01",
    });
    expect((await api.post("manager", `/requests/${data.request.id}/return`, { quantity: 4 })).data.request.status).toBe("CLOSED");
  });

  it("refuses more than is available and leaves nothing behind", async () => {
    const { id } = await api.item(3);
    expect((await putOut("admin", id, 4)).data.error.code).toBe("insufficient_stock");
    for (const quantity of [0, -1]) expect((await putOut("admin", id, quantity)).status).toBe(400);
    expect((await putOut("admin", id, 1, { person_requesting: " " })).status).toBe(400);
    expect((await api.get("admin", `/requests?item_id=${id}`)).data.total).toBe(0);
    expect(await api.available(id)).toBe(3);
  });

  it("offers requests that are already approved", async () => {
    const barcode = code();
    const { id } = await api.item(9, { barcode });
    const request = await api.request(id, 2);
    await api.request(id, 1, { approve: false });
    expect((await find("manager", barcode)).data.approved_requests.map((r: { id: string }) => r.id)).toEqual([request]);
  });
});

describe("change location", () => {
  it("keeps the old location in a permanent record", async () => {
    const { id } = await api.item(7, { storage_location: "Rack 1" });
    const { status, data } = await move("admin", id, "Hall 3", { change_date: "2026-03-02", notes: "n" });
    expect(status).toBe(201);
    expect(data.item).toMatchObject({ storage_location: "Hall 3", available_quantity: 7 });
    expect(data.location_change).toMatchObject({
      from_location: "Rack 1", to_location: "Hall 3", quantity: 7, person_responsible: "Ravi",
      reason: "Tidy up", change_date: "2026-03-02", created_by_name: "Admin",
    });
    await move("admin", id, "Rack 9");
    const detail = (await api.get("viewer", `/items/${id}`)).data;
    expect(detail.location_changes.map((c: { from_location: string }) => c.from_location)).toEqual(["Hall 3", "Rack 1"]);
    expect((await api.get("manager", "/reports/location-changes")).data).toContain("Rack 1,Hall 3,7");
  });

  it("cannot be done without a record", async () => {
    const { id } = await api.item(1, { storage_location: "Rack 1" });
    expect((await api.call("admin", "PATCH", `/items/${id}`, { storage_location: "X" })).status).toBe(400);
    expect((await move("admin", id, "Rack 1")).status).toBe(400);
    expect((await move("admin", id, "X", { reason: "" })).status).toBe(400);
    await expect(api.db.query("UPDATE inventory_items SET storage_location = 'X' WHERE id = $1", [id])).rejects.toThrow(/location change/);
    await move("admin", id, "Rack 2");
    await expect(api.db.query("DELETE FROM inventory_location_changes WHERE item_id = $1", [id])).rejects.toThrow(/permanent/);
  });
});

describe("double submission", () => {
  const five = <T>(run: () => Promise<T>) => Promise.all(Array.from({ length: 5 }, run));

  it("records each confirmed form once", async () => {
    const { id } = await api.item(10, { storage_location: "A" });
    const check = (results: { status: number; data: { error?: { code: string } } }[]) => {
      expect(results.filter((r) => r.status < 300)).toHaveLength(1);
      expect(results.filter((r) => r.data.error?.code === "already_recorded")).toHaveLength(4);
    };
    const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
    check(await five(() => api.post("admin", "/movements", { item_id: id, movement_type: "STOCK_IN", quantity: 5, operation_id: a })));
    expect(await api.available(id)).toBe(15);
    check(await five(() => putOut("admin", id, 2, { operation_id: b })));
    expect(await api.available(id)).toBe(13);
    check(await five(() => move("admin", id, "B", { operation_id: c })));
    expect((await api.get("admin", `/requests?item_id=${id}`)).data.total).toBe(1);

    const request = await api.request(id, 6);
    const [d, e] = [randomUUID(), randomUUID()];
    check(await five(() => api.post("admin", `/requests/${request}/issue`, { quantity: 2, operation_id: d })));
    expect(await api.available(id)).toBe(11);
    check(await five(() => api.post("admin", `/requests/${request}/return`, { quantity: 1, operation_id: e })));
    expect(await api.available(id)).toBe(12);
  });
});

describe("access", () => {
  it("follows the existing roles", async () => {
    const barcode = code();
    const { id } = await api.item(100, { barcode });
    const allowed = { lookup: ["admin", "manager", "staff", "viewer"], out: ["admin", "manager"], move: ["admin"], add: ["admin"], in: ["admin"] };
    for (const who of ["admin", "manager", "staff", "viewer"]) {
      const results = {
        lookup: await find(who, barcode), out: await putOut(who, id, 1), move: await move(who, id, `Place ${who}`),
        add: await api.post(who, "/items", { name: "N", unit: "piece", barcode: code() }),
        in: await api.post(who, "/movements", { item_id: id, movement_type: "STOCK_IN", quantity: 1 }),
      };
      for (const [action, { status }] of Object.entries(results)) {
        const ok = allowed[action as keyof typeof allowed].includes(who);
        expect(ok ? status < 300 : status === 403, `${who} ${action} ${status}`).toBe(true);
      }
    }
    expect((await find("staff", barcode)).data).toMatchObject({ last_movement: null, approved_requests: [] });
  });

  it("never crosses organisations", async () => {
    const barcode = code();
    const { id } = await api.item(5, { barcode });
    expect((await find("otherAdmin", barcode)).data).toEqual({ item: null });
    expect((await putOut("otherAdmin", id, 1)).status).toBe(404);
    expect((await move("otherAdmin", id, "X")).status).toBe(404);
    expect(await api.available(id)).toBe(5);
  });
});
