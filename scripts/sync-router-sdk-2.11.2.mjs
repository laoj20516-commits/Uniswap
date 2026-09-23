import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const UP = path.join(root, '.tmp-router-sdk-up/sdks/router-sdk/src')
const DEST = path.join(root, 'packages/router-sdk/src')
const KEEP = new Set([
  'alphaRouter.ts',
  'alphaRouter.test.ts',
  'jsbi.d.ts',
  'providers/localGraphRouteProvider.ts',
  'providers/localGraphRouteProvider.test.ts',
  'utils/invariant.ts',
  'constants/index.ts',
])

function walk(dir, base = '') {
  const out = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = path.join(base, ent.name).replace(/\\/g, '/')
    if (ent.isDirectory()) out.push(...walk(path.join(dir, ent.name), rel))
    else out.push(rel)
  }
  return out
}

function remap(content) {
  let s = content
  s = s.replaceAll('@uniswap/sdk-core', '@laotl5342/sdk-core')
  s = s.replaceAll('@uniswap/v2-sdk', '@laotl5342/v2-sdk')
  s = s.replaceAll('@uniswap/v3-sdk', '@laotl5342/v3-sdk')
  s = s.replaceAll('@uniswap/swap-router-contracts', '@laotl5342/swap-router-contracts')
  // keep @uniswap/v4-sdk (workspace resolution to @laotl5342/v4-sdk)
  s = s.replace(/(from\s+['"])(\.[^'"]+)(['"])/g, (m, a, spec, c) => {
    if (spec.endsWith('.js') || spec.endsWith('.json') || spec.endsWith('.cjs')) return m
    return `${a}${spec}.js${c}`
  })
  if (s.includes('ISwapRouter02.json')) {
    s = s.replace(/import\s+\{\s*Interface\s*\}\s+from\s+'@ethersproject\/abi'\s*\n/, '')
    s = s.replace(
      /import\s+ISwapRouter02\s+from\s+'@laotl5342\/swap-router-contracts\/artifacts\/contracts\/interfaces\/ISwapRouter02\.sol\/ISwapRouter02\.json'\s*\n/,
      "import { ISwapRouter02_INTERFACE } from '@laotl5342/swap-router-contracts/contractEncoding'\n",
    )
    s = s.replace(/new Interface\(ISwapRouter02\.abi\)/g, 'ISwapRouter02_INTERFACE')
    s = s.replace(/ISwapRouter02\.abi/g, 'ISwapRouter02_INTERFACE')
  }
  return s
}

const backups = new Map()
for (const rel of KEEP) {
  const p = path.join(DEST, rel)
  if (fs.existsSync(p)) backups.set(rel, fs.readFileSync(p, 'utf8'))
}

for (const rel of walk(DEST)) {
  if (KEEP.has(rel)) continue
  fs.unlinkSync(path.join(DEST, rel))
}

for (const rel of walk(UP)) {
  const dst = path.join(DEST, rel)
  fs.mkdirSync(path.dirname(dst), { recursive: true })
  fs.writeFileSync(dst, remap(fs.readFileSync(path.join(UP, rel), 'utf8')))
}

for (const [rel, body] of backups) {
  const dst = path.join(DEST, rel)
  fs.mkdirSync(path.dirname(dst), { recursive: true })
  fs.writeFileSync(dst, body)
}

let index = fs.readFileSync(path.join(DEST, 'index.ts'), 'utf8')
if (!index.includes('alphaRouter')) {
  index += "\nexport * from './alphaRouter.js'\nexport * from './providers/localGraphRouteProvider.js'\n"
}
if (!index.includes('ADDRESS_ZERO')) {
  index = index.replace(
    "export * from './constants.js'\n",
    "export * from './constants.js'\n/** Explicit re-export: tsup/treeshake can drop export * constants from .d.ts */\nexport { ADDRESS_ZERO } from './constants.js'\n",
  )
}
fs.writeFileSync(path.join(DEST, 'index.ts'), index)

console.log('Synced files:', walk(DEST).length)
console.log(walk(DEST).sort().join('\n'))
