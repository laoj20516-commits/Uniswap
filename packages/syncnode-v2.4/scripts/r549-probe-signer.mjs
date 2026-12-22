/**
 * R5.49 step 2 CLI — local Signer S signature probe (no broadcast).
 *
 * Required env:
 *   DEVICE_APPROVAL_OWNER (or R545_OWNER_BASE58)
 *   SYNCNODE_SIGNER_BASE58
 * Optional:
 *   SYNCNODE_SIGNER_DIR / SYNCNODE_SIGNER_KEY_FILE / V25_CONFIG
 */
import { probeSignerS } from '../automation/r549/probe-signer.mjs';

const result = await probeSignerS({
  owner: process.env.DEVICE_APPROVAL_OWNER || process.env.R545_OWNER_BASE58,
  signer: process.env.SYNCNODE_SIGNER_BASE58,
});
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.ok ? 0 : 1;
