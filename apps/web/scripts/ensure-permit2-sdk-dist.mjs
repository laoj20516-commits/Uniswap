/**
 * Jest / Webpack：`@uniswap/permit2-sdk` 在根 package.json 中解析为
 * `npm:@laotl5342/permit2-sdk@workspace:*` → **物理路径为 `packages/permit2-sdk`**。
 * 旧逻辑只检查 `packages/uniswap-permit2-sdk`（re-export 包）的 dist，若该 shim 已构建而
 * `packages/permit2-sdk/dist` 缺失，会错误跳过构建，导致 ENOENT `.../permit2-sdk/dist/index.cjs`。
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(webRoot, '../..')
/** 与 package `exports.require` 一致；uniswapx-sdk 等 CJS require 依赖此文件 */
const laotlCjs = path.join(repoRoot, 'packages', 'permit2-sdk', 'dist', 'index.cjs')

if (fs.existsSync(laotlCjs)) {
  process.exit(0)
}

console.warn(
  '[ensure-permit2-sdk-dist] packages/permit2-sdk/dist/index.cjs missing; running @laotl5342/permit2-sdk build…',
)

const result = spawnSync('yarn', ['workspace', '@laotl5342/permit2-sdk', 'build'], {
  cwd: repoRoot,
  stdio: 'inherit',
  shell: true,
})

process.exit(result.status ?? 1)
