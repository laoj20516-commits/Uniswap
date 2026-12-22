const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const VENDOR_YARN = path.join(__dirname, 'vendor', 'yarn-1.22.19.cjs');
const MIN_VENDOR_BYTES = 1000000;

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** Pinned toolchain Node home (package.json engines.node is exact), or null. */
function resolveNodeHome() {
  const local = readJson(path.join(root, '.toolchain.local.json'));
  if (local && local.windowsNodeHome) {
    const home = local.windowsNodeHome;
    if (fs.existsSync(path.join(home, 'node.exe'))) return home;
  }
  const toolchain = readJson(path.join(root, '.toolchain.json')) || {};
  const version = toolchain.nodeVersion || '22.13.1';
  const candidate = path.join('D:', 'tools', `node-v${version}-win-x64`);
  if (fs.existsSync(path.join(candidate, 'node.exe'))) return candidate;
  return null;
}

function hasVendorYarn() {
  return fs.existsSync(VENDOR_YARN) && fs.statSync(VENDOR_YARN).size >= MIN_VENDOR_BYTES;
}

/**
 * Yarn classic invocation that never spawns a `.cmd` shim: Node >= 18.20.2 /
 * 20.12.2 / 22 reject spawning `.cmd`/`.bat` without a shell (EINVAL,
 * CVE-2024-27980), leaving `stdout` undefined.
 */
function resolveYarnInvocation() {
  const env = { YARN_IGNORE_PATH: '1' };
  const nodeHome = resolveNodeHome();
  if (nodeHome) {
    // Windows env keys are case-insensitive; reuse the existing key so the
    // spread env does not end up with both `Path` and `PATH`.
    const pathKey = Object.keys(process.env).find(key => key.toUpperCase() === 'PATH') || 'PATH';
    env[pathKey] = `${nodeHome}${path.delimiter}${process.env[pathKey] || ''}`;
    env.DATA_SYNC_UTILS_NODE_HOME = nodeHome;
  }
  if (hasVendorYarn()) {
    const nodeExe =
      nodeHome && process.platform === 'win32' ? path.join(nodeHome, 'node.exe') : process.execPath;
    return { command: nodeExe, args: [VENDOR_YARN], env };
  }
  if (process.platform === 'win32') {
    throw new Error(
      `Missing Yarn classic vendor at ${VENDOR_YARN}\nRun: node scripts/dev/sync-toolchain.cjs`
    );
  }
  return { command: 'yarn', args: [], env };
}

module.exports = { resolveYarnInvocation, VENDOR_YARN };
