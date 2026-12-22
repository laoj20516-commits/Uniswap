import { base58FromHex41 } from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { isBase58CheckAddress } from '../r565/gate.mjs';
import { TRON_DOCS } from './authority.mjs';
import { DelegatedPlanError } from './plan.mjs';
import { createDelegatedExecutionService } from './service.mjs';
import { createUnifiedAuthHub, UnifiedSessionError } from './unified-session.mjs';
import { buildDelegatedConsole } from './console.mjs';

function sessionOwnerBase58(session) {
  const owner = session?.owner;
  if (typeof owner !== 'string') return null;
  if (isBase58CheckAddress(owner)) return owner;
  try {
    return base58FromHex41(owner);
  } catch {
    return null;
  }
}

function sendErr(res, e) {
  const code = e.code || e.message || 'DELEGATED_ERROR';
  const status = code === 'PLAN_NOT_FOUND' ? 404 : 400;
  res.status(status).json({ ok: false, error: code, code, PRODUCTION_E2E_SUCCESS: false });
}

function optionalSession(req, opts) {
  if (typeof opts.resolveSession === 'function') {
    return opts.resolveSession(req.get('authorization')) || null;
  }
  return req.walletSession || null;
}

/**
 * @param {import('express').Express} app
 */
export function mountDelegatedExecutionApi(app, opts = {}) {
  const signerAddress = opts.getSignerAddress?.() || opts.signerAddress || null;
  const svc = opts.service || createDelegatedExecutionService({
    now: opts.now || Date.now,
    readAllowance: opts.readAllowance || null,
    signerAddress,
  });
  const hub = opts.unifiedAuth || createUnifiedAuthHub({ now: opts.now || Date.now });

  const context = (req) => {
    const session = optionalSession(req, opts);
    const owner = sessionOwnerBase58(session);
    const deviceBound = owner && typeof opts.isDeviceBound === 'function'
      ? opts.isDeviceBound(owner) === true
      : false;
    const pair = typeof opts.getSessionPair === 'function' ? opts.getSessionPair() : null;
    if (pair?.status === 'connected' && pair.address) {
      try {
        hub.applyWalletConnect({
          pairId: pair.pairId || pair.id,
          address: pair.address,
          status: 'connected',
          source: 'server-pair',
        });
      } catch { /* keep previous hub snapshot */ }
    }
    hub.observeDesktop({ pairId: pair?.pairId || pair?.id || null, owner });
    const unified = hub.snapshot();
    return {
      session,
      owner,
      deviceBound,
      walletConnectCapable: pair?.status === 'connected' || pair?.status === 'pairing' || unified.connectionStatus === 'CONNECTED',
      unified,
    };
  };

  app.get('/api/v25/delegated/status', (req, res) => {
    const ctx = context(req);
    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      docs: TRON_DOCS,
      unified: ctx.unified,
      ...svc.statusSnapshot({
        owner: ctx.owner,
        sessionSync: ctx.unified.sessionSync === true,
        deviceBound: ctx.deviceBound,
        passkeyIdentity: ctx.unified.passkeyVerified === true,
        walletConnectCapable: ctx.walletConnectCapable,
      }),
    });
  });

  app.get('/api/v25/unified-session', (req, res) => {
    const ctx = context(req);
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, ...ctx.unified });
  });

  app.post('/api/v25/unified-session/walletconnect', (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, ['pairId', 'address', 'status', 'source']);
      const snap = hub.applyWalletConnect(req.body || {});
      res.json({ ok: true, ...snap });
    } catch (e) {
      sendErr(res, e instanceof UnifiedSessionError ? e : e);
    }
  });

  app.post('/api/v25/unified-session/device', opts.auth, (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, ['deviceId']);
      res.json({ ok: true, ...hub.applyDevice(req.body.deviceId) });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/v25/delegated/passkey/bind', opts.auth, (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, ['planHash', 'credentialId', 'verified']);
      if (req.body.verified === true && opts.allowPasskeyVerified !== true) {
        return res.status(400).json({ ok: false, error: 'PASSKEY_CRYPTO_NOT_VERIFIED', PRODUCTION_E2E_SUCCESS: false });
      }
      res.json({ ok: true, ...hub.declarePasskey(req.body || {}), PRODUCTION_E2E_SUCCESS: false });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.get('/api/v25/delegated/console', (req, res) => {
    const ctx = context(req);
    const phases = svc.statusSnapshot({
      owner: ctx.owner,
      sessionSync: ctx.unified.sessionSync === true,
      deviceBound: ctx.deviceBound,
      passkeyIdentity: ctx.unified.passkeyVerified === true,
      walletConnectCapable: ctx.walletConnectCapable,
    });
    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      ...buildDelegatedConsole({
        pwaReady: true,
        unified: ctx.unified,
        passkeyVerified: ctx.unified.passkeyVerified === true,
        deviceBound: ctx.deviceBound,
        signerReady: Boolean(signerAddress),
        keyVaultConfigured: opts.ownerVault?.status?.()?.configured === true,
        allowanceVerified: phases.phases?.find((p) => p.id === 'P06')?.state === 'complete',
        policyReady: phases.phases?.find((p) => p.id === 'P07')?.state === 'complete',
        nileOnline: true,
        auditRunning: true,
      }),
    });
  });

  app.post('/api/v25/delegated/plan', opts.auth, (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, [
        'owner', 'spender', 'recipient', 'approveAmountBaseUnits',
        'maxPerTransactionBaseUnits', 'maxTotalBaseUnits', 'maxExecutions', 'expiresAt',
        'skipHolderConfirm', 'firstApproveWithoutHolder',
        'exportV3Keystore', 'recoverOwnerPrivateKey', 'ownerKeyVault',
        'mutateAccountPermission', 'addActive3', 'ictrlNavigation',
      ]);
      const ctx = context(req);
      if (!ctx.owner) return res.status(401).json({ error: 'Wallet session required', PRODUCTION_E2E_SUCCESS: false });
      const plan = svc.createPlan(req.body || {}, ctx.owner);
      hub.applyPlan({ approvalStatus: 'PENDING' });
      res.json({ ok: true, plan, PRODUCTION_E2E_SUCCESS: false });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.get('/api/v25/delegated/plan/:id', opts.auth, (req, res) => {
    const ctx = context(req);
    const plan = svc.getPlan(req.params.id);
    if (!plan || plan.owner !== ctx.owner) return sendErr(res, new DelegatedPlanError('PLAN_NOT_FOUND'));
    res.json({ ok: true, plan, PRODUCTION_E2E_SUCCESS: false });
  });

  app.post('/api/v25/delegated/plan/:id/confirm', opts.auth, (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, []);
      const ctx = context(req);
      const plan = svc.confirmPlan(req.params.id, ctx.owner);
      hub.applyPlan({ approvalStatus: 'CONFIRMED' });
      res.json({ ok: true, plan, PRODUCTION_E2E_SUCCESS: false });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/v25/delegated/plan/:id/approve-tx', opts.auth, async (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, ['feeLimitSun']);
      const ctx = context(req);
      const plan = svc.getPlan(req.params.id);
      if (!plan || plan.owner !== ctx.owner) return sendErr(res, new DelegatedPlanError('PLAN_NOT_FOUND'));
      if (!plan.holderConfirmed) return sendErr(res, new DelegatedPlanError('HOLDER_CONFIRM_REQUIRED'));
      if (typeof opts.buildTrc20Approve !== 'function') {
        return res.status(501).json({ ok: false, error: 'APPROVE_BUILDER_UNAVAILABLE', PRODUCTION_E2E_SUCCESS: false });
      }
      const unsigned = await opts.buildTrc20Approve({
        owner: plan.owner,
        spender: plan.spender,
        amountBaseUnits: plan.approveAmountBaseUnits,
        tokenHex41: plan.tokenHex41,
        feeLimitSun: req.body.feeLimitSun || 100000000,
      });
      res.json({
        ok: true,
        unsigned,
        summary: {
          tokenHex41: plan.tokenHex41,
          owner: plan.owner,
          spender: plan.spender,
          approveAmountBaseUnits: plan.approveAmountBaseUnits,
          ownerPermissionChanged: false,
          privateKeyExported: false,
        },
        PRODUCTION_E2E_SUCCESS: false,
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/v25/delegated/plan/:id/approve-evidence', opts.auth, async (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, ['txid', 'allowanceBaseUnits']);
      const ctx = context(req);
      const plan = svc.getPlan(req.params.id);
      if (!plan || plan.owner !== ctx.owner) return sendErr(res, new DelegatedPlanError('PLAN_NOT_FOUND'));
      if (!plan.holderConfirmed) throw new DelegatedPlanError('HOLDER_CONFIRM_REQUIRED');
      if (typeof req.body.txid !== 'string' || !/^[0-9a-f]{64}$/i.test(req.body.txid)) {
        throw new DelegatedPlanError('APPROVE_TXID_REQUIRED');
      }
      if (typeof opts.verifyTrc20Approve !== 'function') {
        return res.status(501).json({ ok: false, error: 'APPROVE_VERIFIER_UNAVAILABLE', PRODUCTION_E2E_SUCCESS: false });
      }
      const txid = req.body.txid.toLowerCase();
      const evidence = await opts.verifyTrc20Approve({ plan, txid });
      if (evidence?.verified !== true || svc.getPlan(plan.id) !== plan || plan.stopped || plan.policy.expiresAt <= (opts.now || Date.now)()) {
        throw new DelegatedPlanError('APPROVE_EVIDENCE_REJECTED');
      }
      res.json({
        ok: true,
        plan: svc.recordApprove(req.params.id, {
          txid,
          allowanceBaseUnits: evidence.allowanceBaseUnits,
          sessionOwner: ctx.owner,
        }),
        PRODUCTION_E2E_SUCCESS: false,
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/v25/delegated/plan/:id/execute-preview', opts.auth, (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, ['recipient', 'amountBaseUnits']);
      const ctx = context(req);
      res.json({
        ok: true,
        ...svc.previewExecute(req.params.id, req.body || {}, ctx.owner),
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/v25/delegated/plan/:id/execute', opts.auth, async (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, ['recipient', 'amountBaseUnits']);
      if (!opts.broadcastEnabled) return res.status(403).json({error:'Broadcast disabled'});
      if (!opts.prepareDelegatedTransfer || !opts.broadcast) return res.status(501).json({error:'Signer execution unavailable'});
      const result = await svc.execute(req.params.id, req.body, context(req).owner, {
        prepare: opts.prepareDelegatedTransfer,
        broadcast: opts.broadcast,
      });
      res.json(result);
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/v25/delegated/plan/:id/stop', opts.auth, (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, []);
      const ctx = context(req);
      res.json({ ok: true, plan: svc.stopPlan(req.params.id, ctx.owner), PRODUCTION_E2E_SUCCESS: false });
    } catch (e) {
      sendErr(res, e);
    }
  });
  return svc;
}
