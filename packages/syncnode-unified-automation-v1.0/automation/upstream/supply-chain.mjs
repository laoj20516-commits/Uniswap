/**
 * phase04:sbom / phase04:scan — Syft SBOM, OSV scan, Scorecard/Sigstore probes.
 */
import { existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  ROOT,
  EVIDENCE,
  WSL_WORK,
  PKG_MNT,
  ensurePhase04Dirs,
  log,
  wslBash,
  writeJson,
  sha256File,
} from './phase04-lib.mjs'

ensurePhase04Dirs()
log({ event: 'P04_SUPPLY_START' })

const mode = process.argv[2] || 'all' // sbom | scan | all

// Install syft + osv-scanner linux binaries into WSL tools (official GitHub releases)
const toolBootstrap = wslBash(`
set -euo pipefail
TOOLS=${WSL_WORK}/tools
mkdir -p "$TOOLS"
cd "$TOOLS"

if [ ! -x "$TOOLS/syft" ]; then
  curl -fsSL "https://github.com/anchore/syft/releases/download/v1.21.0/syft_1.21.0_linux_amd64.tar.gz" -o syft.tgz
  tar -xzf syft.tgz syft
  chmod +x syft
fi
./syft version || ./syft --version || true

if [ ! -x "$TOOLS/osv-scanner" ]; then
  curl -fsSL "https://github.com/google/osv-scanner/releases/download/v2.0.1/osv-scanner_linux_amd64" -o osv-scanner
  chmod +x osv-scanner
fi
./osv-scanner --version || true
echo TOOLS_OK
`, { timeoutMs: 300000 })

log({ event: 'SUPPLY_TOOLS', ok: toolBootstrap.ok, out: toolBootstrap.out.slice(-500) })

let sbom = { generated: false }
let osv = { scanned: false }
let scorecard = { ran: false, status: 'NOT_RUN' }
let sigstore = { ran: false, status: 'NOT_RUN' }

if (mode === 'sbom' || mode === 'all') {
  // SBOM over WSL workspaces that have deps + package SOURCE-MANIFEST inventory
  const sbomRun = wslBash(`
set -euo pipefail
TOOLS=${WSL_WORK}/tools
OUT=${WSL_WORK}/build-artifacts
mkdir -p "$OUT"
# Scan dependency workspaces if present
if [ -d ${WSL_WORK}/build-workspaces ]; then
  "$TOOLS/syft" dir:${WSL_WORK}/build-workspaces -o spdx-json > "$OUT/sbom-workspaces.spdx.json" 2>"$OUT/syft.err" || true
fi
# Also scan VERSION-LOCK file list as inventory document
"$TOOLS/syft" dir:${PKG_MNT}/upstream/licenses -o spdx-json > "$OUT/sbom-licenses.spdx.json" 2>>"$OUT/syft.err" || true
ls -la "$OUT"/sbom-*.spdx.json || true
echo SBOM_DONE
`, { timeoutMs: 600000 })

  const wslSbom = `${WSL_WORK}/build-artifacts/sbom-workspaces.spdx.json`
  // copy out via wsl cat
  const pull = wslBash(`
if [ -f ${WSL_WORK}/build-artifacts/sbom-workspaces.spdx.json ]; then
  cp ${WSL_WORK}/build-artifacts/sbom-workspaces.spdx.json ${PKG_MNT}/SBOM.json
  cp ${WSL_WORK}/build-artifacts/sbom-workspaces.spdx.json ${PKG_MNT}/evidence/phase04/SBOM-workspaces.spdx.json
  echo COPIED
else
  echo MISSING
fi
`)
  sbom = {
    generated: pull.out.includes('COPIED'),
    tool: 'syft v1.21.0',
    output: pull.out.includes('COPIED') ? 'SBOM.json' : null,
    logTail: (sbomRun.out + sbomRun.err + pull.out).slice(-1000),
  }
  log({ event: 'SBOM', ...sbom })
}

if (mode === 'scan' || mode === 'all') {
  const osvRun = wslBash(`
set -euo pipefail
TOOLS=${WSL_WORK}/tools
OUT=${WSL_WORK}/build-artifacts
mkdir -p "$OUT"
# Scan lockfiles under workspaces
"$TOOLS/osv-scanner" --format json -r ${WSL_WORK}/build-workspaces > "$OUT/osv.json" 2>"$OUT/osv.err" || true
cp "$OUT/osv.json" ${PKG_MNT}/evidence/phase04/OSV-SCAN.json || true
cp "$OUT/osv.err" ${PKG_MNT}/evidence/phase04/OSV-SCAN.err.txt || true
wc -c "$OUT/osv.json" || true
echo OSV_DONE
`, { timeoutMs: 600000 })

  osv = {
    scanned: existsSync(join(ROOT, 'evidence/phase04/OSV-SCAN.json')),
    tool: 'osv-scanner v2.0.1',
    output: 'evidence/phase04/OSV-SCAN.json',
    logTail: (osvRun.out + osvRun.err).slice(-800),
  }
  log({ event: 'OSV', ...osv })

  // Scorecard: requires GitHub token for many checks — probe binary/help only unless token present
  const sc = wslBash(`
set -euo pipefail
TOOLS=${WSL_WORK}/tools
if [ ! -x "$TOOLS/scorecard" ]; then
  curl -fsSL "https://github.com/ossf/scorecard/releases/download/v5.1.1/scorecard_5.1.1_linux_amd64.tar.gz" -o "$TOOLS/scorecard.tgz" || true
  if [ -f "$TOOLS/scorecard.tgz" ]; then
    tar -xzf "$TOOLS/scorecard.tgz" -C "$TOOLS" scorecard || tar -tzf "$TOOLS/scorecard.tgz" | head
    chmod +x "$TOOLS/scorecard" 2>/dev/null || true
  fi
fi
if [ -x "$TOOLS/scorecard" ]; then
  "$TOOLS/scorecard" version || "$TOOLS/scorecard" --version || true
  echo SCORECARD_PRESENT
else
  echo SCORECARD_MISSING
fi
`, { timeoutMs: 180000 })
  scorecard = {
    ran: false,
    status: sc.out.includes('SCORECARD_PRESENT')
      ? 'TOOL_PRESENT_FULL_REPO_SCAN_DEFERRED_NO_TOKEN'
      : 'TOOL_MISSING',
    note: 'Full Scorecard against GitHub repos needs GITHUB_TOKEN; not claimed PASS.',
    logTail: sc.out.slice(-400),
  }

  // Sigstore: probe cosign if available; otherwise record NOT_RUN
  const sig = wslBash(`
command -v cosign && cosign version || echo COSIGN_MISSING
`)
  sigstore = {
    ran: false,
    status: sig.out.includes('COSIGN_MISSING') ? 'COSIGN_MISSING' : 'COSIGN_PRESENT_VERIFY_DEFERRED',
    note: 'Sigstore verify deferred — no release artifact attestations claimed this round.',
  }
}

const security = {
  id: 'SECURITY-REPORT',
  updatedAt: new Date().toISOString(),
  sbom,
  osv,
  scorecard,
  sigstore,
  supplyChainVerified: false,
  note: 'SBOM/OSV execution ≠ supplyChainVerified. Scorecard/Sigstore full verify deferred.',
}
writeJson('evidence/phase04/SECURITY-REPORT.json', security)

if (sbom.generated && existsSync(join(ROOT, 'SBOM.json'))) {
  writeJson('evidence/phase04/SBOM-META.json', {
    path: 'SBOM.json',
    sha256: sha256File(join(ROOT, 'SBOM.json')),
    tool: sbom.tool,
  })
}

console.log(JSON.stringify({ sbom: sbom.generated, osv: osv.scanned, scorecard: scorecard.status, sigstore: sigstore.status }, null, 2))
log({ event: 'P04_SUPPLY_DONE' })
