/**
 * Activate Node + Yarn classic for this package (independent of parent monorepo Yarn 4).
 *
 * Node cannot mutate the parent shell env. Print assignments and eval them:
 *
 *   PowerShell:
 *     Invoke-Expression (node scripts/dev/activate-toolchain.cjs --export pwsh)
 *   bash / zsh:
 *     eval "$(node scripts/dev/activate-toolchain.cjs --export bash)"
 *   cmd.exe:
 *     Prefer repo-root yarn.cmd, or:
 *     for /f "usebackq delims=" %i in (`node scripts\dev\activate-toolchain.cjs --export cmd`) do %i
 *
 * Without --export: run sync-toolchain.cjs, verify versions, print the activate one-liner.
 *
 * Usage (from package root; any Node on PATH is fine):
 *   node scripts/dev/activate-toolchain.cjs
 *   node scripts/dev/activate-toolchain.cjs --export pwsh
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function expandEnv(p) {
  return String(p).replace(/%([^%]+)%/g, (_, name) => process.env[name] || '');
}

function resolveWindowsNodeHome(toolchain, local) {
  if (local && local.windowsNodeHome) {
    const home = expandEnv(local.windowsNodeHome);
    if (fs.existsSync(path.join(home, 'node.exe'))) return path.resolve(home);
  }
  const version = toolchain.nodeVersion || '22.13.1';
  const candidates = [
    ...(toolchain.windowsNodeCandidates || []),
    path.join('D:', 'tools', `node-v${version}-win-x64`),
    path.join(process.env.LOCALAPPDATA || '', 'nvm', `v${version}`),
    path.join(process.env.ProgramFiles || '', 'nodejs'),
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const home = expandEnv(raw);
    if (home && fs.existsSync(path.join(home, 'node.exe'))) {
      return path.resolve(home);
    }
  }
  return null;
}

function resolveNodeHome() {
  const toolchain = readJson(path.join(root, '.toolchain.json'), {}) || {};
  const local = readJson(path.join(root, '.toolchain.local.json'), {}) || {};
  return resolveWindowsNodeHome(toolchain, local);
}

function requiredNodeVersion() {
  const toolchain = readJson(path.join(root, '.toolchain.json'), {}) || {};
  const pkg = readJson(path.join(root, 'package.json'), {}) || {};
  return (
    toolchain.nodeVersion ||
    (pkg.engines && pkg.engines.node) ||
    '22.13.1'
  );
}

function shellExport(format, nodeHome) {
  const yarnIgnore = '1';
  if (format === 'pwsh' || format === 'powershell' || format === 'ps1') {
    return [
      `$env:Path = '${nodeHome};' + $env:Path`,
      `$env:YARN_IGNORE_PATH = '${yarnIgnore}'`,
      `$env:DATA_SYNC_UTILS_NODE_HOME = '${nodeHome}'`,
      `Set-Location '${root.replace(/'/g, "''")}'`,
    ].join('; ');
  }
  if (format === 'cmd' || format === 'bat') {
    return [
      `cd /d "${root}"`,
      `set "PATH=${nodeHome};%PATH%"`,
      `set "YARN_IGNORE_PATH=${yarnIgnore}"`,
      `set "DATA_SYNC_UTILS_NODE_HOME=${nodeHome}"`,
    ].join('\r\n');
  }
  if (format === 'bash' || format === 'zsh' || format === 'sh') {
    const q = (s) => `'${String(s).replace(/'/g, '\'\\\'\'')}'`;
    return [
      `cd ${q(root)}`,
      `export PATH=${q(nodeHome)}:"$PATH"`,
      `export YARN_IGNORE_PATH=${q(yarnIgnore)}`,
      `export DATA_SYNC_UTILS_NODE_HOME=${q(nodeHome)}`,
    ].join('\n');
  }
  throw new Error(`Unknown --export format: ${format} (use pwsh|cmd|bash)`);
}

function runSync() {
  const syncPath = path.join(__dirname, 'sync-toolchain.cjs');
  const result = spawnSync(process.execPath, [syncPath], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status == null ? 1 : result.status);
  }
}

function verifyVersions(nodeHome) {
  const env = {
    ...process.env,
    PATH: `${nodeHome}${path.delimiter}${process.env.PATH || ''}`,
    YARN_IGNORE_PATH: '1',
    DATA_SYNC_UTILS_NODE_HOME: nodeHome,
  };
  const nodeBin = process.platform === 'win32' ? path.join(nodeHome, 'node.exe') : 'node';
  const nodeV = spawnSync(nodeBin, ['-v'], { encoding: 'utf8', env, cwd: root });
  const yarnV = spawnSync('corepack', ['yarn', '-v'], {
    encoding: 'utf8',
    env,
    cwd: root,
    shell: true,
  });
  return {
    node: (nodeV.stdout || '').trim() || '(unknown)',
    yarn: (yarnV.stdout || '').trim() || '(unknown)',
  };
}

function parseArgs(argv) {
  const args = { exportFormat: null, skipSync: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--export') {
      args.exportFormat = argv[++i];
      if (!args.exportFormat) throw new Error('--export requires pwsh|cmd|bash');
    } else if (a.startsWith('--export=')) {
      args.exportFormat = a.slice('--export='.length);
    } else if (a === '--skip-sync') {
      args.skipSync = true;
    } else if (a === '--help' || a === '-h') {
      args.help = true;
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return args;
}

function printHelp() {
  console.log(`Usage:
  node scripts/dev/activate-toolchain.cjs
  node scripts/dev/activate-toolchain.cjs --export pwsh|cmd|bash
  node scripts/dev/activate-toolchain.cjs --export pwsh --skip-sync

Apply to current shell (PowerShell):
  Invoke-Expression (node scripts/dev/activate-toolchain.cjs --export pwsh)
`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  if (!args.exportFormat && !args.skipSync) {
    runSync();
  }

  const nodeHome = resolveNodeHome();
  if (!nodeHome) {
    const version = requiredNodeVersion();
    console.error(
      `Node ${version} not found. Set windowsNodeHome in .toolchain.local.json (see .toolchain.local.json.example)`,
    );
    process.exit(1);
  }

  if (args.exportFormat) {
    process.stdout.write(`${shellExport(args.exportFormat, nodeHome)}\n`);
    return;
  }

  const versions = verifyVersions(nodeHome);
  console.log(`toolchain OK  node=${versions.node}  yarn=${versions.yarn}  home=${nodeHome}`);
  console.log('');
  console.log('Apply to this shell (PowerShell):');
  console.log(
    '  Invoke-Expression (node scripts/dev/activate-toolchain.cjs --export pwsh --skip-sync)',
  );
  console.log('Or use repo wrappers: .\\yarn.cmd / .\\yarn.ps1');
}

main();
