/**
 * R5.62 HTTP routes for V2.5 (mounted under /api/r562).
 */
import { createApprovalRobot } from './robot.mjs';
import { validatePlanCheck, PlanCheckError } from './plan-check.mjs';
import { buildStatusPanel } from './status-panel.mjs';
import { resolveWalletConnectPublicConfig } from '../r566/walletconnect-session.mjs';
import { r565BridgeStatus } from '../r565/v25-bridge.mjs';
import { base58FromHex41 } from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { isBase58CheckAddress } from '../r565/gate.mjs';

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

/**
 * @param {import('express').Express} app
 * @param {{
 *   origin: string,
 *   auth: Function,
 *   onlyKeys: Function,
 *   broadcastEnabled?: boolean,
 *   getRuntimeStatus?: () => object,
 *   deviceApprovalRequired?: boolean,
 *   ownerVault?: object|null,
 *   services?: object,
 * }} opts
 */
export function mountR562Api(app, opts) {
  const robot = createApprovalRobot({
    readAccount: opts.services?.readAccount
      ? (owner) => opts.services.readAccount(owner)
      : undefined,
  });

  const sendErr = (res, e) => {
    const code = e.code || e.message || 'R562_ERROR';
    const status = code === 'OWNER_AUTHORIZATION_REQUIRED' ? 401 : 400;
    res.status(status).json({ ok: false, error: code, code, PRODUCTION_E2E_SUCCESS: false });
  };

  app.get('/api/r562/status', (req, res) => {
    try {
      const runtime = typeof opts.getRuntimeStatus === 'function' ? opts.getRuntimeStatus() : {};
      const wc = resolveWalletConnectPublicConfig({ origin: opts.origin });
      const vault = opts.ownerVault?.status?.() ?? null;
      const session = typeof opts.resolveSession === 'function'
        ? opts.resolveSession(req.get('authorization'))
        : req.walletSession;
      const panel = buildStatusPanel({
        walletConnected: Boolean(session),
        deviceApprovalVerified: false,
        r52Enabled: opts.deviceApprovalRequired === true,
        robotRunning: false,
        ownerAuthorizationVerified: Boolean(session),
        keyVaultReady: vault?.configured === true,
        ownerSignerReady: vault?.ownerUnlock?.unlocked === true,
        activePermissionVerified: false,
        independentSignerReady: runtime.signerReady === true,
        nileOnline: true,
        transactionRelayRunning: opts.broadcastEnabled === true,
        usdtEnabled: false,
        phoneDependencyNone: false,
        auditRunning: true,
      });
      res.json({
        ok: true,
        panel,
        walletConnect: { enabled: wc.enabled, network: wc.network, chainId: wc.chainId },
        r565: r565BridgeStatus(),
        broadcastEnabled: opts.broadcastEnabled === true,
        deviceApprovalRequired: opts.deviceApprovalRequired === true,
        serverWalletConnectSession: {
          implemented: false,
          note: 'Browser WC retained; Node Sign Client reserved for a later iteration',
        },
        PRODUCTION_E2E_SUCCESS: false,
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  /** Reserved shape — not implemented this iteration. */
  app.post('/api/r562/walletconnect/session', (_req, res) => {
    res.status(501).json({
      ok: false,
      code: 'SERVER_WC_NOT_IMPLEMENTED',
      error: 'Use browser WalletConnect on /workflow/; server Sign Client reserved',
      PRODUCTION_E2E_SUCCESS: false,
    });
  });

  app.post('/api/r562/plan/check', (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, [
        'network', 'mode', 'account', 'recipient', 'token',
        'amount', 'amountBaseUnits', 'expiresAt', 'maxAmountBaseUnits', 'standingAuthorized',
      ]);
      const result = validatePlanCheck(req.body || {});
      res.json({ ok: true, ...result });
    } catch (e) {
      if (e instanceof PlanCheckError) {
        return res.status(400).json({ ok: false, error: e.code, code: e.code, PRODUCTION_E2E_SUCCESS: false });
      }
      sendErr(res, e);
    }
  });

  app.post('/api/r562/robot/evaluate', opts.auth, async (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, [
        'walletConnected', 'chainId', 'network', 'planHash', 'planValid',
        'deviceApprovalVerified', 'standingActive', 'activationProof',
        'trxBalanceSun', 'usdtBalanceBaseUnits', 'accountSnapshot',
      ]);
      const body = req.body || {};
      const vault = opts.ownerVault?.status?.() ?? null;
      const signerAddress = opts.getRuntimeStatus?.()?.signerDisplayAddress
        || opts.getRuntimeStatus?.()?.signerAddress
        || null;
      let accountSnapshot = body.accountSnapshot || null;
      if (!accountSnapshot && typeof opts.services?.readAccount === 'function' && req.walletSession?.owner) {
        try {
          const a = await opts.services.readAccount(req.walletSession.owner);
          accountSnapshot = {
            ownerPermission: a.ownerPermission || a.owner_permission,
            activePermissions: a.activePermissions || a.active_permission,
          };
        } catch {
          accountSnapshot = null;
        }
      }
      const ownerBase58 = sessionOwnerBase58(req.walletSession);
      const evaluation = robot.evaluate({
        walletConnected: body.walletConnected !== false,
        address: ownerBase58,
        chainId: body.chainId || '0xcd8690dc',
        network: body.network || 'Nile',
        sessionVerified: true,
        ownerFingerprintOk: true,
        deviceApprovalVerified: body.deviceApprovalVerified === true,
        r52Enabled: opts.deviceApprovalRequired === true,
        planHash: body.planHash,
        planValid: body.planValid === true,
        signerConfigured: opts.getRuntimeStatus?.()?.signerReady === true,
        signerAddress,
        standingActive: body.standingActive === true,
        ownerVaultReady: vault?.configured === true,
        ownerUnlockActive: vault?.ownerUnlock?.unlocked === true,
        activationProof: body.activationProof || null,
        accountSnapshot,
        trxBalanceSun: body.trxBalanceSun,
        usdtBalanceBaseUnits: body.usdtBalanceBaseUnits,
        broadcastEnabled: opts.broadcastEnabled === true,
      });
      res.json({ ok: true, ...evaluation });
    } catch (e) {
      sendErr(res, e);
    }
  });

  app.post('/api/r562/advance', opts.auth, (req, res) => {
    try {
      opts.onlyKeys(req.body || {}, [
        'evaluation', 'target', 'dryRun', 'activationProof', 'planHash', 'signerAddress',
      ]);
      const body = req.body || {};
      const ownerBase58 = sessionOwnerBase58(req.walletSession);
      const evaluation = body.evaluation || robot.evaluate({
        walletConnected: true,
        address: ownerBase58,
        chainId: '0xcd8690dc',
        network: 'Nile',
        sessionVerified: true,
        r52Enabled: opts.deviceApprovalRequired === true,
        deviceApprovalVerified: false,
        signerConfigured: opts.getRuntimeStatus?.()?.signerReady === true,
        signerAddress: body.signerAddress,
        planHash: body.planHash,
        activationProof: body.activationProof,
      });
      const gate = robot.gateAdvance(evaluation, {
        target: body.target,
        dryRun: body.dryRun !== false,
        broadcastEnabled: opts.broadcastEnabled === true,
        activationProof: body.activationProof,
        address: ownerBase58,
        signerAddress: body.signerAddress,
        planHash: body.planHash,
      });
      if (!gate.allow) {
        return res.status(403).json({ ok: false, ...gate });
      }
      res.json({
        ok: true,
        ...gate,
        hint: 'Caller must invoke existing /api/workflows prepare|activate|execute; this gate does not broadcast',
      });
    } catch (e) {
      sendErr(res, e);
    }
  });

  return { robot };
}
