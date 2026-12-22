/**
 * Export committed ABIs from Hardhat artifacts (artifacts/ is gitignored).
 *
 * Usage: yarn build  (or yarn export:abis after compile)
 *
 * Output: abis/SyncEngineV2.json — ABI array only (uniswap/src/abis style).
 */
const fs = require('fs')
const path = require('path')

const PACKAGE_ROOT = path.join(__dirname, '..')
const OUT_DIR = path.join(PACKAGE_ROOT, 'abis')

/** @type {ReadonlyArray<{ artifact: string; outName: string }>} */
const EXPORTS = [
  {
    artifact: path.join(
      PACKAGE_ROOT,
      'artifacts/contracts/logic/SyncEngineV2.sol/SyncEngineV2.json',
    ),
    outName: 'SyncEngineV2.json',
  },
  {
    artifact: path.join(
      PACKAGE_ROOT,
      'artifacts/contracts/factory/SyncNodeFactory.sol/SyncNodeFactory.json',
    ),
    outName: 'SyncNodeFactory.json',
  },
]

function main() {
  if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR, { recursive: true })
  }

  for (const { artifact, outName } of EXPORTS) {
    if (!fs.existsSync(artifact)) {
      throw new Error(
        `Missing artifact: ${artifact}\nRun hardhat compile first (yarn build).`,
      )
    }
    const json = JSON.parse(fs.readFileSync(artifact, 'utf8'))
    if (!Array.isArray(json.abi)) {
      throw new Error(`No abi array in ${artifact}`)
    }
    const outPath = path.join(OUT_DIR, outName)
    fs.writeFileSync(outPath, `${JSON.stringify(json.abi, null, 2)}\n`)
    process.stdout.write(`exported ${outName} (${json.abi.length} entries)\n`)
  }
}

main()
