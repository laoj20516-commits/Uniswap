#!/usr/bin/env node
/**
 * R5.58 API bind — thin CLI over bind-core.
 * Prefer `npm run r558:run` for the unified single-session path (no duplicate unlock/watch).
 */
import {acquireOwnerSession} from './r558-owner-session.mjs';
import {loadV25, ensureLabHost, bindLabHostDevice} from './r558-bind-core.mjs';

async function main() {
  const {config, ca, v25Origin, relayOrigin, adminToken} = loadV25();
  const host = ensureLabHost(config);
  const session = await acquireOwnerSession({v25Origin, ca, config});
  const result = await bindLabHostDevice({
    config, ca, v25Origin, relayOrigin, adminToken, session, host,
  });
  console.log(JSON.stringify({
    ...result,
    note: result.alreadyBound
      ? 'Already bound — skipped re-approve'
      : 'Owner session + explicit lab-host DeviceApproval (no watch)',
  }, null, 2));
}

main().catch((e) => {
  console.log(JSON.stringify({
    ok: false,
    error: e.message,
    needsTargetOwnerSession: /TARGET_OWNER_SESSION_REQUIRED|WALLETCONNECT_SESSION_REQUIRED|VAULT_OWNER_MISMATCH/i.test(e.message),
    needsVaultUnlock: /PASSWORD_UNLOCK_FAILED|BACKUP_CUSTODY/i.test(e.message),
    PRODUCTION_E2E_SUCCESS: false,
  }, null, 2));
  process.exit(1);
});
