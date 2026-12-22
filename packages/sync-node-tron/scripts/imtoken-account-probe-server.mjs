// Serves the imToken SyncAccount probe page. Default bind is loopback; pass --host <LAN IP> explicitly so a
// phone on the same network can open it. Nothing here reads keys or talks to a chain: the account comes from
// --account or the public fields of cache/nile-passkey-state.json.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';

const require = createRequire(import.meta.url);
const { normalizeTronAddress } = require('./tron-address.cjs');

const PORT = 8793;
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name) => (args.indexOf(name) >= 0 ? args[args.indexOf(name) + 1] : undefined);

const host = arg('--host') ?? '127.0.0.1';
if (!host || host === '0.0.0.0' || host === '::') {
  console.error('Refusing to bind all interfaces; pass a specific --host address');
  process.exit(1);
}

function accountFromState() {
  const file = path.join(here, '..', 'cache', 'nile-passkey-state.json');
  let state;
  try {
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`Cannot read ${path.relative(process.cwd(), file)}: ${e.message}`);
    return undefined;
  }
  if (state.chainId !== NILE.chainId) {
    console.error('Passkey state is not for Nile');
    return undefined;
  }
  return state.account?.hex41;
}

const account = normalizeTronAddress(arg('--account') ?? accountFromState() ?? '');
if (!account) {
  console.error('No SyncAccount: pass --account <T… address> or run the Nile passkey round first');
  process.exit(1);
}
const config = JSON.stringify({ chainId: NILE.chainId, accountHex41: account.hex41, accountBase58: account.base58 });

const routes = {
  '/': ['imtoken-account-probe.html', 'text/html; charset=utf-8'],
  '/imtoken-account-probe.mjs': ['imtoken-account-probe.mjs', 'text/javascript; charset=utf-8'],
  '/imtoken-account-probe-core.mjs': ['imtoken-account-probe-core.mjs', 'text/javascript; charset=utf-8'],
  '/gov-core.mjs': ['gov-core.mjs', 'text/javascript; charset=utf-8'],
  '/vendor/ethers.umd.min.js': [path.join('..', 'node_modules', 'ethers', 'dist', 'ethers.umd.min.js'), 'text/javascript; charset=utf-8'],
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://probe.local');
  const route = routes[url.pathname];
  const isFavicon = url.pathname === '/favicon.ico';
  const known = !!route || url.pathname === '/config.json';
  console.log(new Date().toISOString(), req.socket.remoteAddress, req.method, url.pathname, known ? 'ok' : isFavicon ? '204' : '404');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  if (isFavicon) {
    res.writeHead(204, { 'Cache-Control': 'max-age=86400' }).end();
    return;
  }
  if (!known) {
    res.writeHead(404).end();
    return;
  }
  let body;
  let type = 'application/json; charset=utf-8';
  if (route) {
    try {
      body = fs.readFileSync(path.join(here, route[0]));
    } catch {
      res.writeHead(500).end('missing asset; run npm ci first');
      return;
    }
    type = route[1];
  } else {
    body = config;
  }
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    // connect-src stays open because the wallet-injected tronWeb issues its own node requests from this page.
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src *; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  });
  res.end(req.method === 'HEAD' ? undefined : body);
});

server.listen(PORT, host, () => console.log(`imToken SyncAccount probe on http://${host}:${PORT}/ (account ${account.base58})`));
