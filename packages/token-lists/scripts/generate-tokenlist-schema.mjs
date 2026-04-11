/**
 * Emit `src/tokenlist.schema.gen.ts` from `src/tokenlist.schema.json`.
 * Avoids `import './x.json'` under TypeScript `moduleResolution: "NodeNext"` (TS1543 / import attributes)
 * and keeps consumers working across bundlers and `tsc` settings.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const jsonPath = path.join(root, 'src', 'tokenlist.schema.json')
const outPath = path.join(root, 'src', 'tokenlist.schema.gen.ts')

const raw = fs.readFileSync(jsonPath, 'utf8')
const schema = JSON.parse(raw)
const body = `/**
 * Auto-generated from tokenlist.schema.json — do not edit.
 * Regenerate: \`yarn workspace @laotl5342/token-lists generate:schema\`
 */
const tokenListSchemaJson = ${JSON.stringify(schema, null, 2)} as const

export default tokenListSchemaJson
`
fs.writeFileSync(outPath, body, 'utf8')
console.log('Wrote', path.relative(root, outPath))
