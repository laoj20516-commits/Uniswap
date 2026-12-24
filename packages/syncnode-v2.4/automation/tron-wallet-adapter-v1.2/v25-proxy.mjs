import {request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// Read-only lane sources; every /api write stays 405 in serve.mjs.
export const V25_PROXY_ROUTES = new Map([
  ['/api/r52/status', []],
  ['/api/lanes', ['owner']],
]);
const QUERY_VALUE = /^[A-Za-z0-9]{1,64}$/;
const FORWARDED_CREDENTIALS = ['authorization', 'cookie'];
const MAX_CREDENTIAL_LENGTH = 8192;
const DEFAULT_CA = fileURLToPath(new URL('../../certs/cert.pem', import.meta.url));

export function resolveV25ProxyConfig(env) {
  const target = new URL(env.SYNCNODE_V25_URL || 'https://127.0.0.1:8785');
  const caPath = env.SYNCNODE_V25_CA || DEFAULT_CA;
  const ca = target.protocol === 'https:' && existsSync(caPath) ? readFileSync(caPath) : undefined;
  return {target, ca};
}

function sendJson(res, status, body) {
  res.writeHead(status, {'content-type': 'application/json; charset=utf-8'}).end(JSON.stringify(body));
}

// Returns false when the path is not a proxied route so serve.mjs keeps its own 404/405 handling.
export function createV25Proxy({target, ca, timeoutMs = 10_000}) {
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
  return function proxy(req, res, url) {
    const parsed = new URL(url, 'http://page.invalid');
    const allowed = V25_PROXY_ROUTES.get(parsed.pathname);
    if (!allowed) return false;
    if (req.method !== 'GET') {
      res.writeHead(405, {allow: 'GET'}).end();
      return true;
    }
    const query = new URLSearchParams();
    for (const [key, value] of parsed.searchParams) {
      if (!allowed.includes(key) || !QUERY_VALUE.test(value) || query.has(key)) {
        sendJson(res, 400, {error: 'Invalid query'});
        return true;
      }
      query.set(key, value);
    }
    const headers = {accept: 'application/json'};
    for (const name of FORWARDED_CREDENTIALS) {
      const value = req.headers[name];
      if (typeof value !== 'string' || !value) continue;
      if (value.length > MAX_CREDENTIAL_LENGTH) {
        sendJson(res, 431, {error: 'Credential header too large'});
        return true;
      }
      headers[name] = value;
    }
    const upstreamUrl = new URL(parsed.pathname + (query.size ? '?' + query : ''), target);
    const upstream = send(upstreamUrl, {method: 'GET', headers, ca, timeout: timeoutMs}, response => {
      res.writeHead(response.statusCode || 502, {
        'content-type': response.headers['content-type'] || 'application/json; charset=utf-8',
      });
      response.pipe(res);
    });
    upstream.on('timeout', () => upstream.destroy(Object.assign(Error('V25_TIMEOUT'), {status: 504})));
    upstream.on('error', error => {
      if (!res.headersSent) sendJson(res, error.status || 502, {error: error.status === 504 ? 'V25_TIMEOUT' : 'V25_UNAVAILABLE'});
      else res.destroy();
    });
    upstream.end();
    return true;
  };
}
