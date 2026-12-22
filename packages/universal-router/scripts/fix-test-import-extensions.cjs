#!/usr/bin/env node
/**
 * One-off helper: append .ts to extensionless relative imports under test/ (ESM + Hardhat).
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', 'test')
const HAS_EXT = /\.(ts|tsx|js|cjs|json|mjs)$/

function patchImports(content) {
  return content.replace(
    /from\s+(['"])(\.\.?\/[^'"]+)\1/g,
    (match, quote, specifier) => {
      if (HAS_EXT.test(specifier)) {
        return match
      }
      return `from ${quote}${specifier}.ts${quote}`
    },
  )
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(full)
    } else if (entry.name.endsWith('.ts')) {
      const original = fs.readFileSync(full, 'utf8')
      const updated = patchImports(original)
      if (updated !== original) {
        fs.writeFileSync(full, updated, 'utf8')
        console.log('patched', path.relative(ROOT, full))
      }
    }
  }
}

walk(ROOT)
