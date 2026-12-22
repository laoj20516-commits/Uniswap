/**
 * Bridge :4174 Lab API to syncnode-v2.4 ESM mock service (v1.1).
 */
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const serviceUrl = pathToFileURL(
  path.resolve(__dirname, '../../../../syncnode-v2.4/server/lab/mock-lab-service.mjs'),
).href;

let servicePromise;

function getService() {
  if (!servicePromise) {
    const persistPath = path.join(
      process.env.LOCALAPPDATA || process.env.TEMP || 'D:\\tmp',
      'SyncNode',
      'lab',
      'mock-store-4174.json',
    );
    servicePromise = import(serviceUrl).then(({ createMockLabService }) =>
      createMockLabService({ persistPath }),
    );
  }
  return servicePromise;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function json(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
  });
  res.end(body);
}

function createLabApiHandler() {
  return async function handleLabApi(req, res) {
    const url = (req.url || '').split('?')[0];
    if (!url.startsWith('/api/lab')) return false;
    const p = url.slice('/api/lab'.length) || '/';
    const service = await getService();
    try {
      if (req.method === 'GET' && p === '/health') {
        json(res, 200, service.health());
        return true;
      }
      if (req.method === 'GET' && p === '/accounts') {
        json(res, 200, { accounts: service.listAccounts(), FINAL_RELEASE: 'BLOCKED' });
        return true;
      }
      if (req.method === 'GET' && p === '/console') {
        json(res, 200, service.consoleSnapshot());
        return true;
      }
      if (req.method === 'POST' && p === '/login') {
        const body = await readBody(req);
        json(res, 200, { ok: true, ...service.login(body), FINAL_RELEASE: 'BLOCKED' });
        return true;
      }
      if (req.method === 'GET' && p === '/session') {
        json(res, 200, {
          ok: true,
          session: service.session(req.headers.authorization),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'POST' && p === '/logout') {
        await readBody(req).catch(() => ({}));
        json(res, 200, { ...service.logout(req.headers.authorization), FINAL_RELEASE: 'BLOCKED' });
        return true;
      }
      if (req.method === 'POST' && p === '/connect') {
        await readBody(req).catch(() => ({}));
        json(res, 200, {
          ok: true,
          ...service.connect(req.headers.authorization),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'POST' && p === '/disconnect') {
        await readBody(req).catch(() => ({}));
        json(res, 200, {
          ...service.disconnect(req.headers.authorization),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'GET' && p === '/device/status') {
        json(res, 200, {
          ok: true,
          device: service.deviceStatus(req.headers.authorization),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'POST' && p === '/device/bind') {
        const body = await readBody(req);
        json(res, 200, {
          ok: true,
          device: service.bindDevice(req.headers.authorization, body),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'POST' && p === '/device/revoke') {
        await readBody(req).catch(() => ({}));
        json(res, 200, {
          ok: true,
          device: service.revokeDevice(req.headers.authorization),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'POST' && p === '/approval') {
        const body = await readBody(req);
        json(res, 200, {
          ok: true,
          approval: service.approval(req.headers.authorization, body),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'GET' && p === '/permissions') {
        json(res, 200, {
          ok: true,
          permissions: service.permissions(req.headers.authorization),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'POST' && p === '/permissions') {
        const body = await readBody(req);
        json(res, 200, {
          ok: true,
          ...service.setPermission(req.headers.authorization, body),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'GET' && p === '/keyvault') {
        json(res, 200, {
          ok: true,
          keyVault: service.keyVault(req.headers.authorization),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'POST' && p === '/simulate') {
        const body = await readBody(req);
        json(res, 200, {
          ok: true,
          result: service.simulate(req.headers.authorization, body),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      if (req.method === 'GET' && p === '/audit') {
        const q = new URL(req.url, 'http://127.0.0.1').searchParams;
        json(res, 200, {
          ok: true,
          audit: service.listAudit({ limit: q.get('limit') || 50 }),
          FINAL_RELEASE: 'BLOCKED',
        });
        return true;
      }
      json(res, 404, { ok: false, error: 'Not found', code: 'LAB_NOT_FOUND' });
      return true;
    } catch (e) {
      json(res, e.status || 400, {
        ok: false,
        error: String(e.message || e),
        code: e.code || 'LAB_ERROR',
        FINAL_RELEASE: 'BLOCKED',
      });
      return true;
    }
  };
}

module.exports = { createLabApiHandler };
