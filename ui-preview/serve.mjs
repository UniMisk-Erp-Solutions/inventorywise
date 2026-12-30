// Serves the design preview on its own port. Run: node ui-preview/serve.mjs
// Its data and product photos are kept on Olympus (see olympus.mjs).
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { olympus } from "./olympus.mjs";

const port = Number(process.env.PORT ?? 8100);
const table = process.env.PREVIEW_TABLE ?? "preview_state";
const extension = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// the first bytes say what a file really is
const looksLike = {
  jpg: (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  webp: (b) => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
};

async function read(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  return size > limit ? null : Buffer.concat(chunks);
}

const json = (response, status, body) => response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));

async function upload(request, response) {
  const type = extension[request.headers["content-type"]];
  const body = await read(request, 5e6);
  if (!type || !body || !looksLike[type](body)) return response.writeHead(400).end();
  const name = `${createHash("sha256").update(body).digest("hex")}.${type}`;
  const { s3 } = await olympus();
  if (!(await s3("PUT", name, body)).ok) throw new Error("The photo bucket refused the photo");
  json(response, 201, { url: `/photos/${name}` });
}

let ready;
async function database() {
  const { pool } = await olympus();
  ready ??= pool.query(`CREATE TABLE IF NOT EXISTS public.${table} (
    version BIGSERIAL PRIMARY KEY, data JSONB NOT NULL, saved_at TIMESTAMPTZ NOT NULL DEFAULT now())`)
    .catch((error) => { ready = undefined; throw error; });
  await ready;
  return pool;
}

const latest = `SELECT version::int, data FROM public.${table} ORDER BY version DESC LIMIT 1`;

// Every change is a new row, so an earlier copy can always be got back.
async function save(request, response) {
  if (request.headers["content-type"] !== "application/json") return response.writeHead(415).end();
  const body = await read(request, 8e6);
  let base, data;
  try { ({ base, data } = JSON.parse(body)); } catch { /* refused below */ }
  if (!Array.isArray(data?.orgs)) return response.writeHead(400).end();
  const client = await (await database()).connect();
  try {
    await client.query("BEGIN");
    await client.query(`LOCK TABLE public.${table} IN EXCLUSIVE MODE`);
    const last = (await client.query(`SELECT version::int, data = $1::jsonb AS same FROM public.${table} ORDER BY version DESC LIMIT 1`, [JSON.stringify(data)])).rows[0];
    let answer;
    if (last?.same) answer = [200, { version: last.version }];
    // saved from an older copy: refuse, so newer work is not written over
    else if ((last?.version ?? 0) !== base) answer = [409, { version: last?.version ?? 0 }];
    else answer = [200, (await client.query(`INSERT INTO public.${table} (data) VALUES ($1) RETURNING version::int`, [JSON.stringify(data)])).rows[0]];
    await client.query("COMMIT");
    json(response, ...answer);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

createServer(async (request, response) => {
  try {
    // only this computer's own address, so another site cannot reach the data by a different name
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host)) return response.writeHead(403).end();
    const url = request.url.split("?")[0];
    if (request.method === "POST" && url === "/photos") return await upload(request, response);
    if (request.method === "PUT" && url === "/state") return await save(request, response);
    if (url === "/state") return json(response, 200, (await (await database()).query(latest)).rows[0] ?? { version: 0, data: null });

    const photo = /^\/photos\/([a-f0-9]{64}\.(jpg|png|webp))$/.exec(url);
    if (photo) {
      const stored = await (await olympus()).s3("GET", photo[1]);
      if (!stored.ok) return response.writeHead(404).end();
      const type = photo[2] === "jpg" ? "jpeg" : photo[2];
      response.writeHead(200, { "content-type": `image/${type}`, "x-content-type-options": "nosniff" });
      return response.end(Buffer.from(await stored.arrayBuffer()));
    }

    // apart from these, only the page and two barcode libraries the app already uses are ever served
    const library = {
      "/scanner.js": "../node_modules/html5-qrcode/html5-qrcode.min.js",
      "/barcode.js": "../node_modules/jsbarcode/dist/JsBarcode.all.min.js",
    }[url];
    const data = await readFile(new URL(library ?? "./index.html", import.meta.url));
    response.writeHead(200, { "content-type": `text/${library ? "javascript" : "html"}; charset=utf-8`, "cache-control": "no-store" });
    response.end(data);
  } catch (error) {
    console.error(`${request.method} ${request.url.split("?")[0]}: ${error.message.split("\n")[0]}`);
    if (!response.headersSent) response.writeHead(502);
    response.end();
  }
}).listen(port, "127.0.0.1", () => console.log(`Design preview: http://127.0.0.1:${port}`));
