import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawnSync } from 'node:child_process'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const EVIDENCE = join(ROOT, 'evidence', 'phase04')
export const LOG = join(EVIDENCE, 'EXECUTION-LOG.jsonl')
export const WSL_DISTRO = 'Ubuntu'
export const WSL_WORK = '/root/syncnode-ua-phase04'
export const WSL_NODE = '/root/tools/node-v22.13.1-linux-x64/bin'
export const PKG_MNT = '/mnt/d/my-uniswap-interface-main/packages/syncnode-unified-automation-v1.0'

export function ensurePhase04Dirs() {
  for (const d of [
    EVIDENCE,
    join(ROOT, 'upstream', 'build-workspaces'),
    join(ROOT, 'upstream', 'dependency-cache'),
    join(ROOT, 'upstream', 'build-artifacts'),
    join(ROOT, 'reports'),
    join(ROOT, 'upstream', 'dependency-cache', 'wsl-scripts'),
  ]) {
    mkdirSync(d, { recursive: true })
  }
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export function log(event) {
  mkdirSync(EVIDENCE, { recursive: true })
  writeFileSync(LOG, JSON.stringify({ ts: new Date().toISOString(), ...event }) + '\n', { flag: 'a' })
}

export function readJson(relOrAbs) {
  const p = relOrAbs.startsWith(ROOT) || /^[A-Za-z]:/.test(relOrAbs) ? relOrAbs : join(ROOT, relOrAbs)
  return JSON.parse(readFileSync(p, 'utf8'))
}

export function writeJson(rel, obj) {
  const p = join(ROOT, rel)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, JSON.stringify(obj, null, 2) + '\n')
  return p
}

export function tryExec(cmd, args, opts = {}) {
  try {
    const out = execFileSync(cmd, args, {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
      ...opts,
    })
    return { ok: true, out: String(out), code: 0 }
  } catch (err) {
    return {
      ok: false,
      out: String(err?.stdout || '') + String(err?.stderr || err?.message || err),
      code: err?.status ?? 1,
    }
  }
}

/** Run bash script in WSL via temp file (avoids Windows PATH/space quoting breakage). */
export function wslBash(script, { timeoutMs = 600000, keepScript = false } = {}) {
  const scriptsDir = join(ROOT, 'upstream', 'dependency-cache', 'wsl-scripts')
  mkdirSync(scriptsDir, { recursive: true })
  const name = `p04-${Date.now()}-${Math.random().toString(16).slice(2)}.sh`
  const winPath = join(scriptsDir, name)
  const wrapped = `#!/usr/bin/env bash
set -euo pipefail
export PATH="${WSL_NODE}:/root/tools/node-v22.13.1-linux-x64/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export NPM_CONFIG_UPDATE_NOTIFIER=false
mkdir -p ${WSL_WORK}/build-workspaces ${WSL_WORK}/dependency-cache ${WSL_WORK}/build-artifacts ${WSL_WORK}/tools
${script}
`
  writeFileSync(winPath, wrapped.replace(/\r\n/g, '\n'))
  const wslPath = `${PKG_MNT}/upstream/dependency-cache/wsl-scripts/${name}`
  const r = spawnSync('wsl.exe', ['-d', WSL_DISTRO, '--', 'bash', wslPath], {
    encoding: 'utf8',
    maxBuffer: 40 * 1024 * 1024,
    timeout: timeoutMs,
  })
  if (!keepScript) {
    try {
      unlinkSync(winPath)
    } catch {
      /* ignore */
    }
  }
  return {
    ok: r.status === 0,
    code: r.status,
    out: String(r.stdout || ''),
    err: String(r.stderr || ''),
  }
}

export function loadVersionLock() {
  return readJson('VERSION-LOCK.json')
}

/** Classification for Phase 04 applicability. */
export const PHASE04_MATRIX = [
  { id: 'U01', kind: 'JS_MONOREPO', actions: ['extract', 'npm_install', 'build', 'test'], core: 'C01' },
  { id: 'U02', kind: 'PY_SDIST', actions: ['pip_install', 'test'], core: null },
  { id: 'U03', kind: 'PY_SDIST', actions: ['pip_install', 'test'], core: null },
  { id: 'U04', kind: 'C_BUILD', actions: ['extract', 'configure_build'], core: 'C10' },
  { id: 'U05', kind: 'GO_OR_BINARY', actions: ['binary_or_build', 'test'], core: 'C14' },
  { id: 'U06', kind: 'C_BUILD', actions: ['extract', 'configure_build'], core: 'C03' },
  { id: 'U07', kind: 'PY_SDIST', actions: ['pip_install', 'test'], core: null },
  { id: 'U08', kind: 'JS_PACKAGE', actions: ['extract', 'npm_install', 'build', 'test'], core: 'C13' },
  { id: 'U09', kind: 'JS_MONOREPO', actions: ['extract', 'npm_install', 'build', 'test'], core: 'C12' },
  { id: 'U10', kind: 'GO_OR_BINARY', actions: ['binary_or_build'], core: 'C11' },
  { id: 'U11', kind: 'JS_PACKAGE', actions: ['extract', 'npm_install', 'build', 'test'], core: 'C02' },
  { id: 'U12', kind: 'STANDARD', actions: ['applicability'], core: null },
  { id: 'U13', kind: 'PY_SDIST', actions: ['pip_install', 'test'], core: null },
  { id: 'U14', kind: 'JS_MONOREPO', actions: ['extract', 'npm_install', 'build', 'test'], core: null },
  { id: 'U15', kind: 'JS_MONOREPO', actions: ['extract', 'npm_install', 'build', 'test'], core: null },
  { id: 'U16', kind: 'JS_BROWSER', actions: ['extract', 'npm_install'], core: 'C08' },
  { id: 'U17', kind: 'JS_PACKAGE', actions: ['extract', 'npm_install', 'build', 'test'], core: null },
  { id: 'U18', kind: 'JS_MONOREPO', actions: ['extract', 'npm_install', 'build', 'test'], core: 'C04' },
  { id: 'U19', kind: 'DOCKER_TOOL', actions: ['docker_probe'], core: null },
  { id: 'U20', kind: 'DOCKER_RUNTIME', actions: ['docker_probe'], core: null },
  { id: 'U21', kind: 'DOCKER_TOOL', actions: ['docker_probe'], core: null },
  { id: 'U22', kind: 'SUPPLY_TOOL', actions: ['run_syft'], core: null },
  { id: 'U23', kind: 'SUPPLY_TOOL', actions: ['run_osv'], core: null },
  { id: 'U24', kind: 'SUPPLY_TOOL', actions: ['scorecard_probe'], core: null },
  { id: 'U25', kind: 'SUPPLY_TOOL', actions: ['sigstore_probe'], core: null },
  { id: 'U26', kind: 'STANDARD', actions: ['applicability'], core: null },
  { id: 'U27', kind: 'STANDARD', actions: ['applicability'], core: null },
  { id: 'U28', kind: 'STANDARD', actions: ['applicability'], core: null },
  { id: 'U29', kind: 'SDK', actions: ['macos_sdk'], core: null },
  { id: 'U30', kind: 'SDK', actions: ['swift_probe'], core: null },
  { id: 'U31', kind: 'FORMAL_TOOL', actions: ['extract', 'tlc_probe'], core: 'C05' },
  { id: 'U32', kind: 'JS_PACKAGE', actions: ['extract', 'npm_install', 'test'], core: 'C06' },
  { id: 'U33', kind: 'JS_MONOREPO', actions: ['extract', 'npm_install', 'test'], core: 'C07' },
  { id: 'U34', kind: 'BROWSER_API', actions: ['runtime_crypto'], core: 'C09' },
]

export const CORE_IDS = [
  'C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07',
  'C08', 'C09', 'C10', 'C11', 'C12', 'C13', 'C14',
]
