import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createPool, transaction, type Pool } from "./db.ts";

const MIGRATIONS = new URL("../migrations/", import.meta.url);

/** Applies pending migrations, each in its own transaction. Safe to run repeatedly. */
export async function migrate(pool: Pool): Promise<string[]> {
  await pool.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
    name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const name of files) {
    const sql = await readFile(new URL(name, MIGRATIONS), "utf8");
    await transaction(pool, async (client) => {
      await client.query("LOCK TABLE public.schema_migrations IN EXCLUSIVE MODE");
      const done = await client.query("SELECT 1 FROM public.schema_migrations WHERE name = $1", [name]);
      if (done.rowCount) return;
      await client.query(sql);
      await client.query("INSERT INTO public.schema_migrations (name) VALUES ($1)", [name]);
      applied.push(name);
    });
  }
  return applied;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const pool = createPool(process.env.DATABASE_URL);
  const applied = await migrate(pool);
  console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is up to date");
  await pool.end();
}
