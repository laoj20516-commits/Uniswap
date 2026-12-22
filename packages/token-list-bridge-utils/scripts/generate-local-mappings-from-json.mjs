/**
 * Emit `src/local_mappings/<chain>.mappings.ts` from each `<chain>.json`.
 * Avoids JSON ESM imports under TypeScript NodeNext.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const dir = path.join(root, 'src', 'local_mappings')

for (const name of fs.readdirSync(dir)) {
  if (!name.endsWith('.json')) continue
  const base = path.basename(name, '.json')
  const jsonPath = path.join(dir, name)
  const outPath = path.join(dir, `${base}.mappings.ts`)
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
  const varName = `${base}MappingsJson`
  const body = `/**
 * Auto-generated from local_mappings/${name}. Do not edit.
 * Regenerate: \`yarn workspace @laotl5342/token-list-bridge-utils generate:local-mappings\`
 */
const ${varName} = ${JSON.stringify(data, null, 2)} as const

export default ${varName}
`
  fs.writeFileSync(outPath, body, 'utf8')
  console.log('Wrote', path.relative(root, outPath))
}
