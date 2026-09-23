import fs from 'fs'
import path from 'path'

const root = path.resolve('src')
const excludeSubstrings = [
  'features/smartWallet/eip7702/',
  'features/smartWallet/delegation/hooks/useSmartWalletDelegationActions.web.ts',
  'features/smartWallet/delegation/hooks/smartWalletDelegationActionsTypes.ts',
  'features/smartWallet/delegation/hooks/useSmartWalletEnableFlow.ts',
  'features/ens/api.ts',
  'features/providers/FlashbotsRpcProvider.ts',
  'features/notifications/types.ts',
]

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) {walk(p, out)}
    else if (/\.(ts|tsx)$/.test(ent.name)) {out.push(p)}
  }
  return out
}

function stripAddressFromViemImport(src) {
  let next = src
  next = next.replace(/^import \{ Address \} from 'viem'\r?\n/gm, '')
  next = next.replace(/^import type \{ Address \} from 'viem'\r?\n/gm, '')
  next = next.replace(/^import \{ Address \} from "viem"\r?\n/gm, '')
  next = next.replace(/^import type \{ Address \} from "viem"\r?\n/gm, '')

  next = next.replace(
    /import (type )?\{([^}]*)\} from ['"]viem['"]/g,
    (full, typePrefix, body) => {
      if (!/\bAddress\b/.test(body)) {return full}
      const parts = body
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((s) => s !== 'Address' && !/^type Address$/.test(s) && s !== 'type Address')
      if (parts.length === 0) {return ''}
      const keyword = typePrefix ? 'import type' : 'import'
      return `${keyword} { ${parts.join(', ')} } from 'viem'`
    },
  )

  // Clean blank lines left by removed-only imports (collapse triple newlines lightly)
  next = next.replace(/\n{3,}/g, '\n\n')
  return next
}

const files = walk(root)
let changed = 0
for (const file of files) {
  const rel = file.split(path.sep).join('/')
  if (excludeSubstrings.some((e) => rel.includes(e))) {continue}
  const before = fs.readFileSync(file, 'utf8')
  if (!/from ['"]viem['"]/.test(before) || !/\bAddress\b/.test(before)) {continue}
  const after = stripAddressFromViemImport(before)
  if (after !== before) {
    fs.writeFileSync(file, after)
    changed++
    console.log('updated', path.relative(process.cwd(), file))
  }
}
console.log('changed', changed)
