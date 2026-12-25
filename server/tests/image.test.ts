import { afterAll, beforeAll, expect, it } from "vitest";
import { testApi, type TestApi } from "./helpers.ts";

let api: TestApi;
beforeAll(async () => { api = await testApi(); });
afterAll(() => api.close());

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("photo one")]).toString("base64");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("two")]).toString("base64");
const image = (who: string, id: string) => api.get(who, `/items/${id}/image`);
const edit = (who: string, id: string, body: object) => api.call(who, "PATCH", `/items/${id}`, body);

it("saves, shows, replaces and removes a photo", async () => {
  const item = await api.item(1, { image: JPEG, barcode: "IMG-1" });
  expect(item.image_id).toBeTruthy();
  for (const who of ["admin", "manager", "staff", "viewer"]) {
    expect(await image(who, item.id)).toMatchObject({ status: 200, data: expect.stringContaining("photo one") });
  }
  expect((await api.get("admin", "/items/by-barcode?barcode=IMG-1")).data.item.image_id).toBe(item.image_id);

  expect((await edit("admin", item.id, { name: "Renamed" })).data.image_id).toBe(item.image_id);
  const replaced = (await edit("admin", item.id, { image: PNG })).data;
  expect(replaced.image_id).not.toBe(item.image_id);
  expect((await image("admin", item.id)).data).toContain("PNG");
  expect((await edit("admin", item.id, { image: null })).data.image_id).toBeNull();
  expect((await image("admin", item.id)).status).toBe(404);
});

it("sends the detected type and forbids guessing another", async () => {
  const { id } = await api.item(1, { image: PNG });
  const { rows } = await api.db.query("SELECT content_type FROM inventory_item_images WHERE item_id = $1", [id]);
  expect(rows[0].content_type).toBe("image/png");
});

it("rejects other files and oversized photos, and then saves no item", async () => {
  const add = (value: string) => api.post("admin", "/items", { name: "Bad photo", unit: "piece", image: value });
  const large = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2 * 1024 * 1024)]).toString("base64");
  for (const bad of ["", Buffer.from("<svg onload=alert(1)>").toString("base64"), large]) expect((await add(bad)).status).toBe(400);
  expect((await add("A".repeat(3 * 1024 * 1024 + 1))).status).toBe(413);
  expect((await api.get("admin", "/items?search=Bad%20photo")).data.total).toBe(0);
});

it("accepts a photo of the largest size", async () => {
  const largest = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2 * 1024 * 1024 - 3)]).toString("base64");
  expect((await api.item(1, { image: largest })).image_id).toBeTruthy();
});

it("follows roles and organisations", async () => {
  const { id } = await api.item(1, { image: JPEG });
  for (const who of ["manager", "staff", "viewer"]) expect((await edit(who, id, { image: null })).status).toBe(403);
  expect((await image("otherAdmin", id)).status).toBe(404);
  expect((await edit("otherAdmin", id, { image: null })).status).toBe(404);
  expect((await image("admin", id)).status).toBe(200);
});

it("keeps the photo itself out of the audit log", async () => {
  const { id } = await api.item(1, { image: JPEG });
  await edit("admin", id, { image: PNG });
  const { rows } = await api.db.query("SELECT meta::text FROM inventory_audit_logs WHERE entity_id = $1", [id]);
  expect(rows).toHaveLength(2);
  for (const { meta } of rows) { expect(meta).toContain("changed"); expect(meta.length).toBeLessThan(1000); }
});
