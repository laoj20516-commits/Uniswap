/**
 * R5.49 step 3 CLI — build unsigned Nile USDT transfer (permissionId=3).
 * Does not sign or broadcast.
 *
 * Required env:
 *   DEVICE_APPROVAL_OWNER (or R545_OWNER_BASE58)
 *   SYNCNODE_SIGNER_BASE58
 * Optional:
 *   R549_USDT_RECIPIENT (default: Signer S)
 *   R549_USDT_AMOUNT (base units, default: 1)
 *   R549_USDT_MAX / R549_FEE_LIMIT_SUN
 *   NILE_FULL_HOST / NILE_URL
 */
import { buildUnsignedUsdtTransfer } from '../automation/r549/build-usdt-tx.mjs';

const result = await buildUnsignedUsdtTransfer({
  owner: process.env.DEVICE_APPROVAL_OWNER || process.env.R545_OWNER_BASE58,
  signer: process.env.SYNCNODE_SIGNER_BASE58,
  recipient: process.env.R549_USDT_RECIPIENT || process.env.R536_USDT_RECIPIENT,
  amount: process.env.R549_USDT_AMOUNT || process.env.R536_USDT_AMOUNT,
  feeLimitSun: process.env.R549_FEE_LIMIT_SUN
    ? Number(process.env.R549_FEE_LIMIT_SUN)
    : undefined,
});
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.ok ? 0 : 1;
