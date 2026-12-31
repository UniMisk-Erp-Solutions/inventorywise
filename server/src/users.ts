// For whoever runs the server, when nobody can sign in: creates the person as an
// admin if needed and prints a one-time link token for choosing their password.
//   node server/src/users.ts <email> "<full name>" [organisation id] [user id]
import { randomUUID } from "node:crypto";
import { passwordLink } from "./auth.ts";
import { createPool, transaction } from "./db.ts";

const [email, fullName, orgId, userId] = process.argv.slice(2);
if (!email || !fullName) throw new Error('Usage: node server/src/users.ts <email> "<full name>" [organisation id] [user id]');
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const db = createPool(process.env.DATABASE_URL);
const token = await transaction(db, async (tx) => {
  let org = orgId ?? (await tx.query("SELECT id FROM app_organizations ORDER BY created_at LIMIT 1")).rows[0]?.id;
  org ??= randomUUID();
  await tx.query("INSERT INTO app_organizations (id, name) VALUES ($1, 'StockNest') ON CONFLICT (id) DO NOTHING", [org]);
  await tx.query("INSERT INTO app_users (id, email, full_name) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING",
    [userId ?? randomUUID(), email.trim().toLowerCase(), fullName.trim()]);
  const user = (await tx.query("SELECT id FROM app_users WHERE email = $1", [email.trim().toLowerCase()])).rows[0];
  await tx.query(`INSERT INTO app_members (org_id, user_id, role) VALUES ($1, $2, 'org_admin')
    ON CONFLICT (org_id, user_id) DO UPDATE SET role = 'org_admin', status = 'active'`, [org, user.id]);
  return passwordLink(tx, user.id);
});
console.log(`/set-password#${token}`);
await db.end();
