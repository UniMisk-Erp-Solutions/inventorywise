import { randomUUID } from "node:crypto";
import { z } from "zod";
import { passwordLink, type Identity } from "./auth.ts";
import { transaction, type Client, type Pool } from "./db.ts";
import { AppError, conflict, notFound } from "./errors.ts";
import { audit } from "./service.ts";

const role = z.enum(["org_admin", "inventory_manager", "staff", "viewer"]);
export const addInput = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(200),
  full_name: z.string().trim().min(1, "Name is required").max(100),
  role,
}).strict();
export const roleInput = z.object({ role }).strict();
export const organisationInput = z.object({ name: z.string().trim().min(1, "Name is required").max(100) }).strict();

export const list = async (db: Pool, who: Identity) => (await db.query(
  `SELECT u.id AS user_id, u.email, u.full_name, m.role, u.password_hash IS NOT NULL AS has_password
     FROM app_members m JOIN app_users u ON u.id = m.user_id
    WHERE m.org_id = $1 AND m.status = 'active' ORDER BY lower(u.full_name)`, [who.orgId])).rows;

/** A password link lets its holder into the account, so only for people who belong nowhere else. */
async function onlyOurs(tx: Client, who: Identity, userId: string) {
  const { rowCount } = await tx.query(
    "SELECT 1 FROM app_members WHERE user_id = $1 AND org_id <> $2 AND status = 'active'", [userId, who.orgId]);
  return !rowCount;
}

export function add(db: Pool, who: Identity, input: z.output<typeof addInput>) {
  return transaction(db, async (tx) => {
    await tx.query(
      "INSERT INTO app_users (id, email, full_name) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING",
      [randomUUID(), input.email, input.full_name]);
    const user = (await tx.query("SELECT id, password_hash FROM app_users WHERE email = $1", [input.email])).rows[0];
    const added = await tx.query(
      `INSERT INTO app_members (org_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (org_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active' WHERE app_members.status = 'removed'`,
      [who.orgId, user.id, input.role]);
    if (!added.rowCount) throw conflict("already_member", "This person is already in your team");
    await audit(tx, who, "create", "member", user.id, { email: input.email, role: input.role });
    const needsLink = !user.password_hash && await onlyOurs(tx, who, user.id);
    return { user_id: user.id, link_token: needsLink ? await passwordLink(tx, user.id) : null };
  });
}

/** Changes a member, but never leaves the organisation without an admin. */
function change(db: Pool, who: Identity, userId: string, sql: string, value: string, meta: object) {
  return transaction(db, async (tx) => {
    await tx.query("SELECT 1 FROM app_organizations WHERE id = $1 FOR UPDATE", [who.orgId]);
    const done = await tx.query(sql, [who.orgId, userId, value]);
    if (!done.rowCount) throw notFound("Team member");
    const admins = await tx.query(
      "SELECT 1 FROM app_members WHERE org_id = $1 AND role = 'org_admin' AND status = 'active'", [who.orgId]);
    if (!admins.rowCount) throw conflict("last_admin", "There must be at least one admin");
    await audit(tx, who, "update", "member", userId, meta);
    return { user_id: userId };
  });
}

const ACTIVE = "WHERE org_id = $1 AND user_id = $2 AND status = 'active'";
export const setRole = (db: Pool, who: Identity, userId: string, next: string) =>
  change(db, who, userId, `UPDATE app_members SET role = $3 ${ACTIVE}`, next, { role: next });
export const remove = (db: Pool, who: Identity, userId: string) =>
  change(db, who, userId, `UPDATE app_members SET status = $3 ${ACTIVE}`, "removed", { removed: true });

export function newLink(db: Pool, who: Identity, userId: string) {
  return transaction(db, async (tx) => {
    const member = await tx.query(`SELECT 1 FROM app_members ${ACTIVE}`, [who.orgId, userId]);
    if (!member.rowCount) throw notFound("Team member");
    if (!(await onlyOurs(tx, who, userId))) {
      throw new AppError(403, "forbidden", "This person also belongs to another organisation, so only they can change their password");
    }
    await audit(tx, who, "update", "member", userId, { password_link: true });
    return { link_token: await passwordLink(tx, userId) };
  });
}

export async function renameOrganisation(db: Pool, who: Identity, name: string) {
  await db.query("UPDATE app_organizations SET name = $2 WHERE id = $1", [who.orgId, name]);
  return { name };
}
