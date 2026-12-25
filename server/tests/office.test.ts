import { afterAll, beforeAll, expect, it } from "vitest";
import { testApi, type TestApi } from "./helpers.ts";

let api: TestApi;
beforeAll(async () => { api = await testApi(); });
afterAll(() => api.close());

const issue = (who: string, id: string, body: object) =>
  api.post(who, `/items/${id}/issue`, { quantity: 1, person_requesting: "Asha", ...body });
const office = (who: string, id: string, quantity: number, body: object = {}) =>
  issue(who, id, { issue_type: "OFFICE", location: "Meeting room", handled_by: "Ravi", quantity, ...body });
const counts = async (id: string) => {
  const { available_quantity, office_quantity, outside_quantity } = (await api.get("staff", `/items/${id}`)).data;
  return [available_quantity, office_quantity, outside_quantity];
};

it("keeps office use and outside apart, with issuer and place", async () => {
  const { id } = await api.item(10, { barcode: "OFF-1" });
  const used = await office("manager", id, 3, { movement_date: "2026-03-01" });
  expect(used.status).toBe(201);
  expect(used.data.movement).toMatchObject({ movement_type: "ISSUE", issue_type: "OFFICE", location: "Meeting room", handled_by: "Ravi", person_requesting: "Asha" });
  await issue("admin", id, { quantity: 2, reason: "Expo", location: "Hall 3" });
  expect(await counts(id)).toEqual([5, 3, 2]);

  const { out_requests: out } = (await api.get("viewer", "/items/by-barcode?barcode=OFF-1")).data;
  expect(out).toHaveLength(2);
  expect(out).toContainEqual(expect.objectContaining({ issue_type: "OFFICE", location: "Meeting room", issued_by_name: "Ravi", issued_on: "2026-03-01", quantity_to_return: 3 }));
  expect(out).toContainEqual(expect.objectContaining({ issue_type: "OUTSIDE", location: "Hall 3", issued_by_name: "Admin", quantity_to_return: 2 }));

  const history = async (use: string) => (await api.get("viewer", `/movements?item_id=${id}&movement_type=ISSUE&issue_type=${use}`)).data.rows;
  expect(await history("OFFICE")).toHaveLength(1);
  expect((await history("OUTSIDE"))[0].quantity).toBe(2);
  expect((await api.get("manager", "/reports/movements")).data).toContain("ISSUE,Office use,-3");
});

it("takes a return off the person's name and keeps it in history", async () => {
  const { id } = await api.item(5);
  const { data } = await office("admin", id, 3);
  const back = (quantity: number) => api.post("manager", `/requests/${data.request.id}/return`, { quantity });
  await back(1);
  expect(await counts(id)).toEqual([3, 2, 0]);
  expect((await back(3)).status).toBe(409);
  await back(2);
  expect(await counts(id)).toEqual([5, 0, 0]);
  const detail = (await api.get("admin", `/items/${id}`)).data;
  expect(detail.out_requests).toEqual([]);
  expect(detail.requests[0]).toMatchObject({ status: "CLOSED", issue_type: "OFFICE", issued_by_name: "Ravi" });
});

it("stops counting a request that is closed as not coming back", async () => {
  const { id } = await api.item(5);
  const { data } = await office("admin", id, 3);
  await api.post("admin", `/requests/${data.request.id}/close`);
  expect(await counts(id)).toEqual([2, 0, 0]);
});

it("needs a place in the office, and a reason only for outside", async () => {
  const { id } = await api.item(5);
  expect((await office("admin", id, 1, { location: " " })).status).toBe(400);
  expect((await issue("admin", id, { issue_type: "OUTSIDE" })).status).toBe(400);
  expect((await issue("admin", id, { issue_type: "HOME", reason: "x" })).status).toBe(400);
  expect((await office("admin", id, 6)).data.error.code).toBe("insufficient_stock");
  expect((await api.post("staff", "/requests", { item_id: id, requested_quantity: 1, person_requesting: "A", issue_type: "OFFICE" })).status).toBe(400);
  expect(await counts(id)).toEqual([5, 0, 0]);
});

it("keeps approval for staff, and hides other people's names from them", async () => {
  const { id } = await api.item(5, { barcode: "OFF-2" });
  expect((await office("staff", id, 1)).status).toBe(403);
  await office("admin", id, 1);
  const asked = await api.post("staff", "/requests", { item_id: id, requested_quantity: 2, person_requesting: "Staff", issue_type: "OFFICE", location: "Desk 4" });
  expect(asked.data).toMatchObject({ status: "PENDING", issue_type: "OFFICE", location: "Desk 4" });
  expect(await counts(id)).toEqual([4, 1, 0]);
  await api.post("manager", `/requests/${asked.data.id}/approve`);
  await api.post("manager", `/requests/${asked.data.id}/issue`, { quantity: 2 });
  expect(await counts(id)).toEqual([2, 3, 0]);
  const seen = (await api.get("staff", "/items/by-barcode?barcode=OFF-2")).data.out_requests;
  expect(seen.map((r: { person_requesting: string }) => r.person_requesting)).toEqual(["Staff"]);
  expect((await api.get("otherAdmin", "/items/by-barcode?barcode=OFF-2")).data).toEqual({ item: null });
});
