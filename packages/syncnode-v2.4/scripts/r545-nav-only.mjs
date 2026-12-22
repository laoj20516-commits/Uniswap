#!/usr/bin/env node
/**
 * R5.45 NAV_ONLY entry — inject live probe/discover/navigate, prefer iCTRL, PWA on failure.
 *
 * Required env for Appium bridge:
 *   R537_UDID / IOS_UDID
 *   R537_IOS_VERSION
 *   R537_APPIUM_SELECTORS  (JSON from real device tree)
 *   APPIUM_HUB             (default http://127.0.0.1:4723)
 * Optional:
 *   SYNCNODE_ICTRL_PAIRED=1   (after Apple pair evidence; default auto=hub ready)
 *   SYNCNODE_ICTRL_BIN        (real iCTRL binary path)
 *   R545_OWNER_BASE58 / R545_TASK_ID
 *   R545_EVIDENCE_DIR
 *
 * Exit 0: NAV_ONLY_COMPLETE via iCTRL OR clean PWA fallback wait state
 * Exit 2: hard failure (missing owner/selectors/etc.)
 */
import { runR545NavOnly } from '../automation/r545/nav-only-runner.mjs';

const owner = process.env.R545_OWNER_BASE58 || process.env.R538_OWNER_BASE58 || '';
const taskId = process.env.R545_TASK_ID || `r545-${Date.now()}`;

if (!owner) {
  console.error(JSON.stringify({
    ok: false,
    code: 'R545_OWNER_BASE58',
    hint: 'Set R545_OWNER_BASE58 to plan-locked wallet A',
  }, null, 2));
  process.exit(2);
}

const ctx = {
  taskId,
  ownerAddress: owner,
  importMode: process.env.R545_IMPORT_MODE || 'V3_KEYSTORE',
  planHash: process.env.R545_PLAN_HASH || null,
  nonce: process.env.R545_NONCE || null,
};

try {
  const out = await runR545NavOnly(ctx);
  console.log(JSON.stringify({
    ok: true,
    used: out.used,
    preferred: out.preferred,
    NAV_ONLY_COMPLETE: out.NAV_ONLY_COMPLETE === true,
    V3_EXPORT_SUCCESS: false,
    evidenceFile: out.evidenceFile,
    readiness: out.readiness,
  }, null, 2));
  process.exit(0);
} catch (e) {
  console.error(JSON.stringify({
    ok: false,
    code: e.code || 'R545_NAV_ONLY_FAILED',
    error: String(e.message || e),
    evidenceFile: e.evidenceFile || null,
  }, null, 2));
  process.exit(2);
}
