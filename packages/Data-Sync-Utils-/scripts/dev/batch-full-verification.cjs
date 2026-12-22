/**
 * Full script verification runner for local Hardhat.
 * Covers offline checks, localhost reads/ops, hardhat write smokes, and unit tests.
 * Writes results/script-full-verification-report.json
 *
 * Usage (no manual PATH needed):
 *   yarn verify:full
 *   node scripts/dev/batch-full-verification.cjs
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

const toolPaths = prependLocalToolPath(process.cwd());
console.log(
  `Tool PATH prepended (${toolPaths.length}): ${toolPaths.join(' | ') || '(none found)'}`
);
console.log(
  JSON.stringify(
    {
      ALLOW_LEGACY_SCRIPTS: process.env.ALLOW_LEGACY_SCRIPTS || '',
      VERIFY_PACKAGING: process.env.VERIFY_PACKAGING || '',
      localhostRpc: 'probe deferred until localhost section',
    },
    null,
    2
  )
);

const RPC = 'http://127.0.0.1:8545';
const report = {
  startedAt: new Date().toISOString(),
  completedAt: null,
  rpc: RPC,
  toolPaths,
  groups: {},
  summary: { passed: 0, failed: 0, skipped: 0 },
};

function commandExists(bin) {
  const probe = spawnSync(bin, ['--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return probe.status === 0 || (probe.stdout || probe.stderr || '').length > 0;
}

function ensureGroup(name) {
  if (!report.groups[name]) report.groups[name] = [];
  return report.groups[name];
}

function run(group, name, command, args, opts = {}) {
  const started = Date.now();
  const env = {
    ...process.env,
    RPC_URL: RPC,
    GOVERNANCE_RPC_URL: RPC,
    ...(opts.env || {}),
  };
  console.log(`\n=== [${group}] ${name} ===`);
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: opts.timeoutMs || 180000,
  });
  const accepted = opts.acceptExitCodes || [0];
  const entry = {
    name,
    command: [command, ...args].join(' '),
    exitCode: result.status,
    durationMs: Date.now() - started,
    ok: accepted.includes(result.status),
    softFail: result.status !== 0 && accepted.includes(result.status),
    stdoutTail: (result.stdout || '').slice(-1800),
    stderrTail: (result.stderr || '').slice(-1800),
  };
  if (entry.ok) report.summary.passed += 1;
  else report.summary.failed += 1;
  ensureGroup(group).push(entry);
  console.log(
    entry.ok
      ? `PASS ${name}${entry.softFail ? ' (accepted non-zero)' : ''}`
      : `FAIL ${name} exit=${entry.exitCode}`
  );
  if (!entry.ok) {
    console.log((entry.stderrTail || entry.stdoutTail || '').slice(-900));
  }
  return entry.ok;
}

function skip(group, name, reason) {
  report.summary.skipped += 1;
  ensureGroup(group).push({ name, skipped: true, reason });
  console.log(`SKIP [${group}] ${name}: ${reason}`);
}

function yarn(group, name, yarnArgs, opts) {
  return run(group, name, 'yarn', yarnArgs, opts);
}

function hardhatRun(group, name, script, network, opts) {
  return run(
    group,
    name,
    'yarn',
    ['hardhat', 'run', script, '--network', network],
    opts
  );
}

function probeLocalhost(extraArgs = []) {
  const probeScript = path.join('scripts', 'dev', 'probe-localhost-rpc.cjs');
  const probe = spawnSync(process.execPath, [probeScript, ...extraArgs], {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: 5000,
  });
  return probe.status === 0;
}

function localhostRpcUp() {
  return probeLocalhost();
}

function readDeployedLocalhostFactory() {
  const deploymentFile = path.join('deployments', 'localhost-deployment.json');
  if (!fs.existsSync(deploymentFile)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(deploymentFile, 'utf8')).spenderFactory;
  } catch (error) {
    console.warn(`Unreadable ${deploymentFile}: ${error.message}`);
    return undefined;
  }
}

function failBootstrap(name, reason) {
  report.summary.failed += 1;
  ensureGroup('localhost-bootstrap').push({ name, ok: false, reason });
  console.error(`FAIL ${name}: ${reason}`);
  return false;
}

/**
 * Every run deploys + creates a node itself, even on a node that was already running, so the
 * localhost reads always verify this run's deployment (a reused chain may be empty after a
 * restart, or hold unrelated contracts at the deterministic Hardhat addresses).
 */
function bootstrapLocalhost() {
  const deployOk = yarn('localhost-bootstrap', 'deploy:localhost', [
    'hardhat',
    'run',
    'scripts/deploy.ts',
    '--network',
    'localhost',
  ]);
  if (!deployOk) return false;
  const nodeOk = yarn('localhost-bootstrap', 'createNode:localhost', [
    'hardhat',
    'run',
    'scripts/createNode.ts',
    '--network',
    'localhost',
  ]);
  if (!nodeOk) return false;

  const factory = readDeployedLocalhostFactory();
  if (!factory || !probeLocalhost(['--code', factory])) {
    return failBootstrap(
      'deployment-check',
      `deployments/localhost-deployment.json factory ${factory || '(missing)'} has no code after deploy`
    );
  }
  const override = process.env.FACTORY_ADDRESS;
  if (override && override.toLowerCase() !== factory.toLowerCase()) {
    return failBootstrap(
      'deployment-check',
      `FACTORY_ADDRESS=${override} would redirect localhost reads away from this run's factory ${factory}; ` +
        'unset it for verify:full'
    );
  }
  console.log(`Localhost reads will verify this run's factory ${factory}`);
  return true;
}

function ensureLocalhostReady() {
  if (localhostRpcUp()) {
    console.log('Reusing Hardhat node on 127.0.0.1:8545; deploying a fresh factory + node for this run');
    return bootstrapLocalhost();
  }
  console.log('Starting Hardhat node on 127.0.0.1:8545...');
  const hardhatCli = path.join(
    process.cwd(),
    'node_modules',
    'hardhat',
    'internal',
    'cli',
    'bootstrap.js'
  );
  if (!fs.existsSync(hardhatCli)) {
    console.error(`Hardhat CLI not found: ${hardhatCli}`);
    return false;
  }
  const outLog = path.join('results', 'hardhat-node.out.log');
  const errLog = path.join('results', 'hardhat-node.err.log');
  fs.mkdirSync('results', { recursive: true });
  const outFd = fs.openSync(outLog, 'w');
  const errFd = fs.openSync(errLog, 'w');
  // Match local-drill.ts: execPath + hardhat bootstrap; never detach on Windows
  // (Node 22 + detached + .cmd / pipe fds → spawn EINVAL).
  const child = require('child_process').spawn(
    process.execPath,
    [hardhatCli, 'node', '--hostname', '127.0.0.1', '--port', '8545'],
    {
      cwd: process.cwd(),
      env: process.env,
      detached: process.platform !== 'win32',
      stdio: ['ignore', outFd, errFd],
      windowsHide: true,
    }
  );
  child.unref();
  fs.closeSync(outFd);
  fs.closeSync(errFd);
  for (let i = 0; i < 60; i++) {
    spawnSync(
      process.platform === 'win32' ? 'timeout' : 'sleep',
      process.platform === 'win32' ? ['/t', '1', '/nobreak'] : ['1'],
      { shell: true, stdio: 'ignore' }
    );
    if (localhostRpcUp()) {
      console.log('Hardhat node is ready; bootstrapping deploy + createNode');
      return bootstrapLocalhost();
    }
  }
  console.error('Timed out waiting for Hardhat node on 127.0.0.1:8545');
  return failBootstrap('hardhat-node', 'ECONNREFUSED 127.0.0.1:8545 after start attempt');
}

// --- 0. static ---
yarn('static', 'typecheck', ['typecheck'], { timeoutMs: 120000 });
yarn('static', 'lint:scripts', [
  'eslint',
  'scripts/**/*.ts',
  'scripts/**/*.cjs',
  'utils/**/*.ts',
  'test/**/*.ts',
  '--max-warnings=0',
], { timeoutMs: 180000 });
yarn('static', 'solhint', ['solhint'], { timeoutMs: 120000 });

// --- 1. offline ---
yarn('offline', 'audit:prod', ['audit:prod']);
yarn('offline', 'security:secrets', ['security:secrets']);
yarn('offline', 'storage:check', ['storage:check'], { timeoutMs: 300000 });
yarn('offline', 'sessions:list', ['sessions:list']);
yarn('offline', 'logs:list', ['logs:list']);
yarn(
  'offline',
  'governance:encode-operation',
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
yarn(
  'offline',
  'governance:handoff-plan',
  [
    'governance:handoff-plan',
    '--',
    '--config',
    'governance/config.example.json',
    '--out',
    'results/governance/handoff-plan.example.json',
    '--offline',
  ]
);
yarn(
  'offline',
  'governance:safe-builder(help)',
  ['governance:safe-builder', '--', '--help']
);
yarn(
  'offline',
  'calculate.ts',
  ['hardhat', 'run', 'scripts/calculate.ts', '--network', 'hardhat']
);
yarn(
  'offline',
  'dist-smoke.ts',
  ['hardhat', 'run', 'scripts/dist-smoke.ts', '--network', 'hardhat']
);
run(
  'offline',
  'frontend-abi.ts',
  'yarn',
  ['ts-node', 'scripts/dev/check-frontend-abi.ts']
);

// security:static (cross-platform node runner; tools auto-discovered)
yarn('offline', 'security:static', ['security:static'], { timeoutMs: 900000 });

// forge + mainnet-fork (env: MAINNET_RPC_URL must serve archive block 22000000)
{
  const hasForge = commandExists('forge');
  const hasMainnetRpc = Boolean(process.env.MAINNET_RPC_URL?.trim());
  if (!hasForge) {
    skip('offline', 'forge:*', 'forge binary not on PATH');
  } else {
    yarn('offline', 'forge:build', ['forge:build'], { timeoutMs: 300000 });
    yarn('offline', 'forge:lint', ['forge:lint'], { timeoutMs: 120000 });
    yarn('offline', 'forge:test', ['forge:test'], { timeoutMs: 600000 });
  }
  if (!hasForge || !hasMainnetRpc) {
    skip(
      'offline',
      'mainnet-fork',
      !hasMainnetRpc
        ? 'MAINNET_RPC_URL empty in .env'
        : 'forge binary not on PATH'
    );
  } else {
    yarn('offline', 'check-mainnet-fork', [
      'ts-node',
      'scripts/check-mainnet-fork.ts',
    ]);
    yarn('offline', 'test:mainnet-fork', ['test:mainnet-fork'], {
      timeoutMs: 600000,
    });
    yarn('offline', 'forge:test:mainnet-fork', ['forge:test:mainnet-fork'], {
      timeoutMs: 600000,
    });
  }
}

// --- 2. localhost read / ops ---
if (!ensureLocalhostReady()) {
  skip(
    'localhost-read',
    'all localhost reads/ops',
    'localhost RPC unavailable (start failed)'
  );
  skip(
    'localhost-ops',
    'all localhost ops',
    'localhost RPC unavailable (start failed)'
  );
} else {
  const localhostReads = [
    ['check-factory', 'scripts/check-factory.ts'],
    ['check-factory-roles', 'scripts/check-factory-roles.ts'],
    ['checkOwner', 'scripts/checkOwner.ts'],
    ['check-upgrade-events', 'scripts/check-upgrade-events.ts'],
    ['verify-permissions', 'scripts/verify-permissions.ts'],
    ['verify-mapping-consistency', 'scripts/verify-mapping-consistency.ts'],
    ['read-local-chain-state', 'scripts/dev/read-local-chain-state.ts'],
    ['verify-nodes', 'scripts/verify-nodes.ts'],
    ['canary:status', null],
  ];
  for (const [name, script] of localhostReads) {
    if (script) hardhatRun('localhost-read', name, script, 'localhost');
  }
  yarn('localhost-read', 'canary:status:localhost', ['canary:status:localhost']);
  yarn('localhost-ops', 'ops:status', ['ops:status'], { acceptExitCodes: [0, 2] });
  yarn('localhost-ops', 'ops:readiness', ['ops:readiness'], {
    acceptExitCodes: [0, 2],
  });
  yarn('localhost-ops', 'ops:health', ['ops:health'], { acceptExitCodes: [0, 2] });
  yarn('localhost-ops', 'ops:events', ['ops:events', '--', '--from-block', '0'], {
    timeoutMs: 120000,
  });
  yarn(
    'localhost-ops',
    'ops:local-tabletop',
    ['ops:local-tabletop', '--', '--require-live'],
    { acceptExitCodes: [0, 2] }
  );
  yarn(
    'localhost-ops',
    'evidence:validate:31337',
    ['evidence:validate', '--', '--chainId', '31337', '--rpc', RPC],
    { acceptExitCodes: [0, 1] }
  );
} // end ensureLocalhostReady

// --- 3. hardhat write smokes ---
hardhatRun(
  'hardhat-write',
  'verify-implementation-compatibility',
  'scripts/verify-implementation-compatibility.ts',
  'hardhat'
);
hardhatRun(
  'hardhat-write',
  'simulate-upgrade',
  'scripts/simulate-upgrade.ts',
  'hardhat'
);
hardhatRun('hardhat-write', 'smoke-test', 'scripts/smoke-test.ts', 'hardhat');
hardhatRun(
  'hardhat-write',
  'test-owner-sync',
  'scripts/test-owner-sync.ts',
  'hardhat'
);
hardhatRun(
  'hardhat-write',
  'testUpgrade',
  'scripts/testUpgrade.ts',
  'hardhat'
);
yarn('hardhat-write', 'governance:local-drill', ['governance:local-drill']);
run(
  'hardhat-write',
  'legacy-upgradeToV2',
  'yarn',
  ['hardhat', 'run', 'scripts/legacy/upgradeToV2.ts', '--network', 'hardhat'],
  { env: { ALLOW_LEGACY_SCRIPTS: '1' } }
);

// --- 4. unit tests ---
yarn(
  'unit',
  'hardhat-test-core',
  [
    'test',
    'test/governance-operations.test.ts',
    'test/GovernanceTimelock.test.ts',
    'test/owner-wallet.test.ts',
    'test/canary-target.test.ts',
    'test/node-session.test.ts',
    'test/local-logs.test.ts',
    'test/deployment-manifest.test.ts',
  ],
  { timeoutMs: 300000 }
);

// --- 5. Sepolia readiness (read-only unless DEPLOYER + live Safe) ---
{
  const sepoliaRpc = process.env.SEPOLIA_RPC_URL?.trim();
  const deployerKey = process.env.DEPLOYER_PRIVATE_KEY?.trim();
  const publicConfirm = process.env.PUBLIC_NETWORK_CONFIRM?.trim();
  if (!sepoliaRpc) {
    skip('sepolia', 'env-readiness', 'SEPOLIA_RPC_URL empty');
  } else {
    yarn('sepolia', 'env-onchain-probe', [
      'ts-node',
      'scripts/dev/probe-sepolia-env.ts',
    ], { acceptExitCodes: [0, 1] });
    yarn(
      'sepolia',
      'governance:validate',
      ['governance:validate', '--', '--config', 'governance/sepolia.json'],
      {
        env: {
          GOVERNANCE_RPC_URL:
            process.env.GOVERNANCE_RPC_URL || sepoliaRpc,
          RPC_URL: process.env.RPC_URL || sepoliaRpc,
        },
        acceptExitCodes: [0, 1],
      }
    );
    if (!deployerKey) {
      skip(
        'sepolia',
        'sync-sepolia-config / deploy / handoff writes',
        'DEPLOYER_PRIVATE_KEY empty — set dedicated Sepolia EOA (not Hardhat #0)'
      );
    } else if (publicConfirm !== 'sepolia') {
      skip(
        'sepolia',
        'deploy / handoff writes',
        'PUBLIC_NETWORK_CONFIRM is not sepolia (leave empty until intentional write)'
      );
    } else {
      yarn(
        'sepolia',
        'governance:sync-sepolia-config',
        ['governance:sync-sepolia-config'],
        { acceptExitCodes: [0, 1] }
      );
    }
  }
}

{
  if (process.env.ALLOW_LEGACY_SCRIPTS === '1') {
    run(
      'legacy',
      'legacy-parity-smoke',
      'node',
      ['scripts/dev/run-legacy-smoke.cjs'],
      {
        env: { ALLOW_LEGACY_SCRIPTS: '1' },
        timeoutMs: 900000,
      }
    );
  } else {
    skip(
      'legacy',
      'remaining legacy write scripts',
      'set ALLOW_LEGACY_SCRIPTS=1 in .env to exercise quarantined scripts'
    );
  }
}

if (process.env.VERIFY_PACKAGING === '1') {
  yarn('packaging', 'prepare-production', ['prepare-production'], {
    timeoutMs: 300000,
  });
  yarn('packaging', 'dist:validate', ['dist:validate'], { timeoutMs: 900000 });
} else {
  skip(
    'packaging',
    'obfuscate/dist/prepare-production',
    'set VERIFY_PACKAGING=1 in .env to enable side-effect packaging'
  );
}

report.completedAt = new Date().toISOString();
fs.mkdirSync('results', { recursive: true });
const outPath = path.join('results', 'script-full-verification-report.json');
fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(`\nReport: ${outPath}`);
console.log(JSON.stringify(report.summary, null, 2));
process.exitCode = report.summary.failed > 0 ? 1 : 0;
