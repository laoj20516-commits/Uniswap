/**
 * R5.49 step 6 CLI — poll Nile receipt + verify Transfer + write evidence.
 *
 * Required env:
 *   R549_TX_ID                 (or pass via R549_STEP5_JSON path)
 *   R549_EXPECTED_JSON         path to step-5 JSON containing `expected`
 *     OR inline: DEVICE_APPROVAL_OWNER, SYNCNODE_SIGNER_BASE58, R549_USDT_RECIPIENT, R549_USDT_AMOUNT
 * Optional:
 *   R549_POLL_MS / R549_TIMEOUT_MS / NILE_FULL_HOST / R549_EVIDENCE
 *
 * PRODUCTION_E2E_SUCCESS requires SUCCESS + Transfer + evidence file under SyncNodeEvidence/R549.
 * Broadcast txID alone is not success.
 */
import fs from 'node:fs';
import { NILE_USDT, hexAddress } from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { confirmUsdtReceipt } from '../automation/r549/confirm-receipt.mjs';
import { defaultR549EvidenceDir } from '../automation/r549/evidence.mjs';

function loadStep5() {
  const path = process.env.R549_STEP5_JSON;
  if (!path) return null;
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

const step5 = loadStep5();
const owner = process.env.DEVICE_APPROVAL_OWNER || process.env.R545_OWNER_BASE58
  || step5?.binding?.owner;
const signer = process.env.SYNCNODE_SIGNER_BASE58 || step5?.binding?.signerS;
const recipient = process.env.R549_USDT_RECIPIENT || step5?.binding?.recipient || signer;
const amount = process.env.R549_USDT_AMOUNT || step5?.binding?.amount || '1';
const feeLimit = step5?.expected?.feeLimit || Number(process.env.R549_FEE_LIMIT_SUN || 100_000_000);
const txID = process.env.R549_TX_ID || step5?.signedTx?.txID || step5?.broadcast?.txID || step5?.preflight?.txID;

const expected = step5?.expected || {
  ownerHex41: hexAddress(owner),
  signerHex41: hexAddress(signer),
  toHex41: hexAddress(recipient),
  tokenHex41: NILE_USDT,
  amount: String(amount),
  permissionId: 3,
  feeLimit,
  txID,
};

const result = await confirmUsdtReceipt({
  txID,
  expected,
  fullHost: process.env.NILE_FULL_HOST || process.env.NILE_URL,
  pollMs: process.env.R549_POLL_MS ? Number(process.env.R549_POLL_MS) : undefined,
  timeoutMs: process.env.R549_TIMEOUT_MS ? Number(process.env.R549_TIMEOUT_MS) : undefined,
  evidenceDir: process.env.R549_EVIDENCE || defaultR549EvidenceDir(),
});
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.ok ? 0 : 1;
