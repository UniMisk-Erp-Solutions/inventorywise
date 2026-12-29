// Serves the design preview on its own port. Run: node ui-preview/serve.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

createServer(async (request, response) => {
  // only the page and two barcode libraries the app already uses are ever served
  const library = {
    "/scanner.js": "../node_modules/html5-qrcode/html5-qrcode.min.js",
    "/barcode.js": "../node_modules/jsbarcode/dist/JsBarcode.all.min.js",
  }[request.url];
  const file = new URL(library ?? "./index.html", import.meta.url);
  response.writeHead(200, { "content-type": `text/${library ? "javascript" : "html"}; charset=utf-8`, "cache-control": "no-store" });
  response.end(await readFile(file));
}).listen(8100, "127.0.0.1", () => console.log("Design preview: http://127.0.0.1:8100"));
