/**
 * R5.63 live Nile approve + transferFrom + receipts.
 *
 * Required:
 *   V25_ALLOW_BROADCAST=true
 *   R563_APPROVE_BROADCAST=I_CONFIRM_NILE_APPROVE_TRANSFERFROM
 *   R563_CONFIRM_OWNER / R563_CONFIRM_SPENDER / R563_CONFIRM_RECIPIENT / R563_CONFIRM_AMOUNT
 *   DEVICE_APPROVAL_OWNER, SYNCNODE_SIGNER_BASE58
 *
 * This CLI refuses to run without injected live adapters in tests.
 * Operator wiring: pass createLiveChainApi via env-backed factory in a later field run.
 * PRODUCTION_E2E_SUCCESS only when receipts + evidence file exist.
 */
import { LIVE_APPROVE_TOKEN } from '../automation/r563/live-gates.mjs';
import { runServerManagedLiveLoop } from '../automation/r563/live-loop.mjs';
import { SERVER_MANAGED_MODE } from '../automation/r563/modes.mjs';
import { NILE_USDT } from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

const env = process.env;
const plan = {
  network: 'nile',
  mode: SERVER_MANAGED_MODE,
  owner: env.DEVICE_APPROVAL_OWNER || env.R545_OWNER_BASE58,
  spender: env.SYNCNODE_SIGNER_BASE58,
  recipient: env.R563_USDT_RECIPIENT || env.DEVICE_APPROVAL_OWNER || env.R545_OWNER_BASE58,
  token: env.R563_TOKEN || NILE_USDT,
  amount: env.R563_USDT_AMOUNT || '1',
};

if (env.R563_LIVE_API !== 'INJECTED') {
  console.log(JSON.stringify({
    ok: false,
    code: 'CHAIN_UNAVAILABLE',
    note: 'CLI does not broadcast by default. Inject createLiveChainApi in a field harness or POST /api/r563/managed/run with V25 adapters.',
    requiredToken: LIVE_APPROVE_TOKEN,
    plan,
    PRODUCTION_E2E_SUCCESS: false,
  }, null, 2));
  process.exitCode = 2;
} else {
  const result = await runServerManagedLiveLoop({
    plan,
    api: globalThis.__syncnodeR563LiveApi,
    env,
    broadcastEnabled: env.V25_ALLOW_BROADCAST === 'true',
    approveBroadcast: env.R563_APPROVE_BROADCAST,
    confirmOwner: env.R563_CONFIRM_OWNER,
    confirmSpender: env.R563_CONFIRM_SPENDER,
    confirmRecipient: env.R563_CONFIRM_RECIPIENT,
    confirmAmount: env.R563_CONFIRM_AMOUNT,
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.PRODUCTION_E2E_SUCCESS !== true) process.exitCode = 1;
}
