/**
 * R5.49 step 4 CLI — policy preview + anti-replay + window + permission standing.
 * Does not sign or broadcast.
 *
 * Required env:
 *   DEVICE_APPROVAL_OWNER (or R545_OWNER_BASE58)
 *   SYNCNODE_SIGNER_BASE58
 * Optional:
 *   R549_USDT_RECIPIENT / R549_USDT_AMOUNT / R549_FEE_LIMIT_SUN
 *   R549_UNSIGNED_TX_JSON — path to step-3 JSON (uses preparedTx when present; else rebuilds)
 *   R549_SEEN_LEDGER — override local anti-replay ledger path
 *   NILE_FULL_HOST / NILE_URL
 */
import { previewUsdtPreflight } from '../automation/r549/preview-policy.mjs';

const result = await previewUsdtPreflight({
  owner: process.env.DEVICE_APPROVAL_OWNER || process.env.R545_OWNER_BASE58,
  signer: process.env.SYNCNODE_SIGNER_BASE58,
  recipient: process.env.R549_USDT_RECIPIENT || process.env.R536_USDT_RECIPIENT,
  amount: process.env.R549_USDT_AMOUNT || process.env.R536_USDT_AMOUNT,
  feeLimitSun: process.env.R549_FEE_LIMIT_SUN
    ? Number(process.env.R549_FEE_LIMIT_SUN)
    : undefined,
  unsignedPath: process.env.R549_UNSIGNED_TX_JSON || undefined,
  seenLedgerPath: process.env.R549_SEEN_LEDGER || undefined,
  rebuildIfMissing: true,
});
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.ok ? 0 : 1;
