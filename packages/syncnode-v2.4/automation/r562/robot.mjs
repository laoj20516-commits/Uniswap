/**
 * R5.62 Approval Robot — evaluate + advance gates.
 * Never invents Owner authority or claims Nile E2E success.
 */
import { R562_STATES, isTerminalState } from './states.mjs';
import { runRobotChecks, summarizeChecks } from './checks.mjs';
import { buildStatusPanel } from './status-panel.mjs';
import { assertSignerActivationProof } from '../r565/signer-activation.mjs';

/**
 * @param {{
 *   readAccount?: (owner: string) => Promise<object>,
 *   now?: () => number,
 * }} [deps]
 */
export function createApprovalRobot(deps = {}) {
  const now = deps.now || Date.now;

  /**
   * @param {{
   *   walletConnected?: boolean,
   *   address?: string,
   *   chainId?: string|number,
   *   network?: string,
   *   sessionVerified?: boolean,
   *   ownerFingerprintOk?: boolean,
   *   deviceApprovalVerified?: boolean,
   *   r52Enabled?: boolean,
   *   planHash?: string|null,
   *   planValid?: boolean,
   *   signerConfigured?: boolean,
   *   signerAddress?: string|null,
   *   standingActive?: boolean,
   *   ownerVaultReady?: boolean,
   *   ownerUnlockActive?: boolean,
   *   activationProof?: object|null,
   *   accountSnapshot?: object|null,
   *   broadcastEnabled?: boolean,
   * }} input
   */
  function evaluate(input = {}) {
    let accountSnapshot = input.accountSnapshot || null;
    const checks = runRobotChecks({
      ...input,
      ownerPermission: accountSnapshot?.owner_permission ?? accountSnapshot?.ownerPermission,
      activePermissions: accountSnapshot?.active_permission ?? accountSnapshot?.activePermissions,
      activationProofOk: input.activationProof
        ? (() => {
          try {
            if (!input.address || !input.signerAddress || !input.planHash) return false;
            assertSignerActivationProof(input.activationProof, {
              account: input.address,
              signer: input.signerAddress,
              planHash: input.planHash,
            });
            return true;
          } catch {
            return false;
          }
        })()
        : undefined,
    });
    const summary = summarizeChecks(checks);

    let state = R562_STATES.ROBOT_CHECKING;
    const ownerAuthOk = input.sessionVerified === true
      && (input.ownerVaultReady === true ? input.ownerUnlockActive === true || input.standingActive === true : true)
      && (input.r52Enabled !== true || input.deviceApprovalVerified === true);

    if (!input.walletConnected) {
      state = R562_STATES.UNINITIALIZED;
    } else if (!input.sessionVerified) {
      state = R562_STATES.WALLET_CONNECTED;
    } else if (!ownerAuthOk || (input.r52Enabled === true && input.deviceApprovalVerified !== true)) {
      state = R562_STATES.OWNER_AUTHORIZATION_REQUIRED;
    } else if (!summary.ok && summary.failedIds.some((id) => id === 'network_is_nile' || id === 'wallet_account_address' || id === 'independent_signer_configured')) {
      state = R562_STATES.FAILED;
    } else if (input.activationProof && checks.find((c) => c.id === 'activation_proof')?.ok && input.standingActive) {
      state = R562_STATES.USDT_ENABLED;
    } else if (input.standingActive === true && checks.find((c) => c.id === 'activation_proof')?.ok !== false) {
      // Standing without explicit failed proof → SIGNER_READY (USDT still needs proof)
      state = input.activationProof ? R562_STATES.SIGNER_READY : R562_STATES.SIGNER_READY;
    } else if (input.planValid && input.planHash) {
      state = R562_STATES.PLAN_READY;
    } else {
      state = R562_STATES.OWNER_AUTHORIZATION_REQUIRED;
    }

    // USDT_ENABLED only with activation proof
    if (state === R562_STATES.USDT_ENABLED) {
      const proofCheck = checks.find((c) => c.id === 'activation_proof');
      if (!proofCheck || proofCheck.ok !== true) {
        state = R562_STATES.SIGNER_READY;
      }
    }
    if (state === R562_STATES.USDT_ENABLED && input.activationProof) {
      try {
        assertSignerActivationProof(input.activationProof, {
          account: input.address,
          signer: input.signerAddress,
          planHash: input.planHash,
        });
      } catch {
        state = R562_STATES.SIGNER_READY;
      }
    }

    const panel = buildStatusPanel({
      walletConnected: input.walletConnected === true,
      deviceApprovalVerified: input.deviceApprovalVerified === true,
      r52Enabled: input.r52Enabled,
      robotRunning: true,
      ownerAuthorizationVerified: ownerAuthOk && input.sessionVerified === true,
      keyVaultReady: input.ownerVaultReady === true,
      ownerSignerReady: input.ownerUnlockActive === true || input.standingActive === true,
      activePermissionVerified: input.standingActive === true,
      independentSignerReady: input.signerConfigured === true && (state === R562_STATES.SIGNER_READY || state === R562_STATES.USDT_ENABLED),
      nileOnline: true,
      transactionRelayRunning: input.broadcastEnabled === true,
      usdtEnabled: state === R562_STATES.USDT_ENABLED,
      phoneDependencyNone: state === R562_STATES.SIGNER_READY || state === R562_STATES.USDT_ENABLED,
      auditRunning: true,
    });

    return {
      state,
      checks,
      summary,
      panel,
      nextAction: nextActionFor(state),
      evaluatedAt: now(),
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  /**
   * Gate an advance request. Does not perform chain IO — caller invokes V2.5 routes.
   * @param {ReturnType<typeof evaluate>} evaluation
   * @param {{ target?: string, dryRun?: boolean, broadcastEnabled?: boolean, activationProof?: object|null, address?: string, signerAddress?: string, planHash?: string }} opts
   */
  function gateAdvance(evaluation, opts = {}) {
    const dryRun = opts.dryRun !== false;
    const state = evaluation?.state;
    if (!state || isTerminalState(state) && state === R562_STATES.FAILED) {
      return { allow: false, code: 'ROBOT_FAILED', dryRun: true, PRODUCTION_E2E_SUCCESS: false };
    }
    if (state === R562_STATES.OWNER_AUTHORIZATION_REQUIRED || state === R562_STATES.UNINITIALIZED || state === R562_STATES.WALLET_CONNECTED) {
      return { allow: false, code: 'OWNER_AUTHORIZATION_REQUIRED', dryRun: true, PRODUCTION_E2E_SUCCESS: false };
    }

    const target = opts.target || defaultTarget(state);
    if (target === 'execute' || target === 'usdt') {
      try {
        assertSignerActivationProof(opts.activationProof, {
          account: opts.address,
          signer: opts.signerAddress,
          planHash: opts.planHash,
        });
      } catch (e) {
        return {
          allow: false,
          code: e.code || 'ACTIVATION_PROOF_REQUIRED',
          dryRun: true,
          PRODUCTION_E2E_SUCCESS: false,
        };
      }
    }

    if (!dryRun && opts.broadcastEnabled !== true) {
      return { allow: false, code: 'BROADCAST_DISABLED', dryRun: true, PRODUCTION_E2E_SUCCESS: false };
    }

    return {
      allow: true,
      target,
      dryRun,
      code: dryRun ? 'ADVANCE_DRY_RUN' : 'ADVANCE_ARMED',
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  return { evaluate, gateAdvance, runRobotChecks, buildStatusPanel };
}

function nextActionFor(state) {
  switch (state) {
    case R562_STATES.UNINITIALIZED:
      return 'CONNECT_WALLET';
    case R562_STATES.WALLET_CONNECTED:
      return 'COMPLETE_OWNER_SESSION';
    case R562_STATES.OWNER_AUTHORIZATION_REQUIRED:
      return 'OWNER_AUTHORIZATION_REQUIRED';
    case R562_STATES.PLAN_READY:
      return 'PREPARE_OR_ACTIVATE';
    case R562_STATES.PERMISSION_SUBMITTED:
      return 'AWAIT_CHAIN_CONFIRMATION';
    case R562_STATES.SIGNER_READY:
      return 'OPTIONAL_USDT_WITH_PROOF';
    case R562_STATES.USDT_ENABLED:
      return 'POLICY_GATED_EXECUTE';
    case R562_STATES.FAILED:
      return 'FIX_FAILED_CHECKS';
    default:
      return 'EVALUATE';
  }
}

function defaultTarget(state) {
  if (state === R562_STATES.PLAN_READY) return 'activate';
  if (state === R562_STATES.SIGNER_READY || state === R562_STATES.USDT_ENABLED) return 'execute';
  return 'evaluate';
}
