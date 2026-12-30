import { createApp } from "./app.ts";
import { supabaseAuthenticator } from "./auth.ts";
import { createPool } from "./db.ts";
import { s3Photos } from "./photos.ts";

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const db = createPool(setting("DATABASE_URL"));
// With S3_ENDPOINT set, photos go to that bucket and the database keeps only their key.
const photos = process.env.S3_ENDPOINT ? s3Photos({
  endpoint: setting("S3_ENDPOINT"), region: setting("S3_REGION"), bucket: setting("S3_BUCKET"),
  accessKey: setting("S3_ACCESS_KEY"), secretKey: setting("S3_SECRET_KEY"),
}) : undefined;
const app = createApp(db, supabaseAuthenticator(setting("SUPABASE_URL"), setting("SUPABASE_PUBLISHABLE_KEY")), photos);
const port = Number(process.env.PORT ?? 3001);
const server = app.listen(port, () => console.log(`Inventory API listening on port ${port}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => db.end().then(() => process.exit(0))));
}
