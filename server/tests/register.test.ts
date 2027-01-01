import { afterAll, beforeAll, expect, it } from "vitest";
import { testApi, type TestApi } from "./helpers.ts";

let api: TestApi;
beforeAll(async () => { api = await testApi(); });
afterAll(() => api.close());

it("saves a place, renames it with its items, and keeps one in use", async () => {
  const item = await api.item(2, { storage_location: "Rack 9" });
  expect((await api.post("admin", "/places", { old: "Rack 9", name: "Rack 10", type: "Rack" })).status).toBe(200);
  expect((await api.get("admin", `/items/${item.id}`)).data.storage_location).toBe("Rack 10");
  expect((await api.get("viewer", "/places")).data).toContainEqual(expect.objectContaining({ name: "Rack 10", type: "Rack", items: 1 }));
  expect((await api.get("viewer", "/location-changes")).data[0]).toMatchObject({ from_location: "Rack 9", to_location: "Rack 10" });
  expect((await api.post("admin", "/places/delete", { name: "Rack 10" })).status).toBe(409);
  expect((await api.post("staff", "/categories", { name: "Tools" })).status).toBe(403);
});

it("deletes an item for good, with its history", async () => {
  const fresh = await api.item(1);
  const used = await api.item(5);
  await api.post("admin", "/movements", { movement_type: "STOCK_IN", item_id: used.id, quantity: 1 });
  expect((await api.post("admin", `/items/${fresh.id}/delete`)).status).toBe(200);
  await api.post("admin", "/items/location", { item_ids: [used.id], to_location: "Bin", reason: "x", person_responsible: "A" });
  await api.post("admin", `/items/${used.id}/issue`, { quantity: 1, person_requesting: "Asha", reason: "Expo" });
  expect((await api.post("otherAdmin", `/items/${used.id}/delete`)).status).toBe(404);
  expect((await api.post("manager", `/items/${used.id}/delete`)).status).toBe(403);
  expect((await api.post("admin", `/items/${used.id}/delete`)).status).toBe(200);
  expect((await api.get("admin", `/items/${used.id}`)).status).toBe(404);
  expect((await api.get("admin", `/movements?item_id=${used.id}`)).data.total).toBe(0);
});

it("fixes stock from a count and records it", async () => {
  const item = await api.item(5);
  expect((await api.post("manager", "/counts", { lines: [{ item_id: item.id, counted: 3 }] })).status).toBe(403);
  expect((await api.post("admin", "/counts", { lines: [{ item_id: item.id, counted: 3 }] })).data).toEqual({ checked: 1, differences: 1 });
  expect(await api.available(item.id)).toBe(3);
  expect((await api.get("admin", "/counts")).data).toHaveLength(1);
});

it("sets one location for several items", async () => {
  const a = await api.item(2, { storage_location: "Old shelf" });
  const b = await api.item(1);
  const move = (who: "admin" | "manager") => api.post(who, "/items/location",
    { item_ids: [a.id, b.id], to_location: "Shelf 2", reason: "Tidying", person_responsible: "Asha" });
  expect((await move("manager")).status).toBe(403);
  expect((await move("admin")).data).toEqual({ moved: 2 });
  expect((await api.get("admin", `/items/${b.id}`)).data.storage_location).toBe("Shelf 2");
  expect((await move("admin")).data).toEqual({ moved: 0 });
});

it("keeps items inside a box, which move with it and stay when it is deleted", async () => {
  const box = await api.item(1, { name: "White box", storage_location: "F1" });
  const inside = await api.item(3, { name: "Screws", parent_id: box.id });
  expect(inside).toMatchObject({ parent_id: box.id, parent_name: "White box", storage_location: "F1" });
  expect((await api.get("admin", `/items/${box.id}`)).data.contents).toEqual([expect.objectContaining({ id: inside.id })]);
  const listed = async (query: string) => (await api.get("admin", `/items?${query}`)).data.rows.map((r: any) => [r.name, r.contents_count]);
  const main = await listed("top=1");
  expect(main).toContainEqual(["White box", 1]);
  expect(main.map(([name]: [string]) => name)).not.toContain("Screws");
  expect(await listed("search=Screws")).toEqual([["Screws", 0]]);
  expect((await api.post("admin", "/items", { name: "x", unit: "piece", parent_id: inside.id })).status).toBe(409);
  expect((await api.post("otherAdmin", "/items", { name: "x", unit: "piece", parent_id: box.id })).status).toBe(404);
  await api.post("admin", "/items/location", { item_ids: [box.id], to_location: "G1", reason: "x", person_responsible: "A" });
  expect((await api.get("admin", `/items/${inside.id}`)).data.storage_location).toBe("G1");
  await api.post("admin", "/places", { old: "G1", name: "G9" });
  expect((await api.get("admin", `/items/${inside.id}`)).data.storage_location).toBe("G9");
  expect((await api.post("admin", `/items/${box.id}/delete`)).status).toBe(200);
  expect((await api.get("admin", `/items/${inside.id}`)).data).toMatchObject({ parent_id: null, available_quantity: 3 });
});

it("saves several items together or not at all", async () => {
  const a = await api.item(5);
  const b = await api.item(1);
  const details = { person_requesting: "Asha", reason: "Expo" };
  const out = (quantity: number) => api.post("admin", "/bulk",
    { mode: "out", details, lines: [{ item_id: a.id, quantity: 2 }, { item_id: b.id, quantity }] });
  expect((await out(9)).status).toBe(409);
  expect(await api.available(a.id)).toBe(5);
  expect((await out(1)).status).toBe(201);
  expect([await api.available(a.id), await api.available(b.id)]).toEqual([3, 0]);
  expect((await api.post("staff", "/bulk", { mode: "in", lines: [{ item_id: a.id, quantity: 1 }] })).status).toBe(403);
});
