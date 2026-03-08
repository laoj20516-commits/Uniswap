/**
 * 解析静态资源路径，与 apps/web/public 一致
 * 支持开发（apps/web/public）与构建后（server/public/web）两种布局
 */
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const WATERMARK_FILENAME = '324x74_App_Watermark.png'

/** 水印图片路径（与 apps/web/public/images 一致） */
export function getWatermarkPath(): string {
  const candidates = [
    path.join(__dirname, '..', '..', 'public', 'web', 'images', WATERMARK_FILENAME),
    path.join(__dirname, '..', '..', '..', 'apps', 'web', 'public', 'images', WATERMARK_FILENAME),
    path.join(process.cwd(), 'public', 'web', 'images', WATERMARK_FILENAME),
    path.join(process.cwd(), '..', 'apps', 'web', 'public', 'images', WATERMARK_FILENAME),
  ]
  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  return candidates[0]
}
