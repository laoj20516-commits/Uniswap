/**
 * Serves only `level3-eoa7702-cleanup.html` on 127.0.0.1 for the owner's self-paid v1 cleanup batch.
 * No paymaster, no API, no database, no keys: every other path is 404.
 *
 *   npx tsx scripts/level3Eoa7702CleanupPage.ts [--port 8771]
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { port: { type: "string", default: "8771" } } });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 8770) throw new Error("INPUT_INVALID:port");
const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "level3-eoa7702-cleanup.html"));

createServer((request, response) => {
  if (request.method === "GET" && (request.url === "/" || request.url === "/index.html")) {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    response.end(page);
    return;
  }
  response.writeHead(404).end();
}).listen(port, "127.0.0.1", () => {
  console.log(JSON.stringify({ event: "level3-eoa7702-cleanup-page", url: `http://127.0.0.1:${port}/`, paymaster: null }));
});
