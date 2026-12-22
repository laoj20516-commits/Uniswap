import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcRoot = path.join(root, 'packages/v4-sdk/src')

function walk(dir) {
  const out = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) out.push(...walk(p))
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(p)
  }
  return out
}

let updated = 0
for (const file of walk(srcRoot)) {
  const original = fs.readFileSync(file, 'utf8')
  let next = original
  next = next.replaceAll('@uniswap/sdk-core', '@laotl5342/sdk-core')
  next = next.replaceAll('@uniswap/v3-sdk', '@laotl5342/v3-sdk')
  if (next !== original) {
    fs.writeFileSync(file, next)
    updated += 1
    console.log(path.relative(root, file))
  }
}
console.log(`updated ${updated} files`)
