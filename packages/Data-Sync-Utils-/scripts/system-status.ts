import path from 'path';
import { inspectOperations, loadRuntimeContext, option, writeJson } from './operations/common';

export type SystemReport = Awaited<ReturnType<typeof inspectOperations>>;

export async function generateSystemReport(): Promise<SystemReport> {
  return inspectOperations(await loadRuntimeContext());
}

export function displayReport(report: SystemReport): void {
  const failures = report.checks.filter(check => check.status === 'fail');
  const warnings = report.checks.filter(check => check.status === 'warning');
  console.log(`Operations status for chain ${report.chainId}`);
  console.log(`Finalized inspection block: ${report.finalizedBlock}`);
  console.log(`Factory: ${report.manifest.contracts.factory}`);
  console.log(`Nodes: ${report.nodes.length}`);
  console.log(`Checks: ${report.checks.length - failures.length - warnings.length} pass, ` +
    `${warnings.length} warning, ${failures.length} fail`);
  for (const check of [...failures, ...warnings]) {
    console.log(`[${check.status.toUpperCase()}] ${check.name}: ${check.message}`);
  }
}

async function main(): Promise<void> {
  const report = await generateSystemReport();
  displayReport(report);
  const output = option('output') ??
    path.join('results', 'operations', `status-${report.chainId}-latest.json`);
  console.log(`Saved: ${writeJson(output, { ...report, readOnly: true })}`);
  if (report.checks.some(check => check.status === 'fail')) process.exitCode = 2;
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
