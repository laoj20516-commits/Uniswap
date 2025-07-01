// scripts/register-workspaces.mjs
import fs from 'fs'
import path from 'path'

const ROOT = path.resolve('./')
const pkgJsonPath = path.join(ROOT, 'package.json')

const packagesDir = path.join(ROOT, 'packages')
const validDirs = fs.readdirSync(packagesDir).filter(dir =>
  fs.statSync(path.join(packagesDir, dir)).isDirectory() &&
  !dir.startsWith('.') &&
  !dir.startsWith('__')
)

const packageJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'))

packageJson.workspaces = packageJson.workspaces || []
packageJson.workspaces = [...new Set([
  ...packageJson.workspaces.filter(ws => !ws.startsWith('packages/')),
  ...validDirs.map(d => `packages/${d}`)
])]

fs.writeFileSync(pkgJsonPath, JSON.stringify(packageJson, null, 2))
console.log('✅ package.json workspaces 已更新:', packageJson.workspaces)
