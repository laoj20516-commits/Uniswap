/**
 * Phase B: on-chain read-only smoke against localhost Hardhat node.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');

const RPC = 'http://127.0.0.1:8545';
const report = {
  startedAt: new Date().toISOString(),
  completedAt: null,
  rpc: RPC,
  phases: [],
  summary: { passed: 0, failed: 0, skipped: 0 },
};

function run(name, command, args, opts = {}) {
  const started = Date.now();
  const env = {
    ...process.env,
    RPC_URL: RPC,
    GOVERNANCE_RPC_URL: RPC,
    ...(opts.env || {}),
  };
  console.log(`\n=== RUN ${name} ===`);
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: opts.timeoutMs || 180000,
  });
  const entry = {
    name,
    command: [command, ...args].join(' '),
    exitCode: result.status,
    durationMs: Date.now() - started,
    ok: result.status === 0 || (opts.acceptExitCodes || []).includes(result.status),
    softFail: opts.acceptExitCodes && opts.acceptExitCodes.includes(result.status),
    stdoutTail: (result.stdout || '').slice(-2000),
    stderrTail: (result.stderr || '').slice(-2000),
  };
  if (entry.ok) report.summary.passed++;
  else report.summary.failed++;
  report.phases.push(entry);
  console.log(
    entry.ok
      ? `✅ ${name}${entry.softFail ? ' (accepted non-zero)' : ''}`
      : `❌ ${name} exit=${entry.exitCode}`
  );
  if (!entry.ok || entry.softFail) {
    const tail = entry.stderrTail || entry.stdoutTail;
    if (tail) console.log(tail.slice(-800));
  }
  return entry.ok;
}

function skip(name, reason) {
  report.summary.skipped++;
  report.phases.push({ name, skipped: true, reason });
  console.log(`⏭ SKIP ${name}: ${reason}`);
}

// Unwired hardhat run scripts (read-only intent)
const hardhatRuns = [
  ['check-factory', 'scripts/check-factory.ts'],
  ['check-factory-roles', 'scripts/check-factory-roles.ts'],
  ['checkOwner', 'scripts/checkOwner.ts'],
  ['check-upgrade-events', 'scripts/check-upgrade-events.ts'],
  ['verify-permissions', 'scripts/verify-permissions.ts'],
  ['verify-mapping-consistency', 'scripts/verify-mapping-consistency.ts'],
  ['verify-implementation-compatibility', 'scripts/verify-implementation-compatibility.ts'],
  ['read-local-chain-state', 'scripts/dev/read-local-chain-state.ts'],
  ['simulate-upgrade', 'scripts/simulate-upgrade.ts'],
];

for (const [name, script] of hardhatRuns) {
  run(name, 'yarn', ['hardhat', 'run', script, '--network', 'localhost']);
}

// Yarn ops read-only (exit 2 = checks failed but script ran)
run('ops:local-tabletop', 'yarn', ['ops:local-tabletop', '--', '--require-live'], {
  acceptExitCodes: [2],
});
run('ops:readiness', 'yarn', ['ops:readiness'], { acceptExitCodes: [2] });
run('ops:status', 'yarn', ['ops:status'], { acceptExitCodes: [2] });
run('ops:health', 'yarn', ['ops:health'], { acceptExitCodes: [2] });
run('ops:events', 'yarn', ['ops:events'], { acceptExitCodes: [2], timeoutMs: 120000 });

run('node:verify:localhost', 'yarn', ['node:verify:localhost']);

run(
  'evidence:validate:31337',
  'yarn',
  ['evidence:validate', '--', '--chainId', '31337', '--rpc', RPC],
  { acceptExitCodes: [0, 1] }
);

run('sessions:list', 'yarn', ['sessions:list']);
run('logs:list', 'yarn', ['logs:list']);

skip(
  'smoke-test.ts / testUpgrade.ts / test-owner-sync.ts',
  'ad-hoc write/smoke paths; not read-only batch'
);
skip(
  'dist-smoke.ts / prepare-production / audit:package',
  'write or packaging side effects; run separately if needed'
);
skip(
  'governance:validate / sync-sepolia-config',
  'require live Sepolia Safe + DEPLOYER_PRIVATE_KEY'
);

report.completedAt = new Date().toISOString();
const phaseA = JSON.parse(
  fs.readFileSync('results/script-batch-readonly-phase-a.json', 'utf8')
);
const merged = {
  startedAt: phaseA.startedAt,
  completedAt: report.completedAt,
  summary: {
    passed: phaseA.summary.passed + report.summary.passed,
    failed: phaseA.summary.failed + report.summary.failed,
    skipped: phaseA.summary.skipped + report.summary.skipped,
  },
  phaseA: phaseA.phases,
  phaseB: report.phases,
};
fs.writeFileSync(
  'results/script-batch-readonly-report.json',
  JSON.stringify(merged, null, 2)
);
console.log('\nMerged report: results/script-batch-readonly-report.json');
console.log(JSON.stringify(merged.summary, null, 2));
process.exitCode = merged.summary.failed > 0 ? 1 : 0;
