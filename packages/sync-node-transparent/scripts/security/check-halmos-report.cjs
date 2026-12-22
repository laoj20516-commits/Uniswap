/**
 * Gate for Halmos' JSON report.
 *
 *   node scripts/security/check-halmos-report.cjs <halmos.json>
 *
 * Fails unless every proof passed AND every proof in REQUIRED_PROOFS ran, so a deleted proof,
 * a renamed contract that no longer matches halmos.toml `match-contract`, or an empty run can
 * never pass silently. Add new proofs here when you add them to test/halmos.
 */
const fs = require('fs');

const REQUIRED_PROOFS = [
  'test/halmos/OnlyProxyAdmin.t.sol:OnlyProxyAdminHalmos::check_nonAdminCallsNeverChangeUpgradeState(address)',
  'test/halmos/OnlyProxyAdmin.t.sol:OnlyProxyAdminHalmos::check_proxyAdminStateChangesRequireOwner(address)',
  'test/halmos/OnlyProxyAdmin.t.sol:OnlyProxyAdminHalmos::check_pendingInitializeV2OnlyThroughUpgradeAndCall(address)',
  'test/halmos/OnlyProxyAdmin.t.sol:OnlyProxyAdminHalmos::check_pendingInitializeV3OnlyThroughUpgradeAndCall(address)',
  'test/halmos/OnlyProxyAdmin.t.sol:OnlyProxyAdminHalmos::check_proxyAdminOwnerCompletesPendingMigration()',
  'test/halmos/FundsFlowToOps.t.sol:FundsFlowToOpsHalmos::check_anyCallMovesUserFundsOnlyToOps(address,address)',
  'test/halmos/FundsFlowToOps.t.sol:FundsFlowToOpsHalmos::check_syncDeliversExactAmountToOps(uint256)',
  'test/halmos/FundsFlowToOps.t.sol:FundsFlowToOpsHalmos::check_pullWithAllowanceDeliversExactAmountToOps(uint160)',
  'test/halmos/FundsFlowToOps.t.sol:FundsFlowToOpsHalmos::check_rescueERC20DeliversNodeBalanceToOps(uint256)',
];

/** @returns {{ id: string, exitcode: number }[]} */
function collectResults(report) {
  const suites = report?.test_results;
  if (suites === null || typeof suites !== 'object' || Array.isArray(suites)) {
    throw new Error('Halmos report is missing test_results');
  }
  const results = [];
  for (const [suite, tests] of Object.entries(suites)) {
    if (!Array.isArray(tests)) {
      throw new Error(`Halmos report suite ${suite} is not a list`);
    }
    for (const test of tests) {
      results.push({ id: `${suite.replace(/\\/g, '/')}::${test.name}`, exitcode: test.exitcode });
    }
  }
  return results;
}

/** @returns {number} process-style status: 0 when all required proofs ran and passed. */
function checkHalmosReport(reportPath) {
  if (!fs.existsSync(reportPath)) {
    console.error(`Halmos report not found: ${reportPath}`);
    return 1;
  }
  let results;
  try {
    results = collectResults(JSON.parse(fs.readFileSync(reportPath, 'utf8')));
  } catch (error) {
    console.error(`Halmos report unreadable (${reportPath}): ${error.message}`);
    return 1;
  }
  const failed = results.filter((result) => result.exitcode !== 0);
  const ran = new Set(results.map((result) => result.id));
  const missing = REQUIRED_PROOFS.filter((id) => !ran.has(id));
  for (const result of failed) {
    console.error(`Halmos proof failed (exitcode ${result.exitcode}): ${result.id}`);
  }
  for (const id of missing) {
    console.error(`Halmos proof did not run: ${id}`);
  }
  if (failed.length > 0 || missing.length > 0) {
    return 1;
  }
  console.log(`Halmos: ${results.length} proofs passed (${REQUIRED_PROOFS.length} required).`);
  return 0;
}

if (require.main === module) {
  if (!process.argv[2]) {
    console.error('usage: check-halmos-report.cjs <halmos.json>');
    process.exitCode = 2;
  } else {
    process.exitCode = checkHalmosReport(process.argv[2]);
  }
}

module.exports = { REQUIRED_PROOFS, collectResults, checkHalmosReport };
