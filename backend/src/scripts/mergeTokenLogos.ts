/**
 * 将 backend/web/token-logos 中的图片合并到 backend/src/web/token-logos
 *
 * 统一 token-logos 目录：所有下载的图片（chainId_address.*）与旧版 backend/src/web/token-logos
 * 中的 symbol 命名文件（btcb.png, eth.png 等）合并到同一目录，供 localDataService、imageProxy 使用。
 *
 * 运行: yarn merge:token-logos
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const SRC_DIR = path.resolve(__dirname, '../../web/token-logos')
const DST_DIR = path.resolve(__dirname, '../web/token-logos')

function mergeTokenLogos(): void {
  if (!fs.existsSync(SRC_DIR)) {
    console.log(`[merge-token-logos] 源目录不存在: ${SRC_DIR}`)
    console.log('  请确保 backend/web/token-logos 存在。若已迁移完成，可忽略。')
    return
  }

  if (!fs.existsSync(DST_DIR)) {
    fs.mkdirSync(DST_DIR, { recursive: true })
    console.log(`[merge-token-logos] 已创建目标目录: ${DST_DIR}`)
  }

  const files = fs.readdirSync(SRC_DIR, { withFileTypes: true })
  let copied = 0
  let skipped = 0

  for (const ent of files) {
    if (!ent.isFile()) continue
    const srcPath = path.join(SRC_DIR, ent.name)
    const dstPath = path.join(DST_DIR, ent.name)

    if (fs.existsSync(dstPath)) {
      const srcStat = fs.statSync(srcPath)
      const dstStat = fs.statSync(dstPath)
      if (srcStat.mtimeMs <= dstStat.mtimeMs && srcStat.size === dstStat.size) {
        skipped++
        continue
      }
    }

    fs.copyFileSync(srcPath, dstPath)
    copied++
  }

  console.log(`[merge-token-logos] 合并完成: 复制 ${copied} 个文件，跳过 ${skipped} 个已存在`)
  console.log(`  源: ${SRC_DIR}`)
  console.log(`  目标: ${DST_DIR}`)
}

mergeTokenLogos()
