import { createApp } from "./app.ts";
import { supabaseAuthenticator } from "./auth.ts";
import { createPool } from "./db.ts";

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const db = createPool(setting("DATABASE_URL"));
const app = createApp(db, supabaseAuthenticator(setting("SUPABASE_URL"), setting("SUPABASE_PUBLISHABLE_KEY")));
const port = Number(process.env.PORT ?? 3001);
const server = app.listen(port, () => console.log(`Inventory API listening on port ${port}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => db.end().then(() => process.exit(0))));
}
