import { afterAll, beforeAll, expect, it } from "vitest";
import { testApi, type TestApi } from "./helpers.ts";

let api: TestApi;
beforeAll(async () => { api = await testApi(); });
afterAll(() => api.close());

const generate = (who: string, ...item_ids: string[]) => api.post(who, "/items/barcodes", { item_ids });
const codes = (answer: { data: { rows: { barcode: string }[] } }) => answer.data.rows.map((row) => row.barcode).sort();

it("numbers items in order, and a scan finds them", async () => {
  const [a, b] = [await api.item(5), await api.item(5)];
  const made = await generate("admin", a.id, b.id);
  expect(made.status).toBe(200);
  expect(codes(made)).toEqual(["MS-000001", "MS-000002"]);
  expect((await api.get("viewer", "/items/by-barcode?barcode=MS-000001")).data.item.id).toBe(a.id);
  expect(await api.available(a.id)).toBe(5);
  const log = await api.db.query("SELECT 1 FROM inventory_audit_logs WHERE meta::text LIKE '%MS-000001%'");
  expect(log.rowCount).toBe(1);
});

it("never replaces a barcode, also when asked twice", async () => {
  const own = await api.item(1, { barcode: "8908024208018" });
  const none = await api.item(1);
  expect(codes(await generate("admin", own.id))).toEqual(["8908024208018"]);
  const answers = await Promise.all([generate("admin", none.id), generate("admin", none.id), generate("admin", none.id, none.id)]);
  expect(new Set(answers.flatMap(codes)).size).toBe(1);
});

it("skips codes in use and does not reuse a number", async () => {
  const { rows: [{ last_number: last }] } = await api.db.query("SELECT max(last_number) AS last_number FROM inventory_barcode_numbers");
  const code = (n: number) => `MS-${String(last + n).padStart(6, "0")}`;
  await api.item(1, { barcode: code(1) });
  const item = await api.item(1);
  expect(codes(await generate("admin", item.id))).toEqual([code(2)]);
  await api.call("admin", "PATCH", `/items/${item.id}`, { barcode: null });
  expect(codes(await generate("admin", item.id))).toEqual([code(3)]);
});

it("gives different codes to people working at the same time", async () => {
  const items = await Promise.all(Array.from({ length: 8 }, () => api.item(1)));
  const answers = await Promise.all(items.map((item) => generate("admin", item.id)));
  expect(new Set(answers.flatMap(codes)).size).toBe(8);
});

it("is for admins of the same organisation, and all or nothing", async () => {
  const item = await api.item(1);
  for (const who of ["manager", "staff", "viewer"]) expect((await generate(who, item.id)).status).toBe(403);
  expect((await generate("otherAdmin", item.id)).status).toBe(404);
  expect((await generate("admin", item.id, "99999999-9999-4999-8999-999999999999")).status).toBe(404);
  expect((await generate("admin")).status).toBe(400);
  expect((await api.get("admin", `/items/${item.id}`)).data.barcode).toBeNull();
  await api.post("admin", `/items/${item.id}/archive`);
  expect((await generate("admin", item.id)).data.error.code).toBe("item_archived");
  const theirs = await api.item(1, {}, "otherAdmin");
  expect(codes(await generate("otherAdmin", theirs.id))).toEqual(["MS-000001"]);
});
