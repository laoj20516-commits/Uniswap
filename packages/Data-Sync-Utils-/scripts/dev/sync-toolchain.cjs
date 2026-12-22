/**
 * Sync local terminal / IDE env so this package uses Node 22.13.1 + Yarn 1.22.19
 * independently of a parent monorepo (Yarn 4 / Node 22).
 *
 * Writes:
 *   - .vscode/settings.json  (terminal.integrated.env.* + npm.packageManager=npm)
 *   - .vscode/tasks.json     (hardhat node via npm run)
 *   - yarn.cmd / yarn.ps1    (repo-local wrappers → run-yarn.cjs)
 *   - scripts/dev/vendor/yarn-1.22.19.cjs  (classic CLI for installs)
 *   - .toolchain.local.json  (seeded when Node is detected)
 *
 * Activate an already-open shell (does not mutate parent env by itself):
 *   Invoke-Expression (node scripts/dev/activate-toolchain.cjs --export pwsh)
 *
 * Usage (from package root; any Node on PATH is fine for this script):
 *   node scripts/dev/sync-toolchain.cjs
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const root = path.resolve(__dirname, '../..');
const VENDOR_YARN = path.join(__dirname, 'vendor', 'yarn-1.22.19.cjs');
const VENDOR_URL =
  'https://github.com/yarnpkg/yarn/releases/download/v1.22.19/yarn-1.22.19.js';

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function downloadToFile(url, dest) {
  return new Promise((resolve, reject) => {
    const tmp = `${dest}.tmp`;
    const request = (target) => {
      https
        .get(target, (res) => {
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            request(res.headers.location);
            return;
          }
          if (!res.statusCode || res.statusCode >= 400) {
            reject(new Error(`HTTP ${res.statusCode} fetching ${target}`));
            return;
          }
          const file = fs.createWriteStream(tmp);
          res.pipe(file);
          file.on('finish', () => {
            file.close(() => {
              fs.renameSync(tmp, dest);
              resolve();
            });
          });
        })
        .on('error', reject);
    };
    request(url);
  });
}

async function ensureVendorYarn() {
  fs.mkdirSync(path.dirname(VENDOR_YARN), { recursive: true });
  if (fs.existsSync(VENDOR_YARN) && fs.statSync(VENDOR_YARN).size > 1000000) {
    return VENDOR_YARN;
  }
  console.log(`Downloading Yarn classic 1.22.19 → ${VENDOR_YARN}`);
  await downloadToFile(VENDOR_URL, VENDOR_YARN);
  return VENDOR_YARN;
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

function mergeVscodeSettings(nodeHome) {
  const vscodeDir = path.join(root, '.vscode');
  const settingsPath = path.join(vscodeDir, 'settings.json');
  fs.mkdirSync(vscodeDir, { recursive: true });
  const settings = readJson(settingsPath, {}) || {};

  const prefixed = nodeHome
    ? `${nodeHome};\${env:PATH}`
    : '${env:DATA_SYNC_UTILS_NODE_HOME};\${env:PATH}';


  settings['terminal.integrated.env.windows'] = {
    PATH: prefixed,
    YARN_IGNORE_PATH: '1',
    DATA_SYNC_UTILS_NODE_HOME: nodeHome || '',
    YARN_CACHE_FOLDER: path.join(root, '.yarn-cache'),
  };
  settings['terminal.integrated.env.linux'] = {
    YARN_IGNORE_PATH: '1',
  };
  settings['terminal.integrated.env.osx'] = {
    YARN_IGNORE_PATH: '1',
  };
  // Monorepo parent Yarn 4 breaks `yarn run` CodeLens; npm run uses local node_modules/.bin.
  settings['npm.packageManager'] = 'npm';
  settings['js/ts.tsdk.path'] = settings['js/ts.tsdk.path'] || 'node_modules/typescript/lib';
  settings['js/ts.tsdk.promptToUseWorkspaceVersion'] =
    settings['js/ts.tsdk.promptToUseWorkspaceVersion'] ?? true;

  fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
  return settingsPath;
}

function writeVscodeTasks() {
  const vscodeDir = path.join(root, '.vscode');
  const tasksPath = path.join(vscodeDir, 'tasks.json');
  fs.mkdirSync(vscodeDir, { recursive: true });
  const tasks = {
    version: '2.0.0',
    tasks: [
      {
        label: 'hardhat node',
        type: 'shell',
        command: 'npm run node',
        options: {
          cwd: '${workspaceFolder}',
          env: {
            YARN_IGNORE_PATH: '1',
          },
        },
        isBackground: true,
        problemMatcher: {
          owner: 'data-sync-utils-node',
          pattern: { regexp: '^$' },
          background: {
            activeOnStart: true,
            beginsPattern: '.',
            endsPattern: 'Started HTTP and WebSocket JSON-RPC server',
          },
        },
        presentation: {
          reveal: 'always',
          panel: 'dedicated',
          showReuseMessage: false,
        },
        detail: 'npm run (packageManager=npm). Install deps with yarn.cmd / run-yarn.cjs still.',
      },
    ],
  };
  fs.writeFileSync(tasksPath, `${JSON.stringify(tasks, null, 2)}\n`, 'utf8');
  return tasksPath;
}

function writeYarnWrappers() {
  const cmd = `@ECHO OFF
SETLOCAL
SET "YARN_IGNORE_PATH=1"
node "%~dp0scripts\\dev\\run-yarn.cjs" %*
EXIT /B %ERRORLEVEL%
`;
  fs.writeFileSync(path.join(root, 'yarn.cmd'), cmd.replace(/\n/g, '\r\n'), 'utf8');

  const ps1 = `$ErrorActionPreference = 'Stop'
$env:YARN_IGNORE_PATH = '1'
$runner = Join-Path $PSScriptRoot 'scripts\\dev\\run-yarn.cjs'
node $runner @args
exit $LASTEXITCODE
`;
  fs.writeFileSync(path.join(root, 'yarn.ps1'), ps1, 'utf8');

  return { yarnCmd: path.join(root, 'yarn.cmd') };
}

async function main() {
  const pkg = readJson(path.join(root, 'package.json'), {});
  const existingToolchain = readJson(path.join(root, '.toolchain.json'), {}) || {};
  const localExisting = readJson(path.join(root, '.toolchain.local.json'), {}) || {};

  const nodeVersion =
    (pkg.engines && pkg.engines.node) || existingToolchain.nodeVersion || '22.13.1';
  // Installs stay on Yarn classic (engines.yarn). packageManager may be npm for IDE CodeLens.
  const yarnVersion =
    (pkg.engines && pkg.engines.yarn) ||
    existingToolchain.yarnVersion ||
    '1.22.19';

  const toolchain = {
    nodeVersion,
    yarnVersion,
    windowsNodeCandidates: existingToolchain.windowsNodeCandidates || [
      `D:\\tools\\node-v${nodeVersion}-win-x64`,
      `%LOCALAPPDATA%\\nvm\\v${nodeVersion}`,
      '%ProgramFiles%\\nodejs',
    ],
    notes:
      'Machine-specific override: copy .toolchain.local.json.example → .toolchain.local.json',
  };
  fs.writeFileSync(
    path.join(root, '.toolchain.json'),
    `${JSON.stringify(toolchain, null, 2)}\n`,
    'utf8',
  );

  let nodeHome = resolveWindowsNodeHome(toolchain, localExisting);
  const localPath = path.join(root, '.toolchain.local.json');
  if (!fs.existsSync(localPath) && nodeHome) {
    fs.writeFileSync(
      localPath,
      `${JSON.stringify({ windowsNodeHome: nodeHome }, null, 2)}\n`,
      'utf8',
    );
    console.log(`wrote ${localPath}`);
  } else if (fs.existsSync(localPath)) {
    nodeHome = resolveWindowsNodeHome(toolchain, readJson(localPath, {}));
  }

  const vendorPath = await ensureVendorYarn();
  const settingsPath = mergeVscodeSettings(nodeHome);
  const tasksPath = writeVscodeTasks();
  const wrappers = writeYarnWrappers();

  console.log(`nodeHome: ${nodeHome || '(not found — set .toolchain.local.json)'}`);
  console.log(`updated: ${vendorPath}`);
  console.log(`updated: ${settingsPath}`);
  console.log(`updated: ${tasksPath}`);
  console.log(`updated: ${wrappers.yarnCmd}`);
  console.log(`updated: ${path.join(root, 'yarn.ps1')}`);
  console.log('IDE scripts: npm run <name> (packageManager=npm). Installs: .\\yarn.cmd / run-yarn.cjs');
  console.log(
    'Activate shell:  Invoke-Expression (node scripts/dev/activate-toolchain.cjs --export pwsh)',
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
