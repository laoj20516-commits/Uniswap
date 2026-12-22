/**
 * Installs the pinned Aderyn + Halmos toolchain into tools/bin (gitignored).
 *
 *   node scripts/security/install-audit-tools.cjs [--only=aderyn,halmos]
 *
 * - Release archives are verified against audit-tool-versions.cjs before use.
 * - Halmos runs in a uv-managed Python so a broken/old system Python cannot
 *   leak in (Halmos needs >= 3.11).
 * - Every cache/temp dir lives under tools/.cache (override with
 *   AUDIT_TOOLS_CACHE_DIR), never on the system drive's profile dirs. The
 *   Windows cargo build uses <cache drive>:\.audit-tools (override with
 *   AUDIT_TOOLS_SHORT_DIR) to stay under MAX_PATH.
 * - Windows: Aderyn has no upstream Windows binary, so the checksummed source
 *   archive of the same release is built with `cargo install --locked` on the
 *   nightly its rust-toolchain.toml pins (needs rustup + MSVC build tools).
 */
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const versions = require('./audit-tool-versions.cjs');

const root = path.resolve(__dirname, '..', '..');
const binDir = path.join(root, 'tools', 'bin');
const cacheDir = path.resolve(process.env.AUDIT_TOOLS_CACHE_DIR || path.join(root, 'tools', '.cache'));
const tmpDir = path.join(cacheDir, 'tmp');
const isWindows = process.platform === 'win32';
const exe = (name) => (isWindows ? `${name}.exe` : name);
const platformKey = `${process.platform}-${process.arch}`;

const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
const selected = new Set(onlyArg ? onlyArg.slice('--only='.length).split(',') : ['aderyn', 'halmos']);
for (const name of selected) {
  if (name !== 'aderyn' && name !== 'halmos') {
    throw new Error(`Unknown tool "${name}" (expected aderyn,halmos)`);
  }
}

fs.mkdirSync(binDir, { recursive: true });
fs.mkdirSync(tmpDir, { recursive: true });

const childEnv = { ...process.env, TEMP: tmpDir, TMP: tmpDir, TMPDIR: tmpDir };

function run(command, args, extraEnv = {}) {
  console.log(`$ ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...childEnv, ...extraEnv },
    stdio: 'inherit',
    shell: false,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${path.basename(command)} exited with status ${result.status}`);
  }
}

function installedVersion(binary, args = ['--version']) {
  if (!fs.existsSync(binary)) return null;
  const result = spawnSync(binary, args, { encoding: 'utf8', env: childEnv, shell: false });
  if (result.status !== 0) return null;
  return `${result.stdout}${result.stderr}`.trim();
}

function reportsVersion(output, version) {
  return output != null && new RegExp(`(^|[^0-9.])${version.replace(/\./g, '\\.')}([^0-9.]|$)`).test(output);
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function downloadVerified(tool, releaseBase, asset) {
  const target = path.join(cacheDir, 'downloads', tool, asset.name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (!fs.existsSync(target) || sha256(target) !== asset.sha256) {
    // curl honours HTTPS_PROXY / NO_PROXY, unlike Node's fetch.
    run('curl', [
      '--fail', '--location', '--silent', '--show-error', '--retry', '3',
      '--output', target, `${releaseBase}/${asset.name}`,
    ]);
  }
  const actual = sha256(target);
  if (actual !== asset.sha256) {
    fs.unlinkSync(target);
    throw new Error(`Checksum mismatch for ${asset.name}: expected ${asset.sha256}, got ${actual}`);
  }
  return target;
}

function extractBinary(archive, binaryName, dest) {
  const extractDir = path.join(cacheDir, 'extract', path.basename(archive));
  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });
  // GNU tar auto-detects .tar.gz/.tar.xz; Windows bsdtar also reads .zip.
  run('tar', ['-xf', archive, '-C', extractDir]);
  const found = findFile(extractDir, binaryName);
  if (!found) throw new Error(`${binaryName} not found inside ${path.basename(archive)}`);
  fs.copyFileSync(found, dest);
  if (!isWindows) fs.chmodSync(dest, 0o755);
  fs.rmSync(extractDir, { recursive: true, force: true });
}

function findFile(dir, name) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === name) return full;
    if (entry.isDirectory()) {
      const nested = findFile(full, name);
      if (nested) return nested;
    }
  }
  return null;
}

function resolveRustupProxy(name) {
  const fromPath = spawnSync(exe(name), ['--version'], { encoding: 'utf8', shell: false });
  if (fromPath.status === 0) return exe(name);
  const rustupDefault = path.join(os.homedir(), '.cargo', 'bin', exe(name));
  if (fs.existsSync(rustupDefault)) return rustupDefault;
  throw new Error(`${name} not found. Install rustup (https://rustup.rs) and the MSVC build tools, then retry.`);
}

function applySourcePatches(sourceDir, patches) {
  for (const patch of patches) {
    const file = path.join(sourceDir, patch.file);
    const original = fs.readFileSync(file, 'utf8');
    const content = original.replace(/\r\n/g, '\n');
    const occurrences = content.split(patch.find).length - 1;
    if (occurrences !== 1) {
      throw new Error(
        `Source patch for ${patch.file} matched ${occurrences} times (expected 1); review it for this version.`
      );
    }
    fs.writeFileSync(file, content.replace(patch.find, patch.replace));
    console.log(`patched ${patch.file}`);
  }
}

function ensureRustToolchain(toolchain, rustEnv) {
  const rustup = resolveRustupProxy('rustup');
  const listed = spawnSync(rustup, ['toolchain', 'list'], {
    encoding: 'utf8',
    env: { ...childEnv, ...rustEnv },
    shell: false,
  });
  if (listed.status === 0 && listed.stdout.split(/\r?\n/).some((line) => line.startsWith(`${toolchain}-`))) {
    return;
  }
  // rustup re-fetches the channel manifest; retry transient TLS/proxy drops.
  for (let attempt = 1; ; attempt += 1) {
    try {
      run(rustup, ['toolchain', 'install', toolchain, '--profile', 'minimal', '--no-self-update'], rustEnv);
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      console.warn(`rustup toolchain install failed (attempt ${attempt}/3), retrying...`);
    }
  }
}

function readToolchainChannel(file) {
  const match = fs.readFileSync(file, 'utf8').match(/^\s*channel\s*=\s*"([^"]+)"/m);
  if (!match) throw new Error(`No toolchain channel in ${file}`);
  return match[1];
}

function sourceBuildFingerprint(source) {
  return crypto.createHash('sha256').update(JSON.stringify([source.sha256, source.windowsPatches])).digest('hex');
}

function ensureAderyn() {
  const { version } = versions.aderyn;
  const target = path.join(binDir, exe('aderyn'));
  // A source build reports the same version with or without our patches.
  const stampFile = path.join(binDir, 'aderyn.build');
  const fingerprint = isWindows ? sourceBuildFingerprint(versions.aderyn.source) : null;
  const stampMatches = !isWindows ||
    (fs.existsSync(stampFile) && fs.readFileSync(stampFile, 'utf8').trim() === fingerprint);
  if (stampMatches && reportsVersion(installedVersion(target), version)) {
    console.log(`aderyn ${version} already installed`);
    return;
  }
  if (isWindows) {
    const { source } = versions.aderyn;
    const archive = downloadVerified('aderyn', versions.aderyn.releaseBase, source);
    // Aderyn's git dependencies contain paths that overflow MAX_PATH (260) under a
    // deep cache dir, so cargo works from a short dir on the same drive.
    const shortDir = path.resolve(
      process.env.AUDIT_TOOLS_SHORT_DIR || path.join(path.parse(cacheDir).root, '.audit-tools')
    );
    const sourceDir = path.join(shortDir, 'src');
    const cargoRoot = path.join(shortDir, 'root');
    const targetDir = path.join(shortDir, 'target');
    fs.rmSync(sourceDir, { recursive: true, force: true });
    fs.mkdirSync(sourceDir, { recursive: true });
    run('tar', ['-xf', archive, '-C', sourceDir]);
    applySourcePatches(sourceDir, source.windowsPatches);
    const crateDir = path.join(sourceDir, source.cratePath);
    // Upstream pins a nightly in rust-toolchain.toml, which `cargo install --path`
    // ignores; install that exact toolchain into an isolated RUSTUP_HOME.
    const toolchain = readToolchainChannel(path.join(crateDir, '..', 'rust-toolchain.toml'));
    const rustEnv = { RUSTUP_HOME: path.join(shortDir, 'rustup'), CARGO_HOME: path.join(shortDir, 'cargo') };
    ensureRustToolchain(toolchain, rustEnv);
    const cargoArgs = [`+${toolchain}`, 'install', '--locked', '--force', '--path', crateDir, '--root', cargoRoot];
    run(resolveRustupProxy('cargo'), cargoArgs, {
      ...rustEnv,
      CARGO_TARGET_DIR: targetDir,
    });
    fs.copyFileSync(path.join(cargoRoot, 'bin', exe('aderyn')), target);
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(sourceDir, { recursive: true, force: true });
  } else {
    const asset = versions.aderyn.assets[platformKey];
    if (!asset) throw new Error(`No pinned Aderyn release for ${platformKey}`);
    extractBinary(downloadVerified('aderyn', versions.aderyn.releaseBase, asset), 'aderyn', target);
  }
  if (!reportsVersion(installedVersion(target), version)) {
    throw new Error(`aderyn install did not produce version ${version}`);
  }
  if (isWindows) fs.writeFileSync(stampFile, `${fingerprint}\n`);
  console.log(`aderyn ${version} installed -> ${path.relative(root, target)}`);
}

function ensureUv() {
  const { version } = versions.uv;
  const target = path.join(cacheDir, 'uv', exe('uv'));
  if (reportsVersion(installedVersion(target), version)) return target;
  const asset = versions.uv.assets[platformKey];
  if (!asset) throw new Error(`No pinned uv release for ${platformKey}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  extractBinary(downloadVerified('uv', versions.uv.releaseBase, asset), exe('uv'), target);
  if (!reportsVersion(installedVersion(target), version)) {
    throw new Error(`uv install did not produce version ${version}`);
  }
  return target;
}

function ensureHalmos() {
  const { version, python } = versions.halmos;
  const target = path.join(binDir, exe('halmos'));
  if (reportsVersion(installedVersion(target), version)) {
    console.log(`halmos ${version} already installed`);
    return;
  }
  const uv = ensureUv();
  run(uv, ['tool', 'install', '--force', '--python', python, `halmos==${version}`], {
    UV_CACHE_DIR: path.join(cacheDir, 'uv-cache'),
    UV_PYTHON_INSTALL_DIR: path.join(cacheDir, 'uv-python'),
    UV_PYTHON_PREFERENCE: 'only-managed',
    UV_TOOL_DIR: path.join(cacheDir, 'uv-tools'),
    UV_TOOL_BIN_DIR: binDir,
  });
  if (!reportsVersion(installedVersion(target), version)) {
    throw new Error(`halmos install did not produce version ${version}`);
  }
  console.log(`halmos ${version} installed -> ${path.relative(root, target)}`);
}

try {
  if (selected.has('aderyn')) ensureAderyn();
  if (selected.has('halmos')) ensureHalmos();
} catch (error) {
  console.error(`install-audit-tools: ${error.message}`);
  process.exitCode = 1;
}
