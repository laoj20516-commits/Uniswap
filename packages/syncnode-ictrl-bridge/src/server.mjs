import http from 'node:http';
import { createWorkflow } from './workflow.mjs';
import { resolveBridgeRuntime } from './resolve-adapter.mjs';

// Development-only server. Never expose publicly or attach to production keys.
if (process.env.NODE_ENV === 'production') throw Error('DEVELOPMENT_SERVER_ONLY');

const runtime = await resolveBridgeRuntime();
const workflow = createWorkflow({ adapter: runtime.adapter });
const r545 = runtime.r545;
const port = Number(process.env.PORT || 8794);

async function readJson(req, limit = 16384) {
  let raw = '';
  for await (const part of req) {
    raw += part;
    if (raw.length > limit) throw Object.assign(Error('TOO_LARGE'), { status: 413 });
  }
  return raw ? JSON.parse(raw) : {};
}

http.createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  const send = (status, obj) => {
    res.statusCode = status;
    res.end(JSON.stringify(obj));
  };
  try {
    const url = req.url || '/';

    if (req.method === 'GET' && url === '/health') {
      const h = await r545.health();
      return send(200, {
        ...h,
        bridge: true,
        mode: runtime.mode,
        realDeviceVerified: runtime.realDeviceVerified === true,
      });
    }
    if (req.method === 'GET' && url.startsWith('/tasks/')) {
      const t = workflow.get(decodeURIComponent(url.slice(7)));
      return send(t ? 200 : 404, t || { error: 'NOT_FOUND' });
    }
    if (req.method === 'POST' && url === '/tasks') {
      const body = await readJson(req);
      return send(200, await workflow.start(body));
    }

    // R5.45 iCTRL HTTP contract
    if (req.method === 'GET' && url === '/session') return send(200, await r545.session());
    if (req.method === 'POST' && url === '/session/discover') return send(200, await r545.session());
    if (req.method === 'POST' && url === '/activateApp') {
      return send(200, await r545.activateApp(await readJson(req)));
    }
    if (req.method === 'POST' && url === '/snapshot') {
      return send(200, await r545.snapshot(await readJson(req)));
    }
    if (req.method === 'POST' && url === '/find') {
      return send(200, await r545.find(await readJson(req)));
    }
    if (req.method === 'POST' && url === '/tap') {
      return send(200, await r545.tap(await readJson(req)));
    }

    return send(404, { error: 'NOT_FOUND' });
  } catch (e) {
    return send(e.status || 400, {
      error: e.message,
      code: e.code || null,
      mode: runtime.mode,
    });
  }
}).listen(port, '127.0.0.1', () => {
  console.log(JSON.stringify({
    listen: `http://127.0.0.1:${port}`,
    mode: runtime.mode,
    realDeviceVerified: runtime.realDeviceVerified === true,
    runnerId: runtime.injection?.manifest?.runnerId || null,
    note: runtime.mode === 'MOCK_ONLY'
      ? 'Mock only. Set SYNCNODE_ICTRL_VERIFIED_MANIFEST to inject RealIctrlAdapter.'
      : 'RealIctrlAdapter injected from verified manifest.',
  }));
});
