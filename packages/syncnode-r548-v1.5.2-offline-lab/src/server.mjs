import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApprovalService, ApprovalError } from './approval-service.mjs';
import { createMockWallet, createMockHolder } from './mocks.mjs';
import { createSyntheticMaterial, sealVault, VaultError } from './keyvault.mjs';
import { deriveGates } from './gstate.mjs';
import { LAB_NETWORK, assertRealFlowInput, IsolationError } from './guard.mjs';
import { safeStringify } from './redact.mjs';

const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' };

/**
 * Offline lab server. Loopback only. relayDown simulates a relay outage so clients can
 * exercise the COMM_ERROR path without touching any real relay.
 */
export function createLabServer({ storePath, ttlMs, offlineAfterMs, log = () => {} } = {}) {
  const service = createApprovalService({ storePath, ttlMs, log });
  let relayDown = false;

  function session() {
    let wallet = service.getMeta('wallet');
    let holder = service.getMeta('holder');
    if (!wallet) service.setMeta('wallet', (wallet = createMockWallet()));
    if (!holder) service.setMeta('holder', (holder = createMockHolder()));
    return { wallet, holder };
  }

  async function body(req) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    if (!chunks.length) return {};
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new ApprovalError('BODY_NOT_JSON');
    }
  }

  function send(res, status, data) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(data));
  }

  const RELAY_ROUTES = /^\/api\/(approval|holder)\//;

  async function route(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    const m = req.method;

    if (relayDown && RELAY_ROUTES.test(p)) return send(res, 503, { code: 'DEVICE_RELAY_UNAVAILABLE' });

    if (m === 'GET' && p === '/api/health') return send(res, 200, { ok: true, lab: true, network: LAB_NETWORK, PRODUCTION_E2E_SUCCESS: false });
    if (m === 'POST' && p === '/api/session') {
      const { wallet, holder } = session();
      return send(res, 200, { wallet, holder: { deviceId: holder.deviceId, label: holder.label } });
    }
    if (m === 'POST' && p === '/api/lab/relay') {
      relayDown = (await body(req)).down === true;
      return send(res, 200, { relayDown });
    }
    if (m === 'GET' && p === '/api/lab/bad-json') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end('<html>not json</html>');
    }

    if (m === 'POST' && p === '/api/approval/request') {
      const { wallet, holder } = session();
      const { idempotencyKey } = await body(req);
      return send(res, 200, service.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId, idempotencyKey }));
    }
    const diag = p.match(/^\/api\/approval\/([0-9a-f-]{36})\/diagnose$/);
    if (m === 'GET' && diag) {
      const clientWaitElapsed = url.searchParams.get('clientWaitElapsed') === '1';
      const result = service.diagnose(diag[1], { clientWaitElapsed, offlineAfterMs });
      return send(res, 200, { request: service.getRequest(diag[1]), diagnosis: result });
    }

    if (m === 'POST' && p === '/api/holder/heartbeat') {
      return send(res, 200, service.heartbeat(session().holder.deviceId));
    }
    if (m === 'GET' && p === '/api/holder/pending') {
      return send(res, 200, { pending: service.fetchPending(session().holder.deviceId) });
    }
    if (m === 'POST' && p === '/api/holder/decide') {
      const { id, decision } = await body(req);
      return send(res, 200, service.decide({ id, deviceId: session().holder.deviceId, decision }));
    }

    if (m === 'POST' && p === '/api/vault/init') {
      const { password } = await body(req);
      service.setVault(sealVault(createSyntheticMaterial(), password));
      return send(res, 200, service.vaultStatus());
    }
    if (m === 'GET' && p === '/api/gates') {
      return send(res, 200, deriveGates(service.snapshot(), session().wallet.id));
    }
    if (m === 'POST' && p === '/api/real-flow/check') {
      const { id } = await body(req);
      const approval = service.getRequest(id);
      assertRealFlowInput({ approval, account: session().wallet, network: LAB_NETWORK });
      return send(res, 200, { accepted: true });
    }

    if (m === 'GET') {
      const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
      const file = path.resolve(WEB_DIR, rel);
      if (file.startsWith(WEB_DIR + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
        return res.end(fs.readFileSync(file));
      }
    }
    return send(res, 404, { code: 'NOT_FOUND' });
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((e) => {
      const known = e instanceof ApprovalError || e instanceof IsolationError || e instanceof VaultError;
      const status = e instanceof IsolationError ? 403 : known ? e.status || 400 : 500;
      log({ event: 'REQUEST_FAILED', path: req.url, code: known ? e.code : 'INTERNAL_ERROR' });
      send(res, status, { code: known ? e.code : 'INTERNAL_ERROR' });
    });
  });
  return { server, service, safeLog: (x) => log(JSON.parse(safeStringify(x))) };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.LAB_PORT || 8799);
  const { server } = createLabServer({
    storePath: process.env.LAB_STORE || path.resolve('runtime', 'lab-state.json'),
    ttlMs: process.env.LAB_TTL_MS ? Number(process.env.LAB_TTL_MS) : undefined,
    offlineAfterMs: process.env.LAB_OFFLINE_MS ? Number(process.env.LAB_OFFLINE_MS) : undefined,
    log: (x) => process.stdout.write(`${safeStringify(x)}\n`),
  });
  server.listen(port, '127.0.0.1', () => process.stdout.write(`LAB_READY http://127.0.0.1:${port}\n`));
}
