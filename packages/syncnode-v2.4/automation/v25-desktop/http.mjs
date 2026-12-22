/**
 * Production API for the desktop independent-auth pipeline (V2.5 mount).
 */
import { hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { base58FromHex41 } from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { listDesktopModules, listDesktopSteps } from './modules.mjs';
import { assembleDesktopPipeline } from './pipeline.mjs';

function ownerBase58(session) {
  const owner = session?.owner;
  if (typeof owner !== 'string' || !owner) return null;
  if (owner.startsWith('T')) return owner;
  try {
    return base58FromHex41(owner);
  } catch {
    return null;
  }
}

function optionalSession(req, opts) {
  if (typeof opts.resolveSession === 'function') {
    return opts.resolveSession(req.get('authorization')) || null;
  }
  return req.walletSession || null;
}

/**
 * @param {import('express').Express} app
 * @param {{
 *   services?: object,
 *   engine?: object,
 *   ownerVault?: object|null,
 *   broadcastEnabled?: boolean,
 *   signerReady?: boolean,
 *   getActivePair?: () => object|null,
 *   resolveSession?: (authorization: string|undefined) => object|null,
 * }} opts
 */
export function mountDesktopPipelineApi(app, opts = {}) {
  app.get('/api/v25/desktop-modules', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      steps: listDesktopSteps(),
      modules: listDesktopModules(),
      PRODUCTION_E2E_SUCCESS: false,
    });
  });

  app.get('/api/v25/desktop-pipeline', async (req, res, next) => {
    try {
      const session = optionalSession(req, opts);
      let pair = typeof opts.getActivePair === 'function' ? opts.getActivePair() : null;
      let unified = null;
      if (opts.unifiedAuth) {
        if (pair?.status === 'connected' && pair.address) {
          try {
            opts.unifiedAuth.applyWalletConnect({
              pairId: pair.pairId || pair.id,
              address: pair.address,
              status: 'connected',
              source: 'desktop-pipeline',
            });
          } catch { /* keep previous hub snapshot */ }
        } else if (pair?.status === 'pairing') {
          const prior = opts.unifiedAuth.snapshot();
          if (prior.connectionStatus !== 'CONNECTED') {
            try {
              opts.unifiedAuth.applyWalletConnect({
                pairId: pair.pairId || pair.id,
                status: 'pairing',
                source: 'desktop-pipeline',
              });
            } catch { /* keep previous hub snapshot */ }
          }
        }
        opts.unifiedAuth.observeDesktop({
          pairId: pair?.pairId || pair?.id || null,
          owner: session ? ownerBase58(session) : null,
        });
        unified = opts.unifiedAuth.snapshot();
        if (!pair && unified.connectionStatus === 'CONNECTED') {
          pair = { status: 'connected', pairId: unified.pairId, address: unified.walletAddress };
        }
      }
      const vaultRaw = opts.ownerVault?.status?.() ?? null;
      const vault = vaultRaw
        ? {
          configured: vaultRaw.configured !== false && Boolean(vaultRaw.owner || vaultRaw.configured),
          unlocked: vaultRaw.ownerUnlock?.unlocked === true,
        }
        : null;

      let account = null;
      if (session && typeof opts.services?.readAccount === 'function') {
        try {
          const a = await opts.services.readAccount(session.owner);
          account = {
            owner: ownerBase58(session),
            ready: a.ready === true,
            reason: a.reason || null,
            action: a.action || null,
          };
        } catch (e) {
          account = { owner: ownerBase58(session), ready: false, reason: String(e?.message || e).slice(0, 180) };
        }
      }

      let workflow = null;
      const workflowId = typeof req.query?.workflowId === 'string' ? req.query.workflowId.trim() : '';
      if (session && workflowId && typeof opts.engine?.get === 'function') {
        try {
          workflow = opts.engine.get(workflowId, session);
        } catch {
          workflow = null;
        }
      }

      let activationProofOk = false;
      if (typeof opts.services?.signerActivationStatus === 'function') {
        try {
          activationProofOk = opts.services.signerActivationStatus()?.activated === true;
        } catch {
          activationProofOk = false;
        }
      }

      const snapshot = {
        session: session ? { owner: ownerBase58(session) || hexAddress(session.owner) } : null,
        walletConnectPair: pair
          ? {
            status: pair.status,
            pairId: pair.id || pair.pairId || null,
            address: pair.address || null,
            sessionApproval: pair.status === "connected" ? pair.sessionApproval ?? null : null,
          }
          : null,
        account,
        workflow: workflow
          ? {
            state: workflow.state,
            planHash: workflow.planHash,
            initializationApproved: workflow.initializationApproved === true,
          }
          : null,
        vault,
        signerReady: opts.signerReady === true,
        standingActive: workflow?.state === 'STANDING_ACTIVE' || account?.action === 'REUSE',
        activationProofOk,
        broadcastEnabled: opts.broadcastEnabled === true,
        lastExecute: null,
        sessionSync: unified?.sessionSync === true,
        unified,
        desktopGrant: session ? opts.getDesktopGrantStatus?.(ownerBase58(session)) : null,
        delegatedConfirmed: unified?.approvalStatus === 'CONFIRMED',
      };

      res.set('Cache-Control', 'no-store');
      res.json({ ...assembleDesktopPipeline(snapshot), unified });
    } catch (e) {
      next(e);
    }
  });
}
