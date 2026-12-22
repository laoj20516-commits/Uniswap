/**
 * Batch read-only script smoke runner. Writes results/script-batch-readonly-report.json
 */
const { spawnSync } = require('child_process');
const fs = require('fs');

const report = {
  startedAt: new Date().toISOString(),
  completedAt: null,
  phases: [],
  summary: { passed: 0, failed: 0, skipped: 0 },
};

function run(name, command, args, opts = {}) {
  const started = Date.now();
  const env = { ...process.env, ...(opts.env || {}) };
  console.log(`\n=== RUN ${name} ===`);
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: opts.timeoutMs || 120000,
  });
  const entry = {
    name,
    command: [command, ...args].join(' '),
    exitCode: result.status,
    durationMs: Date.now() - started,
    ok: result.status === 0,
    stdoutTail: (result.stdout || '').slice(-1500),
    stderrTail: (result.stderr || '').slice(-1500),
  };
  if (entry.ok) report.summary.passed++;
  else report.summary.failed++;
  report.phases.push(entry);
  console.log(entry.ok ? `✅ ${name}` : `❌ ${name} exit=${entry.exitCode}`);
  if (!entry.ok) {
    console.log(entry.stderrTail || entry.stdoutTail);
  }
  return entry.ok;
}

function skip(name, reason) {
  report.summary.skipped++;
  report.phases.push({ name, skipped: true, reason });
  console.log(`⏭ SKIP ${name}: ${reason}`);
}

// --- Phase A: offline / no live chain required ---
run('audit:prod', 'yarn', ['audit:prod']);
run('security:secrets', 'yarn', ['security:secrets']);
run(
  'governance:handoff-plan',
  'yarn',
  [
    'governance:handoff-plan',
    '--',
    '--config',
    'governance/config.example.json',
    '--out',
    'results/governance/handoff-plan.example.json',
  ]
);
run(
  'governance:encode-operation(sample)',
  'yarn',
  [
    'governance:encode-operation',
    '--',
    '--config',
    'governance/config.example.json',
    '--kind',
    'update-batch-limit',
    '--batch-limit',
    '25',
    '--out',
    'results/governance/sample-update-batch-limit.operation.json',
  ]
);

// frontend-abi is a module export only
skip('frontend-abi.ts', 'export-only module; no CLI entry');

report.completedAt = new Date().toISOString();
fs.mkdirSync('results', { recursive: true });
fs.writeFileSync(
  'results/script-batch-readonly-phase-a.json',
  JSON.stringify(report, null, 2)
);
console.log('\nPhase A written to results/script-batch-readonly-phase-a.json');
