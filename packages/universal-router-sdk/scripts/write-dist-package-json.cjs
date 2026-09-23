#!/usr/bin/env node
/**
 * Mark dual-package dist trees so Node does not emit MODULE_TYPELESS_PACKAGE_JSON
 * when resolving `exports.import` → dist/esm (ESM .js without a nearby "type").
 * Do not set root package.json "type":"module" — that would break dist/cjs require().
 */
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')

function writeDistPackageJson(subdir, type) {
  const dir = path.join(root, 'dist', subdir)
  if (!fs.existsSync(dir)) {
    console.error(`[ur-sdk] missing ${dir}; run tsc before write-dist-package-json`)
    process.exit(1)
  }
  fs.writeFileSync(path.join(dir, 'package.json'), `${JSON.stringify({ type }, null, 2)}\n`)
}

writeDistPackageJson('esm', 'module')
writeDistPackageJson('cjs', 'commonjs')
