/**
 * Node dual CommonJS/ESM packages: do **not** set root `"type": "module"` (official
 * `@uniswap/permit2-sdk` omits it). With root ESM, TypeScript `moduleResolution: NodeNext`
 * treats `dist/types` as ESM and fails extensionless `export * from './foo'` → empty module /
 * TS2305 for named imports.
 *
 * Instead write nearer package.json markers so `exports.import` / `exports.require` stay correct
 * (see Node.js Modules: Packages).
 */
'use strict'

const fs = require('fs')
const path = require('path')

const pkgDir = path.resolve(__dirname, '..')
const cjsDir = path.join(pkgDir, 'dist', 'cjs')
const esmDir = path.join(pkgDir, 'dist', 'esm')

if (!fs.existsSync(cjsDir) || !fs.existsSync(esmDir)) {
  console.error('[write-dist-module-type] missing dist/cjs or dist/esm; run build:cjs and build:esm first')
  process.exit(1)
}

fs.writeFileSync(path.join(cjsDir, 'package.json'), `${JSON.stringify({ type: 'commonjs' }, null, 2)}\n`)
fs.writeFileSync(path.join(esmDir, 'package.json'), `${JSON.stringify({ type: 'module' }, null, 2)}\n`)
console.log('[write-dist-module-type] wrote dist/cjs and dist/esm package.json type markers')
