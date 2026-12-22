/**
 * R5.64 Nile Active #3 single source of truth.
 * Wraps r549:verify-permissions — never the deprecated package-local nile-read.mjs.
 *
 * Usage: node automation/r564/nile-verify.mjs [ownerBase58] [signerBase58]
 * Stdout: one JSON object with { verified, address, signer, ok, source: 'r549:verify-permissions', ... }
 */
import { verifyPermissions } from '../r549/verify-permissions.mjs';

const owner = process.argv[2] || process.env.DEVICE_APPROVAL_OWNER || process.env.R545_OWNER_BASE58;
const signer = process.argv[3] || process.env.SYNCNODE_SIGNER_BASE58 || process.env.R536_SIGNER_BASE58;
const fullHost = process.env.NILE_FULL_HOST || process.env.NILE_URL || 'https://nile.trongrid.io';

const evidence = await verifyPermissions({ owner, signer, fullHost });
const out = {
  source: 'r549:verify-permissions',
  network: 'Nile',
  address: evidence.accountAddress?.base58 || owner || null,
  signer: signer || null,
  verified: Boolean(evidence.ok),
  ok: Boolean(evidence.ok),
  PRODUCTION_E2E_SUCCESS: false,
  checks: evidence.checks,
  errors: evidence.errors,
  readOnly: true,
  phase: evidence.phase,
};
console.log(JSON.stringify(out));
process.exitCode = out.verified ? 0 : 2;
