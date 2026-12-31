import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { databaseAuthenticator, passwordLink } from "../src/auth.ts";
import type { Pool } from "../src/db.ts";
import { testDatabase } from "./helpers.ts";

const org = randomUUID();
const other = randomUUID();
const boss = randomUUID();
let db: Pool;
let base: string;
let close: () => void;

beforeAll(async () => {
  db = await testDatabase();
  await db.query("INSERT INTO app_organizations (id, name) VALUES ($1, 'Ours'), ($2, 'Theirs')", [org, other]);
  await db.query("INSERT INTO app_users (id, email, full_name) VALUES ($1, 'boss@x.test', 'Boss')", [boss]);
  await db.query("INSERT INTO app_members (org_id, user_id, role) VALUES ($1, $2, 'org_admin')", [org, boss]);
  const server = createApp(db, databaseAuthenticator(db)).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  close = () => { server.close(); server.closeAllConnections(); };
});
afterAll(async () => { close(); await db.end(); });

async function call(method: string, path: string, token?: string, body?: unknown, orgId = org) {
  const response = await fetch(base + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "Content-Type": "application/json", "X-Org-Id": orgId, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, data: await response.json() as any };
}
const setPassword = async (link: string, password: string) =>
  call("POST", "/auth/set-password", undefined, { token: link, password });
const login = (email: string, password: string) => call("POST", "/auth/login", undefined, { email, password });

it("lets a person choose a password once, sign in and sign out", async () => {
  const link = await passwordLink(db, boss);
  expect((await setPassword(link, "short")).status).toBe(400);
  expect((await setPassword(link, "a good password")).status).toBe(200);
  expect((await setPassword(link, "another password")).status).toBe(400);
  expect((await login("boss@x.test", "wrong")).status).toBe(401);
  expect((await login("nobody@x.test", "wrong")).status).toBe(401);
  const { token } = (await login(" BOSS@x.test ", "a good password")).data;
  expect((await call("GET", "/auth/me", token)).data.organizations).toEqual([{ id: org, name: "Ours", role: "org_admin" }]);
  expect((await call("GET", "/inventory/me", token)).data).toMatchObject({ user_name: "Boss", role: "org_admin" });
  expect((await call("GET", "/inventory/me", token, undefined, other)).status).toBe(403);
  const stored = JSON.stringify((await db.query("SELECT * FROM app_users, app_sessions")).rows);
  expect(stored).not.toContain("a good password");
  expect(stored).not.toContain(token);
  expect((await call("POST", "/auth/password", token, { current: "nope", password: "new password 1" })).status).toBe(400);
  expect((await call("POST", "/auth/logout", token)).status).toBe(200);
  expect((await call("GET", "/inventory/me", token)).status).toBe(401);
  expect((await call("GET", "/inventory/me", "made-up")).status).toBe(401);
});

it("lets only an admin manage the team, and keeps one admin", async () => {
  const admin = (await login("boss@x.test", "a good password")).data.token;
  const added = await call("POST", "/inventory/team", admin, { email: "asha@x.test", full_name: "Asha", role: "staff" });
  expect(added.status).toBe(201);
  const asha = (await setPassword(added.data.link_token, "asha password")).data.token;
  const id = added.data.user_id;
  expect((await call("GET", "/inventory/team", asha)).status).toBe(403);
  expect((await call("POST", `/inventory/team/${boss}/remove`, asha, {})).status).toBe(403);
  expect((await call("PATCH", `/inventory/team/${boss}`, admin, { role: "staff" })).status).toBe(409);
  expect((await call("POST", `/inventory/team/${boss}/remove`, admin, {})).status).toBe(409);
  expect((await call("PATCH", `/inventory/team/${id}`, admin, { role: "viewer" })).status).toBe(200);
  expect((await call("GET", "/inventory/me", asha)).data.role).toBe("viewer");
  expect((await call("POST", `/inventory/team/${id}/remove`, admin, {})).status).toBe(200);
  expect((await call("GET", "/inventory/me", asha)).status).toBe(403);
  expect((await call("GET", "/inventory/team", admin)).data).toHaveLength(1);
});

it("never gives an admin a way into another organisation's account", async () => {
  const stranger = randomUUID();
  await db.query("INSERT INTO app_users (id, email, full_name) VALUES ($1, 'them@x.test', 'Them')", [stranger]);
  await db.query("INSERT INTO app_members (org_id, user_id, role) VALUES ($1, $2, 'org_admin')", [other, stranger]);
  const admin = (await login("boss@x.test", "a good password")).data.token;
  const added = await call("POST", "/inventory/team", admin, { email: "them@x.test", full_name: "Them", role: "staff" });
  expect(added.data.link_token).toBeNull();
  expect((await call("POST", `/inventory/team/${stranger}/link`, admin, {})).status).toBe(403);
});

it("locks an email after too many wrong passwords", async () => {
  for (let i = 0; i < 10; i += 1) expect((await login("guess@x.test", "x")).status).toBe(401);
  expect((await login("guess@x.test", "x")).status).toBe(429);
});
