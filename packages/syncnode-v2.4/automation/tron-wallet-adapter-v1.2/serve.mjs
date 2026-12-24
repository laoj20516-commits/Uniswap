import {createServer} from 'node:http';
import {resolveProjectId} from './config.mjs';
import {createAssetCache, etagMatches, pickEncoding} from './static-assets.mjs';
import {createV25Proxy, resolveV25ProxyConfig} from './v25-proxy.mjs';

const files = new Map([['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']],
  ['/app.css', ['app.css', 'text/css']], ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json']],
  ['/apple-touch-icon.png', ['apple-touch-icon.png', 'image/png']]]);
const {projectId, source: projectIdSource} = resolveProjectId(process.env);
const BASE_PATH = '/tron/';
const port = Number(process.env.SYNCNODE_TRON_PORT || 8838);
const host = process.env.SYNCNODE_TRON_BIND === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';
const v25Config = resolveV25ProxyConfig(process.env);
const v25Proxy = createV25Proxy(v25Config);
const loadAsset = createAssetCache();

const server = createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('content-security-policy', [
    "default-src 'self'", "script-src 'self' blob:", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'",
    "connect-src 'self' https://api.trongrid.io https://nile.trongrid.io https://*.walletconnect.com https://*.walletconnect.org https://*.reown.com wss://*.walletconnect.org wss://*.walletconnect.com wss://*.reown.com",
    'frame-src https://*.walletconnect.com https://*.walletconnect.org https://*.reown.com',
  ].join('; '));
  // index.html pins <base href="/tron/">. The public Tailscale mount strips that prefix before forwarding;
  // direct local and tailnet requests still carry it.
  const raw = req.url || '';
  const url = raw === BASE_PATH.slice(0, -1) ? '/' : raw.startsWith(BASE_PATH) ? raw.slice(BASE_PATH.length - 1) : raw;
  if (v25Proxy(req, res, url)) return;
  if (req.method !== 'GET') return res.writeHead(405, {allow: 'GET'}).end();
  if (url === '/config.json') return res.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify({projectId}));
  if (url === '/health') return res.writeHead(200, {'content-type': 'application/json'}).end('{"ready":true}');
  const chunk = /^\/chunk-[A-Z0-9]+\.js$/.test(url);
  const file = files.get(url) ?? (chunk ? [url.slice(1), 'text/javascript'] : null);
  if (!file) return res.writeHead(404).end();
  try {
    const asset = await loadAsset(new URL('./dist/' + file[0], import.meta.url), file[1]);
    const encoding = asset.variants.br ? pickEncoding(req.headers['accept-encoding']) : 'identity';
    const etag = encoding === 'identity' ? asset.etag : asset.etag.slice(0, -1) + '-' + encoding + '"';
    // Static code carries no secrets: let the browser keep it but revalidate every load, so the slow
    // public Funnel path answers 304 instead of resending the bundle, and a rebuild is picked up at once.
    const headers = {'cache-control': 'no-cache', etag, vary: 'Accept-Encoding'};
    if (etagMatches(req.headers['if-none-match'], etag)) return res.writeHead(304, headers).end();
    const body = asset.variants[encoding];
    res.writeHead(200, {...headers, 'content-type': file[1].startsWith('image/') ? file[1] : file[1] + '; charset=utf-8',
      'content-length': body.length, ...(encoding === 'identity' ? {} : {'content-encoding': encoding})}).end(body);
  } catch {
    res.writeHead(503).end('Run npm run build before starting.');
  }
});
server.listen(port, host, () => {
  console.log('SyncNode TRON wallet listening on ' + host + ':' + server.address().port);
  console.error('WalletConnect: ' + (projectId ? 'enabled (' + projectIdSource + ')' : 'disabled (' + projectIdSource + ' is empty)'));
  console.error('V2.5 lane proxy: ' + v25Config.target.origin + (v25Config.ca ? ' (pinned CA)' : ''));
});
