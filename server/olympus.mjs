// Runs the main app's backend on this computer, using the database and photo storage on Olympus.
// Run from the project folder: node --env-file=.env server/olympus.mjs
import { olympus } from "../ui-preview/olympus.mjs";
import { createApp } from "./src/app.ts";
import { supabaseAuthenticator } from "./src/auth.ts";
import { createPool } from "./src/db.ts";
import { s3Photos } from "./src/photos.ts";

const { settings } = await olympus();
const db = createPool(settings.DATABASE_URL);
const login = supabaseAuthenticator(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY);
const seen = new Set();
const app = createApp(db, async (token, orgId) => {
  const who = await login(token, orgId);
  // says who has signed in (never the token), so data can be copied into the right organisation
  if (who && !seen.has(who.userId + orgId)) {
    seen.add(who.userId + orgId);
    console.log(`signed-in ${JSON.stringify(who)}`);
  }
  return who;
}, s3Photos({
  endpoint: settings.S3_ENDPOINT, region: settings.S3_REGION, bucket: settings.S3_BUCKET,
  accessKey: settings.S3_ACCESS_KEY, secretKey: settings.S3_SECRET_KEY,
}));
app.listen(3001, "127.0.0.1", () => console.log("Inventory API on http://127.0.0.1:3001 (Olympus database and storage)"));
