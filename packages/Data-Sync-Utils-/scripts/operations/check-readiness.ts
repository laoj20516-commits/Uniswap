import path from 'path';
import { inspectOperations, loadRuntimeContext, option, writeJson } from './common';

async function main(): Promise<void> {
  const context = await loadRuntimeContext();
  const report = await inspectOperations(context);
  const failures = report.checks.filter(check => check.status === 'fail');
  const warnings = report.checks.filter(check => check.status === 'warning');
  const output = option('output') ??
    path.join('results', 'operations', `readiness-${context.chainId}-${Date.now()}.json`);
  const outputPath = writeJson(output, {
    ...report,
    readOnly: true,
    summary: {
      passed: report.checks.filter(check => check.status === 'pass').length,
      warnings: warnings.length,
      failures: failures.length,
    },
    limitations: [
      'AccessControl is not enumerable; unexpected extra role members cannot be discovered on-chain.',
      'Code hashes are evidence, not proof of source verification or third-party audit.',
    ],
  });
  console.log(JSON.stringify({ outputPath, failures: failures.length, warnings: warnings.length }, null, 2));
  if (failures.length > 0) process.exitCode = 2;
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}

export { main };
