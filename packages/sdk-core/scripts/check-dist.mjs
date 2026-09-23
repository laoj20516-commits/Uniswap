/**
 * Post-build guard: dist must be loadable from Node ESM and CJS (ChainId export).
 * Prevents regressions where tsup emits extensionless multi-file ESM (breaks `import` in Node).
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'

const pkgDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'))
const main = pkg.main || 'dist/index.cjs'
const types = pkg.types || 'dist/index.d.ts'
const esm = pkg.exports?.['.']?.import || 'dist/index.js'

const required = [main, types, esm].map((f) => path.join(pkgDir, f))
const missing = required.filter((f) => !fs.existsSync(f))
if (missing.length > 0) {
  console.error('❌ Missing build outputs:', missing)
  process.exit(1)
}

const indexEsm = fs.readFileSync(path.join(pkgDir, esm), 'utf8')
if (/export \* from '\.\//.test(indexEsm) || /export \* from "\.\//.test(indexEsm)) {
  console.error(
    '❌ ESM entry still re-exports extensionless subpaths; set bundle: true in tsup.config.ts',
  )
  process.exit(1)
}

const require = createRequire(path.join(pkgDir, 'package.json'))
const cjs = require(path.join(pkgDir, main))
if (cjs.ChainId == null) {
  console.error('❌ CJS dist missing ChainId export')
  process.exit(1)
}

const esmUrl = new URL(esm, `file://${path.join(pkgDir, '/').replace(/\\/g, '/')}`).href
const mod = await import(esmUrl)
if (mod.ChainId == null) {
  console.error('❌ ESM dist missing ChainId export')
  process.exit(1)
}

console.log('✅ sdk-core dist: CJS + ESM loadable, ChainId present')
