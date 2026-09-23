#!/usr/bin/env node
/**
 * Production closed loop for native addons that yarn install may leave unloadable (YN0009).
 *
 * Official dependency graph:
 * - backend → canvas (required; OG images)
 *   package install: `prebuild-install -r napi || node-gyp rebuild`
 *   prebuilds: GitHub Automattic/node-canvas releases (N-API)
 * - apps/mobile → @datadog/datadog-ci → ssh2 → optionalDependency cpu-features
 *   package install: `node-gyp rebuild`
 *
 * Strategy (matches prebuild-install / canvas production path):
 * 1) If already loadable → no-op
 * 2) Run the same `prebuild-install -r napi` the package uses (GitHub first)
 * 3) Retry with official env override `npm_config_canvas_binary_host_mirror`
 *    (and optional `CANVAS_BINARY_HOST_MIRROR`) — same contract as prebuild-install README
 * 4) Last resort: download the same release asset + extract into build/Release
 * 5) cpu-features: official node-gyp rebuild; on Windows, MSBuild the generated .sln if
 *    node-gyp passes an undefined project path (known local toolchain quirk)
 *
 * Wired like other root gates (`verify:yarn-patches`): root + backend postinstall.
 *
 * Usage:
 *   yarn ensure:native-deps
 *   yarn ensure:native-deps --force
 *   yarn workspace backend ensure:native
 */
'use strict'

const { spawnSync } = require('child_process')
const fs = require('fs')
const https = require('https')
const http = require('http')
const os = require('os')
const path = require('path')
const { pipeline } = require('stream/promises')
const { createWriteStream } = require('fs')

const REPO_ROOT = path.resolve(__dirname, '..')
const FORCE = process.argv.includes('--force')
const IS_WIN = process.platform === 'win32'
const PREBUILD_CACHE_DIR = path.join(REPO_ROOT, '.native-prebuilds')

/** Same host shape prebuild-install expects for `*_binary_host_mirror`. */
const DEFAULT_CANVAS_MIRRORS = [
  'https://ghfast.top/https://github.com/Automattic/node-canvas/releases/download',
  'https://mirror.ghproxy.com/https://github.com/Automattic/node-canvas/releases/download',
]

function log(msg) {
  process.stdout.write(`[ensure-native-deps] ${msg}\n`)
}

function warn(msg) {
  process.stderr.write(`[ensure-native-deps] WARN: ${msg}\n`)
}

function fail(msg) {
  process.stderr.write(`[ensure-native-deps] ERROR: ${msg}\n`)
  process.exitCode = 1
}

function tryRequire(moduleId) {
  try {
    require(moduleId)
    return true
  } catch {
    return false
  }
}

function canvasPackageRoot() {
  return path.join(REPO_ROOT, 'node_modules', 'canvas')
}

function cpuFeaturesPackageRoot() {
  return path.join(REPO_ROOT, 'node_modules', 'cpu-features')
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

/** @returns {{ version: string, napiAbi: number, assetName: string, githubAssetUrl: string }} */
function readCanvasPrebuildMeta(canvasRoot = canvasPackageRoot()) {
  const pkg = readJson(path.join(canvasRoot, 'package.json'))
  const napiVersions = pkg.binary?.napi_versions
  const napiAbi = Array.isArray(napiVersions) && napiVersions.length ? Math.max(...napiVersions) : 7
  const version = pkg.version
  const assetName = `canvas-v${version}-napi-v${napiAbi}-${process.platform}-${process.arch}.tar.gz`
  const githubAssetUrl = `https://github.com/Automattic/node-canvas/releases/download/v${version}/${assetName}`
  return { version, napiAbi, assetName, githubAssetUrl }
}

function canvasBindingPath() {
  return path.join(canvasPackageRoot(), 'build', 'Release', 'canvas.node')
}

function cpuFeaturesBindingPath() {
  return path.join(cpuFeaturesPackageRoot(), 'build', 'Release', 'cpufeatures.node')
}

function resolvePrebuildInstallBin() {
  try {
    return require.resolve('prebuild-install/bin.js', { paths: [REPO_ROOT, canvasPackageRoot()] })
  } catch {
    return null
  }
}

function resolveNodeGypBin() {
  const candidates = [
    path.join(REPO_ROOT, 'node_modules', 'node-gyp', 'bin', 'node-gyp.js'),
    path.join(cpuFeaturesPackageRoot(), 'node_modules', 'node-gyp', 'bin', 'node-gyp.js'),
  ]
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c
    }
  }
  try {
    return require.resolve('node-gyp/bin/node-gyp.js', { paths: [REPO_ROOT, cpuFeaturesPackageRoot()] })
  } catch {
    return null
  }
}

function configuredCanvasMirrors() {
  const fromEnv =
    process.env.CANVAS_BINARY_HOST_MIRROR ||
    process.env.npm_config_canvas_binary_host_mirror ||
    process.env.npm_config_canvas_binary_host
  const mirrors = []
  if (fromEnv) {
    mirrors.push(fromEnv.replace(/\/$/, ''))
  }
  for (const m of DEFAULT_CANVAS_MIRRORS) {
    if (!mirrors.includes(m)) {
      mirrors.push(m)
    }
  }
  return mirrors
}

function findMsBuild() {
  const candidates = [
    process.env.MSBUILD_PATH,
    'C:\\BuildTools\\MSBuild\\Current\\Bin\\MSBuild.exe',
    'C:\\Program Files\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\MSBuild.exe',
    'C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\MSBuild.exe',
    'C:\\Program Files\\Microsoft Visual Studio\\2022\\Community\\MSBuild\\Current\\Bin\\MSBuild.exe',
  ].filter(Boolean)

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c
    }
  }

  const vswhere = path.join(
    process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    'Microsoft Visual Studio',
    'Installer',
    'vswhere.exe',
  )
  if (fs.existsSync(vswhere)) {
    const r = spawnSync(
      vswhere,
      [
        '-latest',
        '-requires',
        'Microsoft.Component.MSBuild',
        '-find',
        'MSBuild\\**\\Bin\\MSBuild.exe',
      ],
      { encoding: 'utf8' },
    )
    const line = (r.stdout || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean)
    if (line && fs.existsSync(line)) {
      return line
    }
  }
  return null
}

function downloadToFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const file = createWriteStream(destPath)
    const get = url.startsWith('https:') ? https.get : http.get
    const req = get(
      url,
      {
        headers: { 'User-Agent': 'uniswap-interface-ensure-native-deps' },
        timeout: 120_000,
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          file.close()
          fs.unlinkSync(destPath)
          downloadToFile(res.headers.location, destPath).then(resolve, reject)
          return
        }
        if (res.statusCode !== 200) {
          file.close()
          fs.unlinkSync(destPath)
          reject(new Error(`HTTP ${res.statusCode} for ${url}`))
          return
        }
        pipeline(res, file).then(resolve, reject)
      },
    )
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy(new Error(`timeout fetching ${url}`))
    })
  })
}

function extractTarGz(archivePath, destDir) {
  fs.mkdirSync(destDir, { recursive: true })
  const r = spawnSync('tar', ['-xzf', archivePath, '-C', destDir], {
    encoding: 'utf8',
    shell: false,
  })
  if (r.status !== 0) {
    throw new Error(`tar extract failed: ${r.stderr || r.stdout || r.status}`)
  }
}

function installCanvasFromPrebuild(archivePath, canvasRoot) {
  const staging = path.join(os.tmpdir(), `canvas-prebuild-${process.pid}`)
  fs.rmSync(staging, { recursive: true, force: true })
  fs.mkdirSync(staging, { recursive: true })
  extractTarGz(archivePath, staging)
  const releaseSrc = path.join(staging, 'build', 'Release')
  if (!fs.existsSync(path.join(releaseSrc, 'canvas.node'))) {
    throw new Error('prebuild archive missing build/Release/canvas.node')
  }
  const releaseDest = path.join(canvasRoot, 'build', 'Release')
  fs.mkdirSync(releaseDest, { recursive: true })
  for (const name of fs.readdirSync(releaseSrc)) {
    fs.cpSync(path.join(releaseSrc, name), path.join(releaseDest, name), { recursive: true })
  }
  for (const rel of ['build/binding.sln', 'build/config.gypi']) {
    const src = path.join(staging, ...rel.split('/'))
    if (fs.existsSync(src)) {
      const dest = path.join(canvasRoot, ...rel.split('/'))
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.copyFileSync(src, dest)
    }
  }
  fs.rmSync(staging, { recursive: true, force: true })
}

/**
 * Official package install path: `prebuild-install -r napi` from the canvas package root.
 * @returns {boolean}
 */
function runOfficialCanvasPrebuildInstall(canvasRoot, mirrorHost) {
  const bin = resolvePrebuildInstallBin()
  if (!bin) {
    warn('prebuild-install not found; skip official install path')
    return false
  }
  const env = { ...process.env }
  // Clear so a stale User mirror does not poison the GitHub-first attempt.
  delete env.npm_config_canvas_binary_host
  delete env.npm_config_canvas_binary_host_mirror
  delete env.CANVAS_BINARY_HOST_MIRROR
  if (mirrorHost) {
    env.npm_config_canvas_binary_host_mirror = mirrorHost
  }
  log(
    mirrorHost
      ? `canvas: prebuild-install -r napi (mirror ${mirrorHost})`
      : 'canvas: prebuild-install -r napi (official GitHub host)',
  )
  const r = spawnSync(process.execPath, [bin, '-r', 'napi'], {
    cwd: canvasRoot,
    encoding: 'utf8',
    shell: false,
    env,
  })
  if (r.status !== 0) {
    const detail = (r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-5).join(' | ')
    warn(`prebuild-install failed${detail ? `: ${detail}` : ''}`)
    return false
  }
  return tryRequire(path.join(canvasRoot, 'index.js')) && fs.existsSync(canvasBindingPath())
}

async function downloadOfficialCanvasAsset(meta) {
  fs.mkdirSync(PREBUILD_CACHE_DIR, { recursive: true })
  const cached = path.join(PREBUILD_CACHE_DIR, meta.assetName)
  if (!FORCE && fs.existsSync(cached) && fs.statSync(cached).size > 1_000_000) {
    log(`using cached canvas prebuild ${cached}`)
    return cached
  }

  const urls = [meta.githubAssetUrl]
  for (const host of configuredCanvasMirrors()) {
    urls.push(`${host}/v${meta.version}/${meta.assetName}`)
  }

  let lastErr
  for (const url of urls) {
    try {
      log(`downloading official canvas release asset: ${url}`)
      const tmp = `${cached}.partial`
      if (fs.existsSync(tmp)) {
        fs.unlinkSync(tmp)
      }
      await downloadToFile(url, tmp)
      const size = fs.statSync(tmp).size
      if (size < 1_000_000) {
        fs.unlinkSync(tmp)
        throw new Error(`download too small (${size} bytes)`)
      }
      fs.renameSync(tmp, cached)
      log(`saved ${cached} (${size} bytes)`)
      return cached
    } catch (e) {
      lastErr = e
      warn(`${url} failed: ${e.message || e}`)
    }
  }
  throw lastErr || new Error('all canvas asset URLs failed')
}

async function ensureCanvas() {
  const root = canvasPackageRoot()
  if (!fs.existsSync(root)) {
    warn('canvas not installed in node_modules; skip (run yarn install first)')
    return
  }

  if (!FORCE && tryRequire(path.join(root, 'index.js')) && fs.existsSync(canvasBindingPath())) {
    log('canvas already loadable')
    return
  }

  // 1) Official install script path (GitHub)
  if (runOfficialCanvasPrebuildInstall(root, null)) {
    log('canvas OK via official prebuild-install')
    return
  }

  // 2) Same tool with host mirror (prebuild-install contract)
  for (const mirror of configuredCanvasMirrors()) {
    if (runOfficialCanvasPrebuildInstall(root, mirror)) {
      log('canvas OK via prebuild-install + binary_host_mirror')
      return
    }
  }

  // 3) Same release asset, installed the way prebuild-install would extract it
  try {
    const meta = readCanvasPrebuildMeta(root)
    log(`canvas: fallback extract of ${meta.assetName}`)
    const archive = await downloadOfficialCanvasAsset(meta)
    installCanvasFromPrebuild(archive, root)
  } catch (e) {
    fail(`canvas ensure failed: ${e.message || e}`)
    return
  }

  if (!tryRequire(path.join(root, 'index.js'))) {
    fail('canvas still fails to load after installing official prebuild asset')
    return
  }
  log('canvas OK')
}

function ensureNodeGypConfigured(pkgRoot) {
  const sln = path.join(pkgRoot, 'build', 'binding.sln')
  if (fs.existsSync(sln)) {
    return sln
  }
  const gyp = resolveNodeGypBin()
  if (!gyp) {
    throw new Error('node-gyp not found; run yarn install first')
  }
  log(`node-gyp configure in ${pkgRoot}`)
  const r = spawnSync(process.execPath, [gyp, 'configure'], {
    cwd: pkgRoot,
    encoding: 'utf8',
    shell: false,
    env: process.env,
  })
  if (r.status !== 0) {
    throw new Error(`node-gyp configure failed:\n${r.stderr || r.stdout}`)
  }
  if (!fs.existsSync(sln)) {
    throw new Error(`expected ${sln} after configure`)
  }
  return sln
}

function msbuildSolution(slnPath) {
  const msbuild = findMsBuild()
  if (!msbuild) {
    throw new Error(
      'MSBuild not found. Install VS 2022 Build Tools with C++ workload (see docs/TROUBLESHOOTING.md).',
    )
  }
  log(`MSBuild ${slnPath}`)
  const r = spawnSync(
    msbuild,
    [slnPath, '/clp:Verbosity=minimal', '/nologo', '/p:Configuration=Release;Platform=x64'],
    { encoding: 'utf8', shell: false, env: process.env },
  )
  if (r.status !== 0) {
    throw new Error(`MSBuild failed:\n${r.stderr || r.stdout}`)
  }
}

function runOfficialCpuFeaturesRebuild(pkgRoot) {
  const gyp = resolveNodeGypBin()
  if (!gyp) {
    return false
  }
  // Match package install as closely as practical (buildcheck + rebuild).
  const buildcheck = path.join(pkgRoot, 'buildcheck.js')
  if (fs.existsSync(buildcheck)) {
    spawnSync(process.execPath, [buildcheck], {
      cwd: pkgRoot,
      encoding: 'utf8',
      shell: false,
      env: process.env,
      stdio: 'ignore',
    })
  }
  log('cpu-features: node-gyp rebuild (official install path)')
  const r = spawnSync(process.execPath, [gyp, 'rebuild'], {
    cwd: pkgRoot,
    encoding: 'utf8',
    shell: false,
    env: process.env,
  })
  return (
    r.status === 0 &&
    tryRequire(path.join(pkgRoot, 'lib', 'index.js')) &&
    fs.existsSync(cpuFeaturesBindingPath())
  )
}

function ensureCpuFeatures() {
  const root = cpuFeaturesPackageRoot()
  if (!fs.existsSync(root)) {
    log('cpu-features not present (optional ssh2 dep); skip')
    return
  }

  if (!FORCE && tryRequire(path.join(root, 'lib', 'index.js')) && fs.existsSync(cpuFeaturesBindingPath())) {
    log('cpu-features already loadable')
    return
  }

  try {
    if (runOfficialCpuFeaturesRebuild(root)) {
      log('cpu-features OK via node-gyp rebuild')
      return
    }

    if (IS_WIN) {
      // node-gyp may fail with MSBuild arg undefined even when binding.sln exists
      const sln = ensureNodeGypConfigured(root)
      msbuildSolution(sln)
      if (!tryRequire(path.join(root, 'lib', 'index.js'))) {
        throw new Error('binding built but module still fails to load')
      }
      log('cpu-features OK via MSBuild on generated .sln')
      return
    }

    warn('cpu-features failed to load (optional); ssh2 will run without it')
  } catch (e) {
    warn(`cpu-features rebuild skipped/failed (optional): ${e.message || e}`)
  }
}

async function main() {
  log(`platform=${process.platform} arch=${process.arch} force=${FORCE}`)
  await ensureCanvas()
  ensureCpuFeatures()
  if (process.exitCode) {
    process.exit(process.exitCode)
  }
  log('done')
}

module.exports = {
  readCanvasPrebuildMeta,
  configuredCanvasMirrors,
  DEFAULT_CANVAS_MIRRORS,
}

if (require.main === module) {
  main().catch((e) => {
    fail(e.stack || String(e))
    process.exit(1)
  })
}
