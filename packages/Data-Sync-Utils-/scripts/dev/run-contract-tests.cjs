/**
 * Complete automated test runner: PATH + .env, compile, every suite.
 * Compile / coverage / storage always run (no optional skip flags).
 *
 * Usage:
 *   yarn test:all
 *   yarn test:contracts
 *   yarn test:contracts:full
 *
 * Mainnet fork suites run as dedicated steps when MAINNET_RPC_URL passes
 * archive preflight; Sepolia fork suites when SEPOLIA_RPC_URL is set. They are
 * NOT enabled for the whole Hardhat network (that would break local-chain
 * unit tests).
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { prependLocalToolPath } = require('./local-tool-path.cjs');

try {
  require('dotenv').config();
} catch (_) {
  /* optional */
}

const root = process.cwd();
const toolPaths = prependLocalToolPath(root);

const reportDir = path.join(root, 'results');
fs.mkdirSync(reportDir, { recursive: true });

const report = {
  startedAt: new Date().toISOString(),
  completedAt: null,
  toolPaths,
  mode: 'all-suites',
  steps: [],
  summary: { passed: 0, failed: 0, skipped: 0 },
};

function record(name, status, detail) {
  report.steps.push({ name, status, detail: detail || null });
  if (status === 'pass') report.summary.passed += 1;
  else if (status === 'fail') report.summary.failed += 1;
  else report.summary.skipped += 1;
  const mark = status === 'pass' ? 'PASS' : status === 'fail' ? 'FAIL' : 'SKIP';
  console.log(`[${mark}] ${name}${detail ? ` — ${detail}` : ''}`);
}

function run(label, command, commandArgs, envExtra) {
  console.log(`\n==> ${label}`);
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    env: { ...process.env, ...(envExtra || {}) },
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: 'inherit',
  });
  if (result.error && result.error.code === 'ENOENT') {
    record(label, 'fail', `${command} not found on PATH`);
    return false;
  }
  const code = result.status == null ? 1 : result.status;
  if (code === 0) {
    record(label, 'pass');
    return true;
  }
  record(label, 'fail', `exit ${code}`);
  return false;
}

function yarn(label, scriptArgs, envExtra) {
  return run(label, 'yarn', scriptArgs, envExtra);
}

function commandExists(bin) {
  const probe = spawnSync(bin, ['--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return !probe.error && probe.status === 0;
}

const PREFLIGHT_FAILURE_PREFIX = 'Mainnet fork preflight failed:';
const YARN_NOISE = /^(yarn run v|\$ |error Command failed|info Visit )/;

function preflightFailureReason(preflight) {
  const lines = `${preflight.stderr || ''}\n${preflight.stdout || ''}`
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const reported = lines.find((line) => line.startsWith(PREFLIGHT_FAILURE_PREFIX));
  if (reported) {
    return reported.slice(PREFLIGHT_FAILURE_PREFIX.length).trim();
  }
  const meaningful = lines.filter((line) => !YARN_NOISE.test(line));
  if (meaningful.length > 0) {
    return meaningful[meaningful.length - 1];
  }
  if (preflight.error) {
    return preflight.error.message;
  }
  return `mainnet fork preflight failed (exit ${preflight.status ?? 'unknown'})`;
}

function mainnetForkReady() {
  const rpc = (process.env.MAINNET_RPC_URL || '').trim();
  if (!rpc) {
    return { ok: false, reason: 'MAINNET_RPC_URL empty' };
  }
  const preflight = spawnSync(
    'yarn',
    ['ts-node', 'scripts/check-mainnet-fork.ts'],
    {
      cwd: root,
      env: process.env,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    }
  );
  if (preflight.status === 0) {
    return { ok: true, reason: 'archive RPC preflight passed' };
  }
  return { ok: false, reason: preflightFailureReason(preflight) };
}

console.log('Complete test runner (compile + all tests + coverage always)');
console.log(
  `Tool PATH prepended (${toolPaths.length}): ${toolPaths.join(' | ') || '(none)'}`
);

const fork = mainnetForkReady();
const sepoliaFork = (process.env.SEPOLIA_RPC_URL || '').trim()
  ? { ok: true, reason: 'SEPOLIA_RPC_URL set' }
  : { ok: false, reason: 'SEPOLIA_RPC_URL empty' };
console.log(
  JSON.stringify(
    {
      MAINNET_RPC_URL: process.env.MAINNET_RPC_URL ? '(set)' : '(empty)',
      mainnetForkSuites: fork.ok ? 'will run' : fork.reason,
      SEPOLIA_RPC_URL: sepoliaFork.ok ? '(set)' : '(empty)',
      sepoliaForkSuites: sepoliaFork.ok ? 'will run' : sepoliaFork.reason,
    },
    null,
    2
  )
);

let ok = true;

// Clear fork flags for local-chain suites (must not fork the whole Hardhat network).
const localEnv = {
  MAINNET_FORK: '0',
  MAINNET_FORK_FOUNDRY: '0',
  SEPOLIA_FORK: '0',
};

ok = yarn('hardhat compile', ['hardhat', 'compile'], localEnv) && ok;
if (commandExists('forge')) {
  ok = yarn('forge build', ['forge:build'], localEnv) && ok;
} else {
  record('forge build', 'fail', 'forge not on PATH');
  ok = false;
}

ok = yarn('hardhat test (all local-chain suites)', ['test'], localEnv) && ok;

if (commandExists('forge')) {
  ok = yarn('forge test (all local-chain suites)', ['forge:test'], localEnv) && ok;
} else {
  record('forge test', 'fail', 'forge not on PATH');
  ok = false;
}

// Dedicated fork suites (all fork cases). Require archive RPC — otherwise FAIL
// so "all tests" is not silently incomplete when operators expect fork coverage.
if (fork.ok) {
  ok =
    yarn('hardhat mainnet-fork (all fork cases)', ['test:mainnet-fork'], {
      MAINNET_FORK: '1',
      SEPOLIA_FORK: '0',
    }) && ok;
  if (commandExists('forge')) {
    ok =
      yarn('forge mainnet-fork (all fork cases)', ['forge:test:mainnet-fork'], {
        MAINNET_FORK_FOUNDRY: '1',
      }) && ok;
  } else {
    record('forge mainnet-fork', 'fail', 'forge not on PATH');
    ok = false;
  }
} else {
  record(
    'hardhat mainnet-fork',
    'fail',
    `${fork.reason} — required for complete test:all; set archive MAINNET_RPC_URL in .env`
  );
  record(
    'forge mainnet-fork',
    'fail',
    `${fork.reason} — required for complete test:all; set archive MAINNET_RPC_URL in .env`
  );
  ok = false;
}

// Pinned-block Sepolia fork: live node upgrade across builds, EIP-7702 customers.
if (sepoliaFork.ok) {
  ok =
    yarn('hardhat sepolia-fork (all fork cases)', ['test:sepolia-fork'], {
      MAINNET_FORK: '0',
    }) && ok;
} else {
  record(
    'hardhat sepolia-fork',
    'fail',
    `${sepoliaFork.reason} — required for complete test:all; set SEPOLIA_RPC_URL in .env`
  );
  ok = false;
}

ok = yarn('hardhat coverage', ['coverage'], localEnv) && ok;
ok = yarn('coverage:check', ['coverage:check'], localEnv) && ok;
if (commandExists('forge')) {
  ok = yarn('forge coverage', ['forge:coverage'], localEnv) && ok;
} else {
  record('forge coverage', 'fail', 'forge not on PATH');
  ok = false;
}
ok = yarn('storage:check', ['storage:check'], localEnv) && ok;

report.completedAt = new Date().toISOString();
const reportPath = path.join(reportDir, 'contract-tests-report.json');
fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nReport: ${reportPath}`);
console.log(
  `Summary: ${report.summary.passed} pass / ${report.summary.failed} fail / ${report.summary.skipped} skip`
);

if (!ok || report.summary.failed > 0) {
  process.exitCode = 1;
}
