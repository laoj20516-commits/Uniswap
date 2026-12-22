/**
 * R5.49 step 5 CLI — controlled Signer S sign + broadcastOnce.
 *
 * Required env:
 *   DEVICE_APPROVAL_OWNER / R545_OWNER_BASE58
 *   SYNCNODE_SIGNER_BASE58
 *   V25_ALLOW_BROADCAST=true
 *   R549_APPROVE_BROADCAST=I_CONFIRM_NILE_USDT_BROADCAST
 *   R549_CONFIRM_RECIPIENT  (must match recipient)
 *   R549_CONFIRM_AMOUNT     (must match amount)
 * Optional:
 *   R549_USDT_RECIPIENT / R549_USDT_AMOUNT / NILE_FULL_HOST
 *   SYNCNODE_SIGNER_DIR
 *
 * PRODUCTION_E2E_SUCCESS remains false until step 6.
 */
import { APPROVE_TOKEN, signAndBroadcastUsdt } from '../automation/r549/sign-and-broadcast.mjs';
import { defaultR549EvidenceDir, writeR549Evidence } from '../automation/r549/evidence.mjs';

const result = await signAndBroadcastUsdt({
  owner: process.env.DEVICE_APPROVAL_OWNER || process.env.R545_OWNER_BASE58,
  signer: process.env.SYNCNODE_SIGNER_BASE58,
  recipient: process.env.R549_USDT_RECIPIENT || process.env.R536_USDT_RECIPIENT,
  amount: process.env.R549_USDT_AMOUNT || process.env.R536_USDT_AMOUNT,
  feeLimitSun: process.env.R549_FEE_LIMIT_SUN
    ? Number(process.env.R549_FEE_LIMIT_SUN)
    : undefined,
  approveBroadcast: process.env.R549_APPROVE_BROADCAST,
  confirmRecipient: process.env.R549_CONFIRM_RECIPIENT,
  confirmAmount: process.env.R549_CONFIRM_AMOUNT,
  seenLedgerPath: process.env.R549_SEEN_LEDGER || undefined,
});

// Step 5 never claims PRODUCTION_E2E_SUCCESS. Persist evidence for step 6 handoff.
let evidenceFile = null;
if (result.ok || result.broadcastAttempted) {
  try {
    const txID = result.signedTx?.txID || result.preflight?.txID || 'unknown';
    evidenceFile = writeR549Evidence({
      evidenceDir: process.env.R549_EVIDENCE || defaultR549EvidenceDir(),
      fileName: `r549-step5-${String(txID).slice(0, 16)}-${Date.now()}.json`,
      pack: {
        ...result,
        preparedSignedTx: process.env.R549_INCLUDE_SIGNED_TX === '1' ? result.preparedSignedTx : undefined,
        PRODUCTION_E2E_SUCCESS: false,
        note: 'Step 5 broadcast acceptance is not production E2E success; run r549:confirm-receipt',
      },
    }).file;
  } catch {
    evidenceFile = null;
  }
}

const { preparedSignedTx: _drop, ...rest } = result;
console.log(JSON.stringify({
  ...rest,
  preparedSignedTxIncluded: process.env.R549_INCLUDE_SIGNED_TX === '1',
  evidenceFile,
  approveTokenRequired: APPROVE_TOKEN,
  PRODUCTION_E2E_SUCCESS: false,
}, null, 2));
process.exitCode = result.ok ? 0 : 1;
