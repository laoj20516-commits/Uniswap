/**
 * Emit `abis/<name>.abi.ts` from each `abis/<name>.json`.
 * Keeps `.json` for typechain; TS/NodeNext consumers import `.abi.js` instead of JSON modules.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const abisDir = path.join(root, 'abis')

/** Hardhat artifacts use bytecode: { object: "0x...", sourceMap, ... }; ethers expects a hex string. */
function normalizeArtifactJson(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return data
  }
  const out = { ...data }
  const bc = out.bytecode
  if (bc && typeof bc === 'object' && typeof bc.object === 'string') {
    out.bytecode = bc.object
  }
  return out
}

for (const name of fs.readdirSync(abisDir)) {
  if (!name.endsWith('.json')) continue
  const base = path.basename(name, '.json')
  const jsonPath = path.join(abisDir, name)
  const outPath = path.join(abisDir, `${base}.abi.ts`)
  const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
  const data = normalizeArtifactJson(raw)
  const body = `/**
 * Auto-generated from abis/${name}. Do not edit.
 * Regenerate: \`yarn workspace @laotl5342/uniswapx-sdk generate:abis\`
 * Mutable ABI (no "as const") so Hardhat getContractFactory(abi, bytecode) accepts abi.
 */
const abiJson = ${JSON.stringify(data)}

export default abiJson
`
  fs.writeFileSync(outPath, body, 'utf8')
  console.log('Wrote', path.relative(root, outPath))
}
