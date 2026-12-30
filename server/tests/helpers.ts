import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { inject } from "vitest";
import { createApp } from "../src/app.ts";
import type { Identity } from "../src/auth.ts";
import { createPool } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import type { PhotoStore } from "../src/photos.ts";

export async function testDatabase() {
  const url = inject("postgresUrl");
  const name = `t_${randomUUID().replaceAll("-", "")}`;
  const admin = createPool(`${url}/postgres`);
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const db = createPool(`${url}/${name}`);
  await migrate(db);
  return db;
}

export const ORG_A = randomUUID();
export const ORG_B = randomUUID();

const person = (name: string, role: string, orgId = ORG_A): Identity =>
  ({ userId: randomUUID(), userName: name, role, orgId });
export const people: Record<string, Identity> = {
  admin: person("Admin", "org_admin"),
  manager: person("Manager", "inventory_manager"),
  staff: person("Staff", "staff"),
  otherStaff: person("Other staff", "staff"),
  viewer: person("Viewer", "viewer"),
  otherAdmin: person("Other admin", "org_admin", ORG_B),
};

/** Runs the real API over HTTP. Only the login lookup is replaced: the token is the person's key. */
export async function testApi(photos?: PhotoStore) {
  const db = await testDatabase();
  const app = createApp(db, async (token, orgId) => {
    const found = people[token];
    return found && found.orgId === orgId ? found : null;
  }, photos);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/inventory`;

  const call = async (who: string | null, method: string, path: string, body?: unknown, orgId?: string) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(who ? { Authorization: `Bearer ${who}` } : {}),
        "X-Org-Id": orgId ?? (who ? people[who]?.orgId : undefined) ?? ORG_A,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text;
    return { status: response.status, data };
  };

  return {
    db,
    call,
    get: (who: string, path: string) => call(who, "GET", path),
    post: (who: string, path: string, body: unknown = {}) => call(who, "POST", path, body),
    async item(opening = 10, extra: object = {}, who = "admin") {
      const { status, data } = await call(who, "POST", "/items",
        { name: "Exhibition panel", unit: "piece", opening_quantity: opening, ...extra });
      if (status !== 201) throw new Error(JSON.stringify(data));
      return data;
    },
    async available(id: string, who = "admin") {
      return (await call(who, "GET", `/items/${id}`)).data.available_quantity as number;
    },
    async request(itemId: string, quantity: number, { approve = true, who = "staff" } = {}) {
      const { data } = await call(who, "POST", "/requests",
        { item_id: itemId, requested_quantity: quantity, person_requesting: "Asha", project: "Expo" });
      if (approve) await call("manager", "POST", `/requests/${data.id}/approve`, {});
      return data.id as string;
    },
    async close() {
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
      await db.end();
    },
  };
}
export type TestApi = Awaited<ReturnType<typeof testApi>>;
