/**
 * phase04:dependencies — extract archives into WSL workspaces + install deps where applicable.
 */
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ROOT,
  PKG_MNT,
  WSL_WORK,
  ensurePhase04Dirs,
  log,
  loadVersionLock,
  wslBash,
  writeJson,
  PHASE04_MATRIX,
} from './phase04-lib.mjs'

ensurePhase04Dirs()
log({ event: 'P04_DEPS_START' })

const vl = loadVersionLock()
const byId = Object.fromEntries(vl.resources.map((r) => [r.id, r]))

/** Packages we actually extract+install this round (bounded). */
const INSTALL_QUEUE = [
  'U11', // Zod
  'U08', // JOSE
  'U32', // fast-check
  'U17', // MSW
  'U09', // SimpleWebAuthn
  'U07', // pytest sdist
  'U02', // hypothesis
  'U13', // fastapi
  // Heavy monorepos deferred unless PHASE04_HEAVY=1
  ...(process.env.PHASE04_HEAVY === '1' ? ['U33', 'U01'] : []),
]

function findArchiveRel(id) {
  const r = byId[id]
  return r?.archivePath || null
}

const results = []

for (const id of INSTALL_QUEUE) {
  const lock = byId[id]
  const matrix = PHASE04_MATRIX.find((m) => m.id === id)
  process.stdout.write(`${id} … `)
  if (!lock || lock.acquisitionStatus !== 'ACQUIRED' || !lock.archivePath) {
    const row = { id, status: 'BLOCKED', reason: 'NOT_ACQUIRED', depsInstalled: false }
    results.push(row)
    console.log(row.status)
    continue
  }

  const archiveMnt = `${PKG_MNT}/${lock.archivePath.replace(/\\/g, '/')}`
  const dest = `${WSL_WORK}/build-workspaces/${id}`

  if (matrix?.kind === 'PY_SDIST') {
    const script = `
set -euo pipefail
mkdir -p ${dest}/src ${dest}/site ${WSL_WORK}/dependency-cache/pip
rm -rf ${dest}/src/* ${dest}/site/* || true
cp "${archiveMnt}" ${dest}/sdist.tgz
tar -xzf ${dest}/sdist.tgz -C ${dest}/src
# Bootstrap pip if missing
if ! python3 -m pip --version >/tmp/pip-${id}.log 2>&1; then
  curl -fsSL https://bootstrap.pypa.io/get-pip.py -o /tmp/get-pip.py
  python3 /tmp/get-pip.py --break-system-packages >>/tmp/pip-${id}.log 2>&1
fi
python3 -m pip install --upgrade pip wheel --break-system-packages >>/tmp/pip-${id}.log 2>&1 || true
python3 -m pip install --target ${dest}/site "${archiveMnt}" --break-system-packages >>/tmp/pip-${id}.log 2>&1
find ${dest}/site -maxdepth 2 -type d | head -40 > ${dest}/pip-freeze.txt || true
cp /tmp/pip-${id}.log ${dest}/pip-install.log || true
test -d ${dest}/site
echo PIP_OK
`
    const r = wslBash(script, { timeoutMs: 600000 })
    const ok = r.ok && r.out.includes('PIP_OK')
    const row = {
      id,
      name: lock.name,
      kind: 'PY_SDIST',
      status: ok ? 'DEPS_INSTALLED' : 'FAIL',
      depsInstalled: ok,
      workspace: dest,
      logTail: (r.out + r.err).slice(-800),
    }
    results.push(row)
    console.log(row.status)
    log({ event: 'DEPS_ONE', ...row })
    continue
  }

  // JS extract + npm install
  const script = `
set -euo pipefail
echo ARCHIVE=${archiveMnt}
test -f "${archiveMnt}"
mkdir -p ${dest}/src
rm -rf ${dest}/src/* ${dest}/package || true
tar -xzf "${archiveMnt}" -C ${dest}/src
# Prefer shallowest package.json (repo root / main package), not nested examples
PJ=$(find ${dest}/src -maxdepth 5 -name package.json -printf '%d %p\\n' 2>/dev/null | sort -n | head -1 | cut -d' ' -f2- || true)
if [ -z "\$PJ" ]; then
  PJ=$(find ${dest}/src -maxdepth 5 -name package.json | awk '{ print length, \$0 }' | sort -n | head -1 | cut -d' ' -f2- || true)
fi
# Prefer packages/fast-check when monorepo
if [ -f ${dest}/src/*/packages/fast-check/package.json ]; then
  PJ=$(ls ${dest}/src/*/packages/fast-check/package.json | head -1)
fi
if [ -f ${dest}/src/*/packages/xstate/package.json ]; then
  PJ=$(ls ${dest}/src/*/packages/xstate/package.json | head -1)
fi
echo PJ=\$PJ
if [ -z "\$PJ" ]; then echo NO_PACKAGE_JSON; find ${dest}/src | head -40; exit 2; fi
ROOTDIR=\$(dirname "\$PJ")
echo ROOTDIR=\$ROOTDIR
ln -sfn "\$ROOTDIR" ${dest}/package
cd ${dest}/package
npm install --no-audit --no-fund --ignore-scripts --force >/tmp/npm-${id}.log 2>&1 || {
  echo NPM_INSTALL_FAIL
  tail -80 /tmp/npm-${id}.log || true
  exit 1
}
ls package-lock.json yarn.lock pnpm-lock.yaml 2>/dev/null > ${dest}/lockfiles.txt || true
cp /tmp/npm-${id}.log ${dest}/npm-install.log || true
echo NPM_OK
`
  const r = wslBash(script, { timeoutMs: 900000 })
  const ok = r.ok && r.out.includes('NPM_OK')
  const row = {
    id,
    name: lock.name,
    kind: matrix?.kind || 'JS',
    status: ok ? 'DEPS_INSTALLED' : 'FAIL',
    depsInstalled: ok,
    workspace: dest,
    lockfiles: null,
    logTail: (r.out + r.err).slice(-1000),
  }
  results.push(row)
  console.log(row.status)
  log({ event: 'DEPS_ONE', id, status: row.status })
}

// Mark non-queued acquired resources as DEFERRED (not FAIL)
for (const r of vl.resources) {
  if (results.some((x) => x.id === r.id)) continue
  if (r.acquisitionStatus !== 'ACQUIRED') {
    results.push({
      id: r.id,
      name: r.name,
      status: 'BLOCKED',
      reason: r.blockReason || 'NOT_ACQUIRED',
      depsInstalled: false,
    })
    continue
  }
  const m = PHASE04_MATRIX.find((x) => x.id === r.id)
  if (m?.kind === 'STANDARD' || m?.kind === 'BROWSER_API' || m?.kind === 'SDK') {
    results.push({
      id: r.id,
      name: r.name,
      status: 'N_A_NO_PACKAGE_INSTALL',
      depsInstalled: false,
      note: 'Handled in applicability / runtime probes',
    })
    continue
  }
  results.push({
    id: r.id,
    name: r.name,
    status: 'DEFERRED_THIS_ROUND',
    depsInstalled: false,
    note: 'Archive integrity retained; full install deferred to control disk/time. Not marked PASS.',
  })
}

const installed = results.filter((r) => r.depsInstalled).length
const report = {
  id: 'DEPENDENCY-REPORT',
  updatedAt: new Date().toISOString(),
  queueInstallAttempts: INSTALL_QUEUE.length,
  depsInstalled: installed,
  results,
  note: 'DEFERRED_THIS_ROUND ≠ PASS. Only DEPS_INSTALLED means install succeeded.',
}
writeJson('evidence/phase04/DEPENDENCY-REPORT.json', report)

// License rollup from Phase03 licenses + installed
const licenseItems = vl.resources.map((r) => ({
  id: r.id,
  name: r.name,
  licensePath: r.licensePath,
  licenseSpdx: r.licenseSpdx,
  present: Boolean(r.licensePath || r.licenseSpdx),
}))
writeJson('evidence/phase04/LICENSE-REPORT.json', {
  id: 'LICENSE-REPORT',
  updatedAt: new Date().toISOString(),
  recorded: licenseItems.filter((x) => x.present).length,
  total: 34,
  items: licenseItems,
})

log({ event: 'P04_DEPS_DONE', installed })
console.log(`\nDeps installed: ${installed}/${INSTALL_QUEUE.length} attempted`)
