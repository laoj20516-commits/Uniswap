/**
 * Serves `phase0-browser-probe.html` over local HTTP.
 * Prefer this over `file://` so MetaMask extension injection / origin permissions behave normally.
 *
 * Usage (from packages/SyncNode_R2_Final):
 *   npx tsx scripts/phase0BrowserProbeServe.ts
 * Then open http://127.0.0.1:8765/phase0-browser-probe.html
 *
 * Does not broadcast, does not touch formal allowlist.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = __dirname;
const port = Number(process.env.PHASE0_PROBE_PORT ?? "8765");
const host = process.env.PHASE0_PROBE_HOST ?? "127.0.0.1";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${host}:${port}`);
  let pathname = url.pathname === "/" ? "/phase0-browser-probe.html" : url.pathname;
  // Prevent path escape
  pathname = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(root, pathname);
  if (!filePath.startsWith(root)) {
    res.writeHead(403).end("forbidden");
    return;
  }
  try {
    const body = await readFile(filePath);
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME[ext] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
});

server.listen(port, host, () => {
  console.log(
    JSON.stringify(
      {
        serve: `http://${host}:${port}/phase0-browser-probe.html`,
        avoid: "file:// (extension injection / origin may skew MetaMask results)",
        broadcast: false,
        formalAllowlistUntouched: true,
        note: "wallet_getCapabilities + atomicBatch ≠ project delegate / EntryPoint / Paymaster proof",
      },
      null,
      2,
    ),
  );
});
