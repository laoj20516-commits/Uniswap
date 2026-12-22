import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

const files = new Map([['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']],
  ['/app.css', ['app.css', 'text/css']], ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json']],
  ['/apple-touch-icon.png', ['apple-touch-icon.png', 'image/png']]]);
const rawId = process.env.SYNCNODE_TRON_WC_PROJECT_ID;
if (rawId && !/^[a-f0-9]{32}$/i.test(rawId)) throw Error('Invalid WalletConnect Project ID');
const port = Number(process.env.SYNCNODE_TRON_PORT || 8838);
const host = process.env.SYNCNODE_TRON_BIND === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';

const server = createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('content-security-policy', [
    "default-src 'self'", "script-src 'self' blob:", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'",
    "connect-src 'self' https://api.trongrid.io https://nile.trongrid.io https://*.walletconnect.com https://*.walletconnect.org https://*.reown.com wss://*.walletconnect.org wss://*.walletconnect.com wss://*.reown.com",
    'frame-src https://*.walletconnect.com https://*.walletconnect.org https://*.reown.com',
  ].join('; '));
  if (req.method !== 'GET') return res.writeHead(405, {allow: 'GET'}).end();
  if (req.url === '/config.json') return res.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify({projectId: rawId ?? null}));
  if (req.url === '/health') return res.writeHead(200, {'content-type': 'application/json'}).end('{"ready":true}');
  const chunk = /^\/chunk-[A-Z0-9]+\.js$/.test(req.url || '');
  const file = files.get(req.url) ?? (chunk ? [req.url.slice(1), 'text/javascript'] : null);
  if (!file) return res.writeHead(404).end();
  try {
    const content = await readFile(new URL('./dist/' + file[0], import.meta.url));
    res.writeHead(200, {'content-type': file[1].startsWith('image/') ? file[1] : file[1] + '; charset=utf-8'}).end(content);
  } catch {
    res.writeHead(503).end('Run npm run build before starting.');
  }
});
server.listen(port, host, () => console.log('SyncNode TRON wallet listening on ' + host + ':' + server.address().port));
