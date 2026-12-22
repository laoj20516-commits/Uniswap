/**
 * Refresh test/utils/DeployPermit2.sol pinned runtime bytecode from a live
 * `new Permit2()` deployment (forge default chain). Artifact JSON keeps
 * immutables unlinked, so build output alone cannot satisfy testDeployPermit2().
 */
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')
const { getForgePath } = require('./forge-path.cjs')

const pkgDir = path.resolve(__dirname, '..')
const deploySolPath = path.join(pkgDir, 'test', 'utils', 'DeployPermit2.sol')
const exportHexPath = path.join(pkgDir, '.permit2-deployed-bytecode.hex')

function patchDeployPermit2Sol(normalizedHex) {
  const source = fs.readFileSync(deploySolPath, 'utf8')
  const marker = 'bytes memory bytecode =\n            hex"'
  const start = source.indexOf(marker)
  if (start === -1) {
    process.stderr.write('permit2: DeployPermit2.sol hex marker not found\n')
    process.exit(1)
  }
  const hexStart = start + marker.length
  const hexEnd = source.indexOf('";', hexStart)
  if (hexEnd === -1) {
    process.stderr.write('permit2: DeployPermit2.sol hex terminator not found\n')
    process.exit(1)
  }

  const updated = source.slice(0, hexStart) + normalizedHex + source.slice(hexEnd)
  fs.writeFileSync(deploySolPath, updated)
}

function main() {
  const forgePath = getForgePath()
  if (!forgePath) {
    process.stderr.write(
      'permit2: forge not found — install Foundry or set FOUNDRY_BIN before syncing DeployPermit2 bytecode\n',
    )
    process.exit(1)
  }

  if (fs.existsSync(exportHexPath)) {
    fs.unlinkSync(exportHexPath)
  }

  process.stdout.write('permit2: exporting Permit2 runtime bytecode via forge test…\n')
  const exportResult = spawnSync(
    forgePath,
    ['test', '--match-test', 'testExportPermit2Bytecode', '--no-match-path', 'test/integration/**'],
    { cwd: pkgDir, stdio: 'inherit', env: process.env },
  )
  if (exportResult.status !== 0) {
    process.exit(exportResult.status ?? 1)
  }

  if (!fs.existsSync(exportHexPath)) {
    process.stderr.write(
      'permit2: missing .permit2-deployed-bytecode.hex — check foundry fs_permissions\n',
    )
    process.exit(1)
  }

  const exported = fs.readFileSync(exportHexPath, 'utf8').trim()
  const normalized = exported.startsWith('0x') ? exported.slice(2) : exported
  if (!/^[0-9a-fA-F]+$/.test(normalized) || normalized.length % 2 !== 0) {
    process.stderr.write('permit2: exported bytecode hex is invalid\n')
    process.exit(1)
  }

  patchDeployPermit2Sol(normalized)
  fs.unlinkSync(exportHexPath)

  process.stdout.write(
    `permit2: synced DeployPermit2.sol bytecode (${normalized.length / 2} bytes) from live deployment\n`,
  )
}

main()
