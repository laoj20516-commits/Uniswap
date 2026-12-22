import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Serves only the inspector page and the browser-safe wallet modules it imports. No proxy, no RPC, no write routes.
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.INSPECTOR_PORT ?? 8766);
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const FILES = {
  '/':'tools/wallet-inspector.html',
  '/src/constants.mjs':'src/constants.mjs',
  ...Object.fromEntries(['catalog', 'discovery', 'inspect', 'network', 'events', 'registry'].map(n => [`/src/wallet/${n}.mjs`, `src/wallet/${n}.mjs`])),
};

const server = http.createServer((req, res) => {
  if (!HOSTS.has(req.headers.host ?? '') || req.method !== 'GET') { res.writeHead(421).end(); return; }
  const file = FILES[new URL(req.url, 'http://x').pathname];
  if (!file) { res.writeHead(404).end(); return; }
  res.writeHead(200, {
    'content-type':file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
    'cache-control':'no-store',
    'x-content-type-options':'nosniff',
  }).end(fs.readFileSync(path.join(root, file)));
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(JSON.stringify({ serve:`http://127.0.0.1:${PORT}/`, readOnly:true, signs:false, broadcasts:false,
    note:'Open in the Chrome profile where TronLink is installed; Cursor built-in browser has no wallet extension.' }, null, 2));
});
