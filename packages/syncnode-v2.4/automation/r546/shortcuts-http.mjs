/**
 * Express router for R5.46 iPhone Shortcuts HTTPS surface.
 * Optional R5.45 nav handoff routes are separate (SYNCNODE_R546_R545_HANDOFF=1).
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { createShortcutsMigrationService } from './shortcuts-migration-service.mjs';
import {
  createR546ToR545NavHandoff,
  isR546R545HandoffEnabled,
  isR546AutoR545NavEnabled,
} from './r545-nav-handoff.mjs';

const digestOf = (value) => createHash('sha256').update(String(value)).digest();
const sameSecret = (given, expected) => timingSafeEqual(digestOf(given), digestOf(expected));

function sendErr(res, e) {
  const code = e.code || 'SHORTCUTS_ERROR';
  const status = code === 'TASK_NOT_FOUND' ? 404
    : code === 'TASK_EXPIRED' ? 410
      : code === 'CLIENT_NONCE_FORBIDDEN' || code === 'NONCE_MISMATCH' || code === 'PLAN_HASH_MISMATCH' ? 403
        : code === 'OWNER_REQUIRED' || code === 'TASK_REQUIRED' || code === 'BAD_STATE' || code === 'TASK_EXISTS' ? 400
          : 500;
  res.status(status).json({
    accepted: false,
    error: String(e.message || e),
    code,
  });
}

/**
 * @param {object} [opts]
 * @param {ReturnType<typeof createShortcutsMigrationService>} [opts.service]
 * @param {string} [opts.token] bearer token; empty = open (lab / same-origin PWA)
 * @param {string|null} [opts.pinnedOwnerBase58] wallet A shown on PWA (optional)
 * @param {boolean} [opts.r545Handoff] mount R546→R545 nav handoff routes
 * @param {object} [opts.r545HandoffDeps] deps for createR546ToR545NavHandoff
 */
export function createShortcutsRouter(opts = {}) {
  const service = opts.service || createShortcutsMigrationService(opts);
  const token = opts.token ?? process.env.SYNCNODE_SHORTCUTS_TOKEN ?? '';
  const pinnedOwnerBase58 = opts.pinnedOwnerBase58
    || process.env.DEVICE_APPROVAL_OWNER
    || process.env.R545_OWNER_BASE58
    || null;
  const autoNavRequested = opts.autoR545Nav === true || isR546AutoR545NavEnabled();
  const handoffEnabled = opts.r545Handoff === true
    || (opts.r545Handoff !== false && (isR546R545HandoffEnabled() || autoNavRequested));
  const handoff = handoffEnabled
    ? (opts.r545HandoffInstance || createR546ToR545NavHandoff({
      shortcutsService: service,
      ...(opts.r545HandoffDeps || {}),
    }))
    : null;
  const autoNav = Boolean(handoff && autoNavRequested);
  const router = Router();

  router.use((req, res, next) => {
    if (!token) return next();
    const auth = String(req.headers.authorization || '');
    const hdr = String(req.headers['x-syncnode-shortcuts-token'] || '');
    const ok = sameSecret(auth, `Bearer ${token}`) || sameSecret(hdr, token);
    if (!ok) {
      return res.status(401).json({ accepted: false, code: 'UNAUTHORIZED', error: 'Shortcuts token required' });
    }
    return next();
  });

  router.get('/health', (_req, res) => {
    res.json({
      ...service.health(),
      entry: 'safari-pwa',
      tokenRequired: Boolean(token),
      walletABound: Boolean(pinnedOwnerBase58),
      r545NavHandoff: {
        enabled: Boolean(handoff),
        autoTrigger: Boolean(autoNav),
        note: 'Separate track from R5.46 claims; screen automation is R5.45 only',
      },
    });
  });

  /** Public-ish wallet A display for PWA (no secrets). */
  router.get('/wallet-a', (_req, res) => {
    if (!pinnedOwnerBase58) {
      return res.status(404).json({
        ok: false,
        code: 'WALLET_A_UNBOUND',
        error: 'Set DEVICE_APPROVAL_OWNER or R545_OWNER_BASE58 for PWA wallet A',
      });
    }
    const a = String(pinnedOwnerBase58);
    res.json({
      ok: true,
      ownerBase58: a,
      display: a.length > 12 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a,
    });
  });

  router.post('/migration/start', (req, res) => {
    try {
      const out = service.start(req.body || {});
      res.status(201).json(out);
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/migration/authorize', async (req, res) => {
    try {
      const out = service.authorize(req.body || {});
      let auto = null;
      if (autoNav && handoff) {
        // Schedule R5.45 nav; authorize body keeps claims.uiAutomation/ictrlNav false.
        auto = handoff.scheduleAutoNav(out.taskId);
      }
      res.json({
        ...out,
        r545Handoff: handoff
          ? {
            enabled: true,
            autoTrigger: autoNav,
            auto,
            status: handoff.status(out.taskId).status,
            triggerPath: `/api/shortcuts/migration/${out.taskId}/r545-nav`,
          }
          : { enabled: false },
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.get('/migration/:taskId/status', (req, res) => {
    try {
      const out = service.status(req.params.taskId);
      res.json({
        ...out,
        r545Handoff: handoff ? handoff.status(req.params.taskId) : { enabled: false, status: 'DISABLED' },
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/migration/:taskId/opened-tronlink', async (req, res) => {
    try {
      const out = service.markOpenedTronLink(req.params.taskId);
      let auto = null;
      if (autoNav && handoff) {
        // No-op if authorize already queued/running/completed.
        auto = handoff.scheduleAutoNav(out.taskId);
      }
      res.json({
        ...out,
        r545Handoff: handoff
          ? { enabled: true, autoTrigger: autoNav, auto, status: handoff.status(out.taskId) }
          : { enabled: false },
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  if (handoff) {
    router.get('/migration/:taskId/r545-nav', (req, res) => {
      res.json(handoff.status(req.params.taskId));
    });
    router.post('/migration/:taskId/r545-nav', async (req, res) => {
      try {
        const out = await handoff.triggerNav(req.params.taskId, req.body || {});
        res.json(out);
      } catch (e) {
        const code = e.code || 'R545_HANDOFF_ERROR';
        const status = code === 'BAD_STATE' || code === 'TASK_REQUIRED' ? 400
          : code === 'TASK_NOT_FOUND' ? 404
            : code === 'ICTRL_FAIL_CLOSED' || code === 'PWA_FALLBACK_REJECTED' || code === 'NAV_BLOCKED' || String(code).includes('ICTRL') ? 409
              : 500;
        res.status(status).json({
          accepted: false,
          error: String(e.message || e),
          code,
          handoff: e.handoff || handoff.status(req.params.taskId),
          NAV_ONLY_COMPLETE: false,
          V3_EXPORT_SUCCESS: false,
          PRODUCTION_E2E_SUCCESS: false,
        });
      }
    });
  }

  return { router, service, handoff };
}

/**
 * Mount under Express app at /api/shortcuts
 */
export function mountShortcutsApi(app, opts = {}) {
  const { router, service, handoff } = createShortcutsRouter(opts);
  app.use('/api/shortcuts', router);
  return { service, handoff };
}
