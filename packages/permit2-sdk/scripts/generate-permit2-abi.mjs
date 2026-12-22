/**
 * Keep `src/abis/Permit2.abi.ts` in sync with `src/abis/Permit2.json` / root `abis/Permit2.json`
 * (official Uniswap/sdks loads root `abis/Permit2.json` in AllowanceProvider).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const jsonPath = path.join(root, 'src', 'abis', 'Permit2.json')
const rootAbiJson = path.join(root, 'abis', 'Permit2.json')
const outPath = path.join(root, 'src', 'abis', 'Permit2.abi.ts')

const raw = fs.readFileSync(jsonPath, 'utf8')
const abi = JSON.parse(raw)
fs.mkdirSync(path.dirname(rootAbiJson), { recursive: true })
fs.writeFileSync(rootAbiJson, raw, 'utf8')
const body = `/**
 * Auto-generated from Permit2.json — do not edit.
 * Regenerate: \`yarn workspace @laotl5342/permit2-sdk generate:abi\`
 */
const permit2AbiJson = ${JSON.stringify(abi, null, 2)} as const

export default permit2AbiJson
`
fs.writeFileSync(outPath, body, 'utf8')
console.log('Wrote', path.relative(root, outPath), 'and', path.relative(root, rootAbiJson))
