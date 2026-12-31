import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import express, { type Request } from "express";
import { z } from "zod";
import { transaction, type Pool, type Queryable } from "./db.ts";
import { AppError, badRequest } from "./errors.ts";

export interface Identity {
  userId: string;
  userName: string;
  orgId: string;
  role: string;
}

/** Resolves a login token and organisation to a verified member, or null for a non-member. */
export type Authenticate = (token: string, orgId: string) => Promise<Identity | null>;

const SESSION_DAYS = 30;
const LINK_DAYS = 7;

const newToken = () => randomBytes(32).toString("base64url");
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) =>
  scrypt(password, salt, 64, (error, key) => (error ? reject(error) : resolve(key))));

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt)).toString("hex")}`;
}

async function passwordMatches(password: string, stored: string | null) {
  const [salt, key] = (stored ?? "00:00").split(":");
  const given = await derive(password, Buffer.from(salt, "hex"));
  const expected = Buffer.from(key, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const signedOut = () => new AppError(401, "unauthenticated", "Please sign in again");

async function sessionUser(db: Queryable, token: string) {
  const { rows } = await db.query(
    `SELECT u.id, u.email, u.full_name, u.password_hash FROM app_sessions s JOIN app_users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`, [hashToken(token)]);
  if (!rows[0]) throw signedOut();
  return rows[0] as { id: string; email: string; full_name: string; password_hash: string | null };
}

/** The role is read on every request, so removing someone takes effect at once. */
export function databaseAuthenticator(db: Queryable): Authenticate {
  return async (token, orgId) => {
    const user = await sessionUser(db, token);
    const { rows } = await db.query(
      "SELECT role FROM app_members WHERE org_id = $1 AND user_id = $2 AND status = 'active'", [orgId, user.id]);
    return rows[0] ? { userId: user.id, userName: user.full_name, orgId, role: rows[0].role } : null;
  };
}

async function startSession(db: Queryable, userId: string) {
  const token = newToken();
  await db.query("DELETE FROM app_sessions WHERE expires_at <= now()");
  await db.query(
    "INSERT INTO app_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
    [hashToken(token), userId, SESSION_DAYS]);
  return token;
}

/** A one-time token with which a user chooses a password. It replaces any earlier one. */
export async function passwordLink(db: Queryable, userId: string) {
  const token = newToken();
  await db.query("DELETE FROM app_password_links WHERE user_id = $1", [userId]);
  await db.query(
    "INSERT INTO app_password_links (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
    [hashToken(token), userId, LINK_DAYS]);
  return token;
}

const newPassword = z.string().min(8, "The password needs at least 8 characters").max(200);
const loginInput = z.object({ email: z.string().trim().toLowerCase().min(1).max(200), password: z.string().min(1).max(200) }).strict();
const linkInput = z.object({ token: z.string().min(1).max(200), password: newPassword }).strict();
const changeInput = z.object({ current: z.string().min(1).max(200), password: newPassword }).strict();

export function authRoutes(db: Pool) {
  const routes = express.Router();
  // Slows password guessing: 10 wrong tries lock that email for 15 minutes.
  const failures = new Map<string, { count: number; until: number }>();
  const bearer = (req: Request) => {
    const token = /^Bearer (\S+)$/.exec(req.get("authorization") ?? "")?.[1];
    if (!token) throw signedOut();
    return token;
  };
  routes.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  routes.post("/login", async (req, res) => {
    const { email, password } = loginInput.parse(req.body ?? {});
    const now = Date.now();
    const past = failures.get(email);
    if (past && past.until > now && past.count >= 10) {
      throw new AppError(429, "too_many_attempts", "Too many wrong tries. Wait 15 minutes and try again.");
    }
    const { rows } = await db.query("SELECT id, password_hash FROM app_users WHERE email = $1", [email]);
    if (!(await passwordMatches(password, rows[0]?.password_hash ?? null))) {
      if (failures.size > 10_000) failures.clear();
      failures.set(email, { count: (past && past.until > now ? past.count : 0) + 1, until: now + 15 * 60_000 });
      throw new AppError(401, "wrong_password", "Wrong email or password");
    }
    failures.delete(email);
    res.json({ token: await startSession(db, rows[0].id) });
  });

  routes.post("/set-password", async (req, res) => {
    const { token, password } = linkInput.parse(req.body ?? {});
    const hashed = await hashPassword(password);
    const session = await transaction(db, async (tx) => {
      const used = await tx.query(
        "DELETE FROM app_password_links WHERE token_hash = $1 AND expires_at > now() RETURNING user_id", [hashToken(token)]);
      if (!used.rows[0]) throw badRequest("This link has been used or has expired. Ask your admin for a new one.");
      const userId = used.rows[0].user_id;
      await tx.query("UPDATE app_users SET password_hash = $2 WHERE id = $1", [userId, hashed]);
      await tx.query("DELETE FROM app_sessions WHERE user_id = $1", [userId]);
      return startSession(tx, userId);
    });
    res.json({ token: session });
  });

  routes.get("/me", async (req, res) => {
    const user = await sessionUser(db, bearer(req));
    const { rows } = await db.query(
      `SELECT o.id, o.name, m.role FROM app_members m JOIN app_organizations o ON o.id = m.org_id
        WHERE m.user_id = $1 AND m.status = 'active' ORDER BY o.name`, [user.id]);
    res.json({ user: { id: user.id, email: user.email, full_name: user.full_name }, organizations: rows });
  });

  routes.post("/password", async (req, res) => {
    const token = bearer(req);
    const user = await sessionUser(db, token);
    const { current, password } = changeInput.parse(req.body ?? {});
    if (!(await passwordMatches(current, user.password_hash))) throw badRequest("The current password is wrong");
    await db.query("UPDATE app_users SET password_hash = $2 WHERE id = $1", [user.id, await hashPassword(password)]);
    // signs out every other device
    await db.query("DELETE FROM app_sessions WHERE user_id = $1 AND token_hash <> $2", [user.id, hashToken(token)]);
    res.json({ ok: true });
  });

  routes.post("/logout", async (req, res) => {
    await db.query("DELETE FROM app_sessions WHERE token_hash = $1", [hashToken(bearer(req))]);
    res.json({ ok: true });
  });

  return routes;
}
