/**
 * Gate for Aderyn's JSON report: every high or low finding fails the run.
 *
 *   node scripts/security/check-aderyn-report.cjs <aderyn.json>
 *
 * Reviewed false positives are silenced at the source line with
 * `// aderyn-ignore-next-line(<detector>)` so each exception stays visible in code review.
 * A report without the expected sections fails closed.
 */
const fs = require('fs');

function collectFindings(report) {
  const findings = [];
  for (const severity of ['high', 'low']) {
    const issues = report?.[`${severity}_issues`]?.issues;
    if (!Array.isArray(issues)) {
      throw new Error(`Aderyn report is missing ${severity}_issues.issues`);
    }
    for (const issue of issues) {
      for (const instance of issue.instances ?? []) {
        findings.push({
          severity,
          detector: issue.detector_name,
          title: issue.title,
          location: `${instance.contract_path}:${instance.line_no}`,
        });
      }
    }
  }
  return findings;
}

/** @returns {number} process-style status: 0 when the report has no findings. */
function checkAderynReport(reportPath) {
  if (!fs.existsSync(reportPath)) {
    console.error(`Aderyn report not found: ${reportPath}`);
    return 1;
  }
  let report;
  try {
    report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  } catch (error) {
    console.error(`Aderyn report unreadable (${reportPath}): ${error.message}`);
    return 1;
  }
  let findings;
  try {
    findings = collectFindings(report);
  } catch (error) {
    console.error(`Aderyn report malformed (${reportPath}): ${error.message}`);
    return 1;
  }
  const sourceUnits = report.files_summary?.total_source_units ?? 0;
  if (sourceUnits === 0) {
    console.error('Aderyn analysed 0 source units; check aderyn.toml src / exclude.');
    return 1;
  }
  if (findings.length === 0) {
    console.log(`Aderyn: 0 high / 0 low findings across ${sourceUnits} source units.`);
    return 0;
  }
  for (const finding of findings) {
    console.error(`[${finding.severity}] ${finding.detector} (${finding.title}) at ${finding.location}`);
  }
  console.error(
    `Aderyn: ${findings.length} finding(s). Fix them, or mark a reviewed false positive with ` +
      '`// aderyn-ignore-next-line(<detector>)` on the line above.',
  );
  return 1;
}

if (require.main === module) {
  if (!process.argv[2]) {
    console.error('usage: check-aderyn-report.cjs <aderyn.json>');
    process.exitCode = 2;
  } else {
    process.exitCode = checkAderynReport(process.argv[2]);
  }
}

module.exports = { collectFindings, checkAderynReport };
