import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ROOT,
  EVIDENCE,
  ensurePhase04Dirs,
  log,
  tryExec,
  wslBash,
  loadVersionLock,
  writeJson,
  sha256File,
} from './phase04-lib.mjs'

ensurePhase04Dirs()
writeFileSync(join(EVIDENCE, 'EXECUTION-LOG.jsonl'), '')
log({ event: 'P04_PREFLIGHT_START' })

const vl = loadVersionLock()
const p03 = {
  versionLockPresent: existsSync(join(ROOT, 'VERSION-LOCK.json')),
  acquired: vl.acquired,
  versionLocked: vl.versionLocked,
  blocked: vl.blocked,
  integrityEvidence: existsSync(join(ROOT, 'evidence', 'phase03', 'INTEGRITY-REPORT.json')),
  phase03StatusExpected: 'COMPLETED_WITH_BLOCKER',
}

const win = {
  platform: process.platform,
  node: tryExec('node', ['-v']),
  npm: tryExec('npm', ['-v']),
  git: tryExec('git', ['--version']),
  tar: tryExec('tar', ['--version']),
  freeDisk: tryExec('powershell.exe', [
    '-NoProfile',
    '-Command',
    `(Get-PSDrive D).Free`,
  ]),
}

const wsl = wslBash(`
uname -a
. /etc/os-release; echo PRETTY_NAME=$PRETTY_NAME
git --version
node -v
npm -v
python3 --version
command -v go || echo GO_MISSING
command -v rustc || echo RUST_MISSING
command -v gcc || echo GCC_MISSING
command -v docker || echo DOCKER_MISSING
command -v java || echo JAVA_MISSING
df -h / | tail -1
df -h /mnt/d | tail -1
`)

const docker = tryExec('docker', ['version'])
const xcode = tryExec('xcodebuild', ['-version'])
const swift = tryExec('swift', ['--version'])

const checks = [
  { id: 'P03_INHERIT', pass: p03.versionLockPresent && p03.integrityEvidence && p03.acquired === 33, detail: p03 },
  { id: 'WINDOWS_NODE', pass: win.node.ok, detail: win.node.out.trim() },
  { id: 'WSL_UBUNTU', pass: wsl.ok, detail: wsl.out.slice(0, 500) },
  { id: 'WSL_NODE', pass: /v22\./.test(wsl.out), detail: 'linux node in WSL' },
  { id: 'WSL_PYTHON', pass: /Python 3\./.test(wsl.out), detail: 'python3' },
  { id: 'DOCKER_DAEMON', pass: docker.ok, detail: docker.ok ? 'up' : 'STOPPED_OR_MISSING' },
  { id: 'MACOS_XCODE', pass: xcode.ok, detail: xcode.ok ? xcode.out : 'NOT_AVAILABLE_ON_WINDOWS' },
]

const report = {
  id: 'ENVIRONMENT-REPORT',
  phase: 'PHASE_04',
  updatedAt: new Date().toISOString(),
  phase03Inheritance: p03,
  windows: {
    node: win.node.out.trim(),
    npm: win.npm.out.trim(),
    git: win.git.out.trim(),
    freeBytes: Number(String(win.freeDisk.out).trim()) || null,
  },
  wsl: {
    ok: wsl.ok,
    output: wsl.out,
    err: wsl.err.slice(0, 1000),
  },
  docker: { ok: docker.ok, detail: docker.out.slice(0, 400) },
  macos: { xcodebuild: xcode.ok ? xcode.out : null, swift: swift.ok ? swift.out : null },
  checks,
  result: checks.filter((c) => ['P03_INHERIT', 'WINDOWS_NODE', 'WSL_UBUNTU', 'WSL_NODE', 'WSL_PYTHON'].includes(c.id)).every((c) => c.pass)
    ? 'PASS_WITH_ENV_GAPS'
    : 'FAIL',
  gaps: checks.filter((c) => !c.pass).map((c) => ({ id: c.id, detail: c.detail })),
  note: 'Docker stopped and macOS/Xcode absent are recorded gaps — not silently passed.',
}

writeJson('evidence/phase04/ENVIRONMENT-REPORT.json', report)
log({ event: 'P04_PREFLIGHT_DONE', result: report.result })
console.log(JSON.stringify({ result: report.result, gaps: report.gaps.map((g) => g.id) }, null, 2))
if (report.result === 'FAIL') process.exitCode = 1
