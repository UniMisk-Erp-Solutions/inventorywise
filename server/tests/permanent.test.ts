import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { testApi } from "./helpers.ts";

let api: Awaited<ReturnType<typeof testApi>>;
beforeAll(async () => { api = await testApi(); });
afterAll(async () => { await api.db.end(); });

const ten = (quantity = 2) => Array.from({ length: 10 }, (_, i) => ({ person: `Person ${i + 1}`, quantity }));

it("gives 20 cables to 10 people for good, once", async () => {
  const item = await api.item(20, { name: "Power cable" });
  const body = { people: ten(), operation_id: randomUUID() };
  const done = await api.post("admin", `/items/${item.id}/give-permanently`, body);
  expect(done.status).toBe(201);
  expect(done.data).toEqual({ people: 10, quantity: 20 });
  expect((await api.post("admin", `/items/${item.id}/give-permanently`, body)).status).toBe(409);

  const details = (await api.get("admin", `/items/${item.id}`)).data;
  expect(details.available_quantity).toBe(0);
  expect(details.permanent_requests).toHaveLength(10);
  expect(details.out_requests).toHaveLength(0);
  expect(details.outside_quantity + details.office_quantity).toBe(0);
  // Nothing is expected back.
  const back = await api.post("admin", `/requests/${details.permanent_requests[0].id}/return`, { quantity: 1 });
  expect(back.status).toBe(409);
  const history = await api.get("admin", `/movements?item_id=${item.id}&movement_type=ISSUE&issue_type=PERMANENT`);
  expect(history.data.total).toBe(10);
});

it("saves nothing when there is not enough for everyone", async () => {
  const item = await api.item(19);
  const short = await api.post("admin", `/items/${item.id}/give-permanently`, { people: ten() });
  expect(short.status).toBe(409);
  expect(await api.available(item.id)).toBe(19);
  const twice = await api.post("admin", `/items/${item.id}/give-permanently`,
    { people: [{ person: "Yash", quantity: 1 }, { person: "yash", quantity: 1 }] });
  expect(twice.status).toBe(400);
  for (const who of ["staff", "viewer"]) {
    expect((await api.post(who, `/items/${item.id}/give-permanently`, { people: ten(1) })).status).toBe(403);
  }
});
