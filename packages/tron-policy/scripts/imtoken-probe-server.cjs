// Serves only the imToken probe page. Default bind is loopback; pass --host <LAN IP> explicitly so a
// phone on the same network can open it. Nothing here reads keys or talks to a chain.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');

const PORT = 8772;
const args = process.argv.slice(2);
const hostIndex = args.indexOf('--host');
const host = hostIndex >= 0 ? args[hostIndex + 1] : '127.0.0.1';
if (!host || host === '0.0.0.0' || host === '::') {
  console.error('Refusing to bind all interfaces; pass a specific --host address');
  process.exit(1);
}

const here = __dirname;
const routes = {
  '/': ['imtoken-probe.html', 'text/html; charset=utf-8'],
  '/imtoken-probe.mjs': ['imtoken-probe.mjs', 'text/javascript; charset=utf-8'],
  '/imtoken-probe-core.mjs': ['imtoken-probe-core.mjs', 'text/javascript; charset=utf-8'],
  '/vendor/ethers.umd.min.js': [path.join('..', 'node_modules', 'ethers', 'dist', 'ethers.umd.min.js'), 'text/javascript; charset=utf-8'],
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://probe.local');
  const route = routes[url.pathname];
  console.log(new Date().toISOString(), req.socket.remoteAddress, req.method, url.pathname, route ? 'ok' : '404');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  if (!route) {
    res.writeHead(404).end();
    return;
  }
  let body;
  try {
    body = fs.readFileSync(path.join(here, route[0]));
  } catch {
    res.writeHead(500).end('missing asset; run npm ci first');
    return;
  }
  res.writeHead(200, {
    'Content-Type': route[1],
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    // connect-src stays open because the wallet-injected tronWeb issues its own node requests from this page.
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src *; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  });
  res.end(req.method === 'HEAD' ? undefined : body);
});

server.listen(PORT, host, () => console.log(`imToken probe on http://${host}:${PORT}/`));
