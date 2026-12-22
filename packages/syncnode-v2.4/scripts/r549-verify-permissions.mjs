import { verifyPermissions } from '../automation/r549/verify-permissions.mjs';

// Deliberately no dotenv/config loader: only public identity and node settings are read.
const result = await verifyPermissions({
  owner: process.env.DEVICE_APPROVAL_OWNER || process.env.R545_OWNER_BASE58,
  signer: process.env.SYNCNODE_SIGNER_BASE58,
  fullHost: process.env.NILE_FULL_HOST || process.env.NILE_URL || 'https://nile.trongrid.io',
});
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.ok ? 0 : 1;
