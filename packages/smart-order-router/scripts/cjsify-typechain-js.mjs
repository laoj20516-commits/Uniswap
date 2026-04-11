/**
 * Converts vendored TypeChain *.js under src/types from ESM to CommonJS so Jest can load them.
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const typesRoot = path.join(pkgRoot, 'src', 'types')

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, out)
    else if (ent.name.endsWith('.js')) out.push(p)
  }
  return out
}

for (const file of walk(typesRoot)) {
  let s = fs.readFileSync(file, 'utf8')
  const trimmed = s.trim()
  const withoutMap = s.replace(/\r?\n\/\/# sourceMappingURL=[^\n]*/g, '').trim()

  if (/^export\s*\{\s*\}\s*;?$/.test(withoutMap)) {
    fs.writeFileSync(file, 'module.exports = {};\n')
    continue
  }

  const exportMatch = s.match(/export class (\w+)/)
  if (!exportMatch) {
    console.warn('[cjsify] skip (no export class):', path.relative(pkgRoot, file))
    continue
  }
  const className = exportMatch[1]

  s = s.replace(
    /^import \{([^}]+)\} from "ethers";$/gm,
    'const {$1} = require("ethers");'
  )
  s = s.replace(
    /^import \{([^}]+)\} from "@ethersproject\/providers";$/gm,
    'const {$1} = require("@ethersproject/providers");'
  )

  s = s.replace(/export class /g, 'class ')
  s = s.replace(/\r?\n\/\/# sourceMappingURL=[^\n]*$/m, '')

  s = s.trimEnd()
  if (!s.includes('module.exports')) {
    s += `\nmodule.exports = { ${className} };\n`
  }
  fs.writeFileSync(file, s)
}

console.log('[cjsify] processed', walk(typesRoot).length, 'js files under src/types')
