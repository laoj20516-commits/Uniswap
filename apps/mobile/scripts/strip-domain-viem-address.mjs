import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../src')

/**
 * Official contract: domain/mobile code uses the ambient global `Address` (`string` in root index.d.ts),
 * matching `Account.address` — not viem's branded `0x${string}`. Same policy as
 * `packages/uniswap/scripts/strip-domain-viem-address.mjs`.
 */
function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) {
      walk(p, out)
    } else if (/\.(ts|tsx)$/.test(ent.name)) {
      out.push(p)
    }
  }
  return out
}

function stripAddressFromViemImport(src) {
  let next = src
  next = next.replace(/^import \{ Address \} from 'viem'\r?\n/gm, '')
  next = next.replace(/^import type \{ Address \} from 'viem'\r?\n/gm, '')
  next = next.replace(/^import \{ Address \} from "viem"\r?\n/gm, '')
  next = next.replace(/^import type \{ Address \} from "viem"\r?\n/gm, '')

  next = next.replace(/import (type )?\{([^}]*)\} from ['"]viem['"]/g, (full, typePrefix, body) => {
    if (!/\bAddress\b/.test(body)) {
      return full
    }
    const parts = body
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((s) => s !== 'Address' && !/^type Address$/.test(s) && s !== 'type Address')
    if (parts.length === 0) {
      return ''
    }
    const keyword = typePrefix ? 'import type' : 'import'
    return `${keyword} { ${parts.join(', ')} } from 'viem'`
  })

  next = next.replace(/\n{3,}/g, '\n\n')
  return next
}

const files = walk(root)
let changed = 0
for (const file of files) {
  const before = fs.readFileSync(file, 'utf8')
  if (!/from ['"]viem['"]/.test(before) || !/\bAddress\b/.test(before)) {
    continue
  }
  const after = stripAddressFromViemImport(before)
  if (after !== before) {
    fs.writeFileSync(file, after)
    changed++
    console.log('updated', path.relative(path.resolve(__dirname, '../..'), file))
  }
}
console.log('changed', changed)
