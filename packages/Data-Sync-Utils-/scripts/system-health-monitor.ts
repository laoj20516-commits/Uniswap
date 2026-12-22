import path from 'path';
import { inspectOperations, loadRuntimeContext, option, writeJson, type Check } from './operations/common';

export interface HealthCheckResult {
  timestamp: string;
  status: 'healthy' | 'warning' | 'critical';
  chainId: number;
  finalizedBlock: number;
  readOnly: true;
  checks: Check[];
}

export async function runHealthCheck(): Promise<HealthCheckResult> {
  const report = await inspectOperations(await loadRuntimeContext());
  const status = report.checks.some(check => check.status === 'fail')
    ? 'critical'
    : report.checks.some(check => check.status === 'warning')
      ? 'warning'
      : 'healthy';
  return {
    timestamp: report.generatedAt,
    status,
    chainId: report.chainId,
    finalizedBlock: report.finalizedBlock,
    readOnly: true,
    checks: report.checks,
  };
}

export function generateReadableReport(result: HealthCheckResult): string {
  const lines = [
    `Operations health: ${result.status.toUpperCase()}`,
    `Chain: ${result.chainId}`,
    `Finalized inspection block: ${result.finalizedBlock}`,
    'Mode: read-only',
    '',
    ...result.checks.map(check => `[${check.status.toUpperCase()}] ${check.name}: ${check.message}`),
  ];
  return `${lines.join('\n')}\n`;
}

async function main(): Promise<void> {
  const result = await runHealthCheck();
  const output = option('output') ??
    path.join('results', 'operations', `health-${result.chainId}-latest.json`);
  const outputPath = writeJson(output, result);
  console.log(generateReadableReport(result));
  console.log(`Saved: ${outputPath}`);
  if (result.status === 'critical') process.exitCode = 2;
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
