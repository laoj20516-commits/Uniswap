/**
 * Express router for R5.48 on-chain authorize (TronLink sign adapter).
 */
import { Router } from 'express';
import { createR548Service } from './service.mjs';
import { verifyPhoneNetwork } from './phone-network.mjs';

function sendErr(res, e) {
  const code = e.code || 'R548_ERROR';
  const status = code === 'EVIDENCE_BUSY' ? 503
    : code === 'NOT_FOUND' || code === 'UNKNOWN_ACTION' ? 404
    : code === 'EXPIRED' ? 410
      : code === 'OWNER_MISMATCH' || code === 'WALLET_A_MISMATCH' || code === 'TX_REQUIRED'
        || code === 'ACCOUNT_REQUIRED' || code === 'SIGNER_REQUIRED' || code === 'HTTPS_REQUIRED'
        || code === 'SIGNATURE_MISSING' || code === 'TXID_MISMATCH'
        || code === 'BROADCAST_FORBIDDEN_FROM_CLIENT' || code === 'ACTIVE3_ALREADY'
        || code === 'PREPARE_REFUSED' || code === 'SIGNER_MISMATCH' ? 400
        : 400;
  res.status(status).json({
    accepted: false,
    ok: false,
    error: String(e.message || e),
    code,
  });
}

export function createR548Router(opts = {}) {
  const service = opts.service || createR548Service(opts);
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json(service.health());
  });

  router.post('/in-dapp/bind', async (req, res) => {
    try {
      // The public phone API is mounted before the general origin middleware.
      if (!opts.origin || req.get('origin') !== opts.origin || !req.is('application/json')) {
        return res.status(403).json({ ok: false, code: 'ORIGIN_DENIED' });
      }
      res.status(201).json(await service.bindPhone(req.body || {}, { waitForEvidence: true }));
    } catch (e) { sendErr(res, e); }
  });

  /**
   * After V2.5 /api/session succeeds: attach ownershipVerified to the R5.48 routing binding.
   * Requires Bearer token; never trusts client-only claims.
   */
  router.post('/in-dapp/owner-session', (req, res) => {
    try {
      if (!opts.origin || req.get('origin') !== opts.origin || !req.is('application/json')) {
        return res.status(403).json({ ok: false, code: 'ORIGIN_DENIED' });
      }
      const out = service.markOwnerSessionVerified({
        ...(req.body || {}),
        authorization: req.get('authorization'),
      });
      res.status(201).json({
        ...out,
        source: 'V25_OWNER_SESSION',
        PRODUCTION_E2E_SUCCESS: false,
      });
    } catch (e) { sendErr(res, e); }
  });

  /** Provider connect artifact (TronLink or WalletConnect Nile) — never from vision/robot. */
  router.post('/in-dapp/wallet-connection', async (req, res) => {
    try {
      if (!opts.origin || req.get('origin') !== opts.origin || !req.is('application/json')) {
        return res.status(403).json({ ok: false, code: 'ORIGIN_DENIED' });
      }
      const written = await service.recordWalletConnectionFromHttp(req.body || {});
      res.status(201).json({
        ok: true,
        source: written.pack?.source || 'TRONLINK_PROVIDER_CALLBACK',
        address: written.pack?.address,
        fileName: written.fileName,
        PRODUCTION_E2E_SUCCESS: false,
      });
    } catch (e) { sendErr(res, e); }
  });

  router.post('/in-dapp/network', async (req, res) => {
    try {
      if (!opts.origin || req.get('origin') !== opts.origin || !req.is('application/json')) {
        return res.status(403).json({ ok: false, code: 'ORIGIN_DENIED' });
      }
      res.json(await verifyPhoneNetwork(req.body || {}));
    } catch (e) { sendErr(res, e); }
  });

  router.get('/wallet-a', (_req, res) => {
    const w = service.walletA();
    if (!w.ok) {
      return res.status(404).json({
        ok: false,
        code: 'WALLET_A_UNBOUND',
        error: 'Set DEVICE_APPROVAL_OWNER or R545_OWNER_BASE58 for wallet A',
      });
    }
    res.json(w);
  });

  router.get('/chain-status', async (req, res) => {
    try {
      const owner = req.query.address || req.query.owner || undefined;
      res.json(await service.chainStatus(owner));
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/in-dapp/prepare', async (req, res) => {
    try {
      const out = await service.prepareInDapp(req.body || {});
      res.status(201).json(out);
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/in-dapp/signed', async (req, res) => {
    try {
      res.json(await service.acceptSignedTx(req.body || {}));
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/plan', (req, res) => {
    try {
      const plan = service.createPlan(req.body || {});
      res.status(201).json({ accepted: true, plan });
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/start', async (req, res) => {
    try {
      const out = await service.startAuthorize(req.body || {});
      res.status(201).json(out);
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/tronlink-callback', (req, res) => {
    try {
      res.json(service.handleCallback(req.body || {}));
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.get('/status/:actionId', (req, res) => {
    try {
      res.json(service.status(req.params.actionId));
    } catch (e) {
      sendErr(res, e);
    }
  });

  router.post('/policy/preview', (req, res) => {
    try {
      const { transfer, policy } = req.body || {};
      res.json(service.previewPolicy(transfer || {}, policy || {}));
    } catch (e) {
      sendErr(res, e);
    }
  });

  return { router, service };
}

export function mountR548Api(app, opts = {}) {
  const { router, service } = createR548Router(opts);
  app.use('/api/r548', router);
  return { service };
}
