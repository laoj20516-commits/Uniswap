/**
 * Express mount: phone announces reachable OpenMinis host:8200 + network setup hints.
 */
import { Router } from 'express';
import {
  announceIctrlHosts,
  listIctrlAnnouncements,
  defaultAnnounceStorePath,
} from './ictrl-announce-store.mjs';
import { buildIctrlNetworkHint } from './ictrl-network-hint.mjs';

export function createIctrlAnnounceRouter(opts = {}) {
  const storePath = opts.storePath || defaultAnnounceStorePath();
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      role: 'ICTRL_ANNOUNCE',
      port: 8200,
      note: 'Phone PWA announces LAN/Tailscale IP; Windows watch probes GET /schema',
      setup: '/pwa/ictrl-setup.html',
      networkHint: '/api/ictrl/network-hint',
    });
  });

  router.get('/endpoint', (_req, res) => {
    res.json(listIctrlAnnouncements({ storePath }));
  });

  /** Public setup hints (SSID name + Tailscale join). Password only if EXPOSE_WIFI_KEY=1. */
  router.get('/network-hint', (_req, res) => {
    try {
      res.json(buildIctrlNetworkHint());
    } catch (e) {
      res.status(500).json({
        ok: false,
        code: 'ICTRL_NETWORK_HINT_FAILED',
        error: String(e.message || e),
      });
    }
  });

  router.post('/announce', (req, res) => {
    try {
      const body = req.body || {};
      const out = announceIctrlHosts({
        ...body,
        userAgent: body.userAgent || req.get('user-agent') || null,
      }, { storePath });
      res.status(201).json(out);
    } catch (e) {
      res.status(e.code === 'ICTRL_ANNOUNCE_EMPTY' ? 400 : 500).json({
        ok: false,
        code: e.code || 'ICTRL_ANNOUNCE_FAILED',
        error: String(e.message || e),
      });
    }
  });

  return router;
}

export function mountIctrlAnnounceApi(app, opts = {}) {
  app.use('/api/ictrl', createIctrlAnnounceRouter(opts));
}
