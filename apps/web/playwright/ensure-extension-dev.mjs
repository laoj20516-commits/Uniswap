#!/usr/bin/env node
/**
 * Ensures `apps/extension/dev/manifest.json` exists for Playwright `--load-extension`.
 * One-shot webpack (NODE_ENV=development → output dir `dev`), not `webpack serve`.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(webAppRoot, '../..')
const extensionRoot = path.join(repoRoot, 'apps/extension')
const manifestPath = path.join(extensionRoot, 'dev/manifest.json')

if (fs.existsSync(manifestPath)) {
  console.log(`[extension:ensure-dev] OK ${manifestPath}`)
  process.exit(0)
}

console.log(`[extension:ensure-dev] Missing ${manifestPath}; building (NODE_ENV=development webpack)…`)

const permit2 = spawnSync(process.execPath, [path.join(webAppRoot, 'scripts/ensure-permit2-sdk-dist.mjs')], {
  cwd: webAppRoot,
  env: { ...process.env, NODE_ENV: 'development' },
  stdio: 'inherit',
  windowsHide: true,
})
if (permit2.status !== 0) {
  process.exit(permit2.status ?? 1)
}

const build = spawnSync(
  process.platform === 'win32' ? 'yarn.cmd' : 'yarn',
  ['webpack', '--config', 'webpack.config.js'],
  {
    cwd: extensionRoot,
    env: { ...process.env, NODE_ENV: 'development' },
    stdio: 'inherit',
    windowsHide: true,
    shell: true,
  },
)

if (build.status !== 0) {
  process.exit(build.status ?? 1)
}

if (!fs.existsSync(manifestPath)) {
  console.error(`[extension:ensure-dev] Build finished but ${manifestPath} still missing`)
  process.exit(1)
}

console.log(`[extension:ensure-dev] Built ${manifestPath}`)
