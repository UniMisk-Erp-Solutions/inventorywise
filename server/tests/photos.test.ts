import { afterAll, beforeAll, expect, it } from "vitest";
import { testApi, type TestApi } from "./helpers.ts";

const stored = new Map<string, Buffer>();
let down = false;
let api: TestApi;
beforeAll(async () => {
  api = await testApi({
    async put(key, data) { if (down) throw new Error("storage down"); stored.set(key, data); },
    async get(key) { return stored.get(key)!; },
  });
});
afterAll(() => api.close());

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("stored photo")]).toString("base64");

it("keeps the photo in storage and only its key in the database", async () => {
  const item = await api.item(1, { image: JPEG });
  const { rows } = await api.db.query("SELECT data, object_key FROM inventory_item_images WHERE item_id = $1", [item.id]);
  expect(rows[0].data).toBeNull();
  expect(rows[0].object_key).toMatch(/^inventory\/[0-9a-f-]{36}\/[0-9a-f]{64}\.jpeg$/);
  expect(stored.has(rows[0].object_key)).toBe(true);
  expect(await api.get("viewer", `/items/${item.id}/image`)).toMatchObject({ status: 200, data: expect.stringContaining("stored photo") });
  expect((await api.get("otherAdmin", `/items/${item.id}/image`)).status).toBe(404);
});

it("saves no item when the storage refuses its photo", async () => {
  down = true;
  const before = await api.db.query("SELECT count(*) FROM inventory_items");
  expect((await api.post("admin", "/items", { name: "Lost photo", unit: "piece", image: JPEG })).status).toBe(500);
  expect((await api.db.query("SELECT count(*) FROM inventory_items")).rows).toEqual(before.rows);
  down = false;
});
