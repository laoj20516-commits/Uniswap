/**
 * Mount SyncNode Lab Mock APIs under /api/lab/* (v1.1)
 */
import { Router } from 'express';
import path from 'node:path';
import os from 'node:os';
import { createMockLabService } from './mock-lab-service.mjs';

function sendErr(res, e) {
  const status =
    e.status ||
    (e.code === 'LAB_SESSION_REQUIRED' || e.code === 'LAB_SESSION_EXPIRED' ? 401 : 400);
  res.status(status).json({
    ok: false,
    error: String(e.message || e),
    code: e.code || 'LAB_ERROR',
    FINAL_RELEASE: 'BLOCKED',
  });
}

/**
 * @param {import('express').Express} app
 * @param {{ service?: ReturnType<typeof createMockLabService>, persistPath?: string }} [opts]
 */
export function mountLabApi(app, opts = {}) {
  const persistPath =
    opts.persistPath ||
    process.env.SYNCNODE_LAB_PERSIST ||
    path.join(process.env.LOCALAPPDATA || process.env.HOME || os.homedir(), 'SyncNode', 'lab', 'mock-store.json');
  const service = opts.service || createMockLabService({ ...opts, persistPath });
  const router = Router();

  router.get('/health', (_req, res) => res.json(service.health()));
  router.get('/accounts', (_req, res) =>
    res.json({ accounts: service.listAccounts(), FINAL_RELEASE: 'BLOCKED' }),
  );
  router.get('/console', (_req, res) => res.json(service.consoleSnapshot()));

  router.post('/login', (req, res) => {
    try {
      res.json({ ok: true, ...service.login(req.body || {}), FINAL_RELEASE: 'BLOCKED' });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.get('/session', (req, res) => {
    try {
      res.json({ ok: true, session: service.session(req.get('authorization')), FINAL_RELEASE: 'BLOCKED' });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/logout', (req, res) => {
    try {
      res.json({ ...service.logout(req.get('authorization')), FINAL_RELEASE: 'BLOCKED' });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/connect', (req, res) => {
    try {
      res.json({ ok: true, ...service.connect(req.get('authorization')), FINAL_RELEASE: 'BLOCKED' });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/disconnect', (req, res) => {
    try {
      res.json({ ...service.disconnect(req.get('authorization')), FINAL_RELEASE: 'BLOCKED' });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.get('/device/status', (req, res) => {
    try {
      res.json({
        ok: true,
        device: service.deviceStatus(req.get('authorization')),
        FINAL_RELEASE: 'BLOCKED',
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/device/bind', (req, res) => {
    try {
      res.json({
        ok: true,
        device: service.bindDevice(req.get('authorization'), req.body || {}),
        FINAL_RELEASE: 'BLOCKED',
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/device/revoke', (req, res) => {
    try {
      res.json({
        ok: true,
        device: service.revokeDevice(req.get('authorization')),
        FINAL_RELEASE: 'BLOCKED',
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/approval', (req, res) => {
    try {
      res.json({
        ok: true,
        approval: service.approval(req.get('authorization'), req.body || {}),
        FINAL_RELEASE: 'BLOCKED',
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.get('/permissions', (req, res) => {
    try {
      res.json({
        ok: true,
        permissions: service.permissions(req.get('authorization')),
        FINAL_RELEASE: 'BLOCKED',
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/permissions', (req, res) => {
    try {
      res.json({
        ok: true,
        ...service.setPermission(req.get('authorization'), req.body || {}),
        FINAL_RELEASE: 'BLOCKED',
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.get('/keyvault', (req, res) => {
    try {
      res.json({
        ok: true,
        keyVault: service.keyVault(req.get('authorization')),
        FINAL_RELEASE: 'BLOCKED',
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/simulate', (req, res) => {
    try {
      res.json({
        ok: true,
        result: service.simulate(req.get('authorization'), req.body || {}),
        FINAL_RELEASE: 'BLOCKED',
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.get('/audit', (req, res) => {
    const limit = Number(req.query.limit || 50);
    res.json({
      ok: true,
      audit: service.listAudit({ limit }),
      FINAL_RELEASE: 'BLOCKED',
    });
  });

  app.use('/api/lab', router);
  return service;
}
