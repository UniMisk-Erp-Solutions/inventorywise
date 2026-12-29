import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ORG_A, ORG_B, testApi, type TestApi } from "./helpers.ts";

let api: TestApi;
beforeAll(async () => { api = await testApi(); });
afterAll(() => api.close());

describe("requests", () => {
  it("does not change stock when created or approved", async () => {
    const { id } = await api.item(10);
    const { status, data } = await api.post("staff", "/requests",
      { item_id: id, requested_quantity: 4, person_requesting: "Asha", required_date: "2026-02-01" });
    expect(status).toBe(201);
    expect(data).toMatchObject({ status: "PENDING", requested_by_name: "Staff", required_date: "2026-02-01" });
    await api.post("manager", `/requests/${data.id}/approve`);
    expect(await api.available(id)).toBe(10);
  });

  it("supports partial approval and partial issue", async () => {
    const { id } = await api.item(10);
    const request = await api.request(id, 8, { approve: false });
    expect((await api.post("manager", `/requests/${request}/approve`, { approved_quantity: 9 })).status).toBe(400);
    const approved = await api.post("manager", `/requests/${request}/approve`, { approved_quantity: 6, approval_notes: "six only" });
    expect(approved.data).toMatchObject({ status: "APPROVED", approved_quantity: 6, approved_by_name: "Manager", approval_notes: "six only" });

    expect((await api.post("manager", `/requests/${request}/issue`, { quantity: 7 })).data.error.code).toBe("over_approved");
    expect((await api.post("manager", `/requests/${request}/issue`, { quantity: 2 })).data.request.status).toBe("PARTIALLY_ISSUED");
    const last = await api.post("manager", `/requests/${request}/issue`, { quantity: 4 });
    expect(last.data.request.status).toBe("ISSUED");
    expect(last.data.movement).toMatchObject({ movement_type: "ISSUE", person_requesting: "Asha", project: "Expo", request_id: request });
    expect(await api.available(id)).toBe(4);
  });

  it("closes when everything is returned, and never takes back more than was issued", async () => {
    const { id } = await api.item(10);
    const request = await api.request(id, 5);
    await api.post("manager", `/requests/${request}/issue`, { quantity: 5 });
    await api.post("manager", `/requests/${request}/return`, { quantity: 2 });
    expect((await api.post("manager", `/requests/${request}/return`, { quantity: 4 })).data.error.code).toBe("over_issued");
    expect((await api.post("manager", `/requests/${request}/return`, { quantity: 3 })).data.request.status).toBe("CLOSED");
    expect(await api.available(id)).toBe(10);
  });

  it("does not issue pending, rejected or cancelled requests", async () => {
    const { id } = await api.item(10);
    const pending = await api.request(id, 1, { approve: false });
    const rejected = await api.request(id, 1, { approve: false });
    const cancelled = await api.request(id, 1, { approve: false });
    expect((await api.post("manager", `/requests/${rejected}/reject`, { approval_notes: "no" })).data.status).toBe("REJECTED");
    expect((await api.post("staff", `/requests/${cancelled}/cancel`)).data.status).toBe("CANCELLED");
    for (const request of [pending, rejected, cancelled]) {
      expect((await api.post("manager", `/requests/${request}/issue`, { quantity: 1 })).status).toBe(409);
    }
    expect((await api.post("manager", `/requests/${rejected}/approve`)).status).toBe(409);
    expect(await api.available(id)).toBe(10);
  });

  it("leaves the request unchanged when stock runs out", async () => {
    const { id } = await api.item(1);
    const request = await api.request(id, 3);
    expect((await api.post("manager", `/requests/${request}/issue`, { quantity: 3 })).data.error.code).toBe("insufficient_stock");
    const { data } = await api.get("manager", `/requests?item_id=${id}`);
    expect(data.rows[0]).toMatchObject({ status: "APPROVED", issued_quantity: 0 });
  });
});

describe("items", () => {
  it("searches and filters by category, location and stock status", async () => {
    const tag = "Sunmica_strip";
    await api.item(0, { name: `${tag} red`, category: "Laminate", storage_location: "Rack 1" });
    await api.item(2, { name: `${tag} blue`, category: "Laminate", storage_location: "Rack 2", min_stock_level: 5 });
    await api.item(9, { name: `${tag} green`, category: "Other", storage_location: "Rack 2", min_stock_level: 5 });
    const names = async (query: string) =>
      (await api.get("viewer", `/items?search=${tag}&${query}`)).data.rows.map((r: { name: string }) => r.name.split(" ")[1]);
    expect(await names("")).toEqual(["blue", "green", "red"]);
    expect(await names("category=Laminate")).toEqual(["blue", "red"]);
    expect(await names("location=Rack%202")).toEqual(["blue", "green"]);
    expect(await names("stock_status=OUT_OF_STOCK")).toEqual(["red"]);
    expect(await names("stock_status=LOW_STOCK")).toEqual(["blue"]);
    expect((await api.get("viewer", "/items?search=Sunmica%25strip")).data.total).toBe(0);
  });

  it("archives without losing history, and only when no request is open", async () => {
    const { id } = await api.item(5);
    const request = await api.request(id, 2);
    expect((await api.post("admin", `/items/${id}/archive`)).data.error.code).toBe("open_requests");
    await api.post("manager", `/requests/${request}/issue`, { quantity: 2 });
    expect((await api.post("admin", `/items/${id}/archive`)).data.status).toBe("ARCHIVED");
    expect((await api.post("admin", "/movements", { item_id: id, movement_type: "STOCK_IN", quantity: 1 })).data.error.code).toBe("item_archived");
    expect((await api.post("manager", `/requests/${request}/return`, { quantity: 2 })).status).toBe(200);
    expect((await api.get("admin", `/movements?item_id=${id}`)).data.total).toBe(2);
  });

  it("locks the unit once stock has moved", async () => {
    const { id } = await api.item(5);
    expect((await api.call("admin", "PATCH", `/items/${id}`, { unit: "box" })).data.unit).toBe("box");
    await api.post("admin", "/movements", { item_id: id, movement_type: "STOCK_IN", quantity: 1 });
    expect((await api.call("admin", "PATCH", `/items/${id}`, { unit: "kg" })).data.error.code).toBe("unit_in_use");
  });
});

describe("roles", () => {
  // who may do what; every combination is tried against the API
  const allowed: Record<string, string[]> = {
    "create item": ["admin"], "edit item": ["admin"], "archive item": ["admin"],
    STOCK_IN: ["admin"], DAMAGED: ["admin"], LOST: ["admin"], ADJUSTMENT: ["admin"],
    RETURN: ["admin", "manager"], approve: ["admin", "manager"], reject: ["admin", "manager"],
    issue: ["admin", "manager"], "create request": ["admin", "manager", "staff"],
    "view items": ["admin", "manager", "staff", "viewer"], "view movements": ["admin", "manager", "viewer"],
    "view report": ["admin", "manager"],
  };
  const roles = ["admin", "manager", "staff", "viewer"];

  it.each(Object.keys(allowed))("%s", async (action) => {
    for (const who of roles) {
      const { id } = await api.item(10);
      const movement = (movement_type: string) =>
        api.post(who, "/movements", { item_id: id, movement_type, quantity: 1, reason: "x" });
      const pending = () => api.request(id, 1, { approve: false });
      const actions: Record<string, () => Promise<{ status: number }>> = {
        "create item": () => api.post(who, "/items", { name: "New", unit: "box" }),
        "edit item": () => api.call(who, "PATCH", `/items/${id}`, { name: "Renamed" }),
        "archive item": () => api.post(who, `/items/${id}/archive`),
        RETURN: async () => {
          const request = await api.request(id, 1);
          await api.post("admin", `/requests/${request}/issue`, { quantity: 1 });
          return api.post(who, `/requests/${request}/return`, { quantity: 1 });
        },
        approve: async () => api.post(who, `/requests/${await pending()}/approve`),
        reject: async () => api.post(who, `/requests/${await pending()}/reject`),
        issue: async () => api.post(who, `/requests/${await api.request(id, 1)}/issue`, { quantity: 1 }),
        "create request": () => api.post(who, "/requests", { item_id: id, requested_quantity: 1, person_requesting: "A" }),
        "view items": () => api.get(who, `/items/${id}`),
        "view movements": () => api.get(who, "/movements"),
        "view report": () => api.get(who, "/reports/stock"),
      };
      const { status } = await (actions[action] ?? (() => movement(action)))();
      if (allowed[action].includes(who)) expect(status, `${who} ${action}`).toBeLessThan(300);
      else expect(status, `${who} ${action}`).toBe(403);
    }
  });

  it("shows staff only their own requests", async () => {
    const { id } = await api.item(10);
    const request = await api.request(id, 1, { approve: false });
    expect((await api.get("otherStaff", `/requests?item_id=${id}`)).data.total).toBe(0);
    expect((await api.get("otherStaff", `/items/${id}`)).data).toMatchObject({ requests: [], usage: [] });
    expect((await api.post("otherStaff", `/requests/${request}/cancel`)).status).toBe(404);
    expect((await api.get("staff", `/requests?item_id=${id}`)).data.total).toBe(1);
    expect((await api.get("viewer", `/requests?item_id=${id}`)).data.total).toBe(1);
  });

  it("gives an unknown role nothing", async () => {
    expect((await api.call("nobody", "GET", "/items")).status).toBe(403);
    expect((await api.call(null, "GET", "/items")).status).toBe(401);
  });
});

describe("organisation isolation", () => {
  it("hides one organisation's data from another", async () => {
    const { id } = await api.item(10, { name: "Secret panel" });
    const request = await api.request(id, 1);
    const other = "otherAdmin";
    expect((await api.get(other, `/items/${id}`)).status).toBe(404);
    expect((await api.get(other, "/items?search=Secret")).data.total).toBe(0);
    expect((await api.get(other, "/movements")).data.total).toBe(0);
    expect((await api.get(other, "/requests")).data.total).toBe(0);
    expect((await api.get(other, "/dashboard")).data.total_items).toBe(0);
    expect((await api.get(other, "/reports/stock")).data).not.toContain("Secret");
    expect((await api.call(other, "PATCH", `/items/${id}`, { name: "x" })).status).toBe(404);
    expect((await api.post(other, "/movements", { item_id: id, movement_type: "STOCK_IN", quantity: 1 })).status).toBe(404);
    expect((await api.post(other, "/requests", { item_id: id, requested_quantity: 1, person_requesting: "A" })).status).toBe(404);
    for (const action of ["issue", "return"]) {
      expect((await api.post(other, `/requests/${request}/${action}`, { quantity: 1 })).status).toBe(404);
    }
    expect(await api.available(id)).toBe(10);
  });

  it("refuses an organisation the user does not belong to", async () => {
    expect((await api.call("admin", "GET", "/items", undefined, ORG_B)).status).toBe(403);
    expect((await api.call("otherAdmin", "GET", "/items", undefined, ORG_A)).status).toBe(403);
    expect((await api.call("admin", "GET", "/items", undefined, "not-an-id")).status).toBe(400);
  });
});

describe("dashboard and reports", () => {
  it("totals availability per unit and counts stock states", async () => {
    await api.item(0, { unit: "metre" }, "otherAdmin");
    await api.item(2, { unit: "metre", min_stock_level: 2 }, "otherAdmin");
    await api.item(7, { unit: "piece" }, "otherAdmin");
    expect((await api.get("otherAdmin", "/dashboard")).data).toMatchObject({
      total_items: 3, low_stock: 1, out_of_stock: 1, pending_requests: 0,
      available_by_unit: [{ unit: "piece", quantity: 7 }, { unit: "metre", quantity: 2 }],
    });
  });

  it("exports CSV with formulas made harmless", async () => {
    await api.item(1, { name: '=HYPERLINK("x")', category: "a,b" });
    const { status, data } = await api.get("manager", "/reports/stock");
    expect(status).toBe(200);
    expect(data).toContain(`"'=HYPERLINK(""x"")","a,b"`);
    for (const name of ["movements", "requests", "low-stock"]) {
      expect((await api.get("manager", `/reports/${name}?from=2026-01-01&to=2026-12-31`)).status).toBe(200);
    }
    expect((await api.get("manager", "/reports/constructor")).status).toBe(404);
  });
});
