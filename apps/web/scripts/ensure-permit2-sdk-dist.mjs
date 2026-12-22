/**
 * Jest / Webpack：`@uniswap/permit2-sdk` → `npm:@laotl5342/permit2-sdk@workspace:*` → `packages/permit2-sdk`.
 * Layout matches official @uniswap/permit2-sdk (`dist/cjs|esm|types/src`) plus Node dual-package
 * `type` markers under `dist/cjs` / `dist/esm` (root package.json is `"type": "module"`).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(webRoot, '../..')
/** Align with package.json `exports.require` / official npm layout */
const laotlCjs = path.join(repoRoot, 'packages', 'permit2-sdk', 'dist', 'cjs', 'src', 'index.js')
const laotlTypes = path.join(repoRoot, 'packages', 'permit2-sdk', 'dist', 'types', 'src', 'index.d.ts')
const laotlCjsType = path.join(repoRoot, 'packages', 'permit2-sdk', 'dist', 'cjs', 'package.json')
const laotlEsmType = path.join(repoRoot, 'packages', 'permit2-sdk', 'dist', 'esm', 'package.json')

function hasValidDistModuleTypes() {
  try {
    return (
      JSON.parse(fs.readFileSync(laotlCjsType, 'utf8')).type === 'commonjs' &&
      JSON.parse(fs.readFileSync(laotlEsmType, 'utf8')).type === 'module'
    )
  } catch {
    return false
  }
}

if (fs.existsSync(laotlCjs) && fs.existsSync(laotlTypes) && hasValidDistModuleTypes()) {
  process.exit(0)
}

console.warn(
  '[ensure-permit2-sdk-dist] packages/permit2-sdk official dist missing; running @laotl5342/permit2-sdk build…',
)

const result = spawnSync('yarn', ['workspace', '@laotl5342/permit2-sdk', 'build'], {
  cwd: repoRoot,
  stdio: 'inherit',
  shell: true,
})

process.exit(result.status ?? 1)
