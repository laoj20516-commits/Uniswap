/**
 * Generate Landing page placeholder images locally (no network).
 *
 * 当无法访问 i.seadn.io 时，用本脚本在 backend/src/web/landing-assets/ 生成 11 张占位图
 * 和 url-to-file.json，image-proxy 会直接使用，无需下载或代理。
 *
 * Usage:
 *   npm run generate:landing-placeholders
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import logger from '../utils/logger.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const WEB_DIR = path.resolve(__dirname, '../web')
const LANDING_ASSETS_DIR = path.join(WEB_DIR, 'landing-assets')
const URL_TO_FILE_JSON = path.join(LANDING_ASSETS_DIR, 'url-to-file.json')

/** 与 approvedTokens.ts 中 approvedERC721 的 i.seadn.io logoUrl 顺序一致（共 11 条） */
const SEADN_URLS = [
  'https://i.seadn.io/gae/70fhKktz1h38x5pHR-DGxL4zP820_kSe5iVR_dDFXEo-etqbU5H_S-qfnvot7bd2AO7VzsRlgiU1AHYtLfKaJZx?auto=format&dpr=1&w=384',
  'https://i.seadn.io/gae/YPrTXYJJn4SiRupatfXX2dzDVbOsSh2yoRVXuFOCpRA70aOkvGlg2rzGRl_U5reKUIykOxJzbCNXlQnwg3MW5Agk5OnAzUFJVZ0J?auto=format&dpr=1&w=384',
  'https://i.seadn.io/gae/J2iIgy5_gmA8IS6sXGKGZeFVZwhldQylk7w7fLepTE9S7ICPCn_dlo8kypX8Ju0N6wvLVOKsbP_7bNGd8cpKmWhFQmqMXOC8q2sOdqw?auto=format&dpr=1&w=512',
  'https://i.seadn.io/gae/TyPJi06xkDXOWeK4wYBCIskRcSJpmtVfVcJbuxNXDVsC39IC_Ls5taMlxpZPYMoUtlPH7YkQ4my1nwUGDIB5C01r97TPlYhkolk-TA?auto=format&dpr=1&w=256',
  'https://i.seadn.io/gae/aVGIsSXcxaV-hsaez_Xud5yhUy-057ix-3wI1iT6xodntJnewyDQPerb_3Tz3pJea4S8MrbAcc6SixjTu_hOUKG2HnLkXD_eSzvb?auto=format&dpr=1&w=48',
  'https://i.seadn.io/gae/vfYB4RarIqixy2-wyfP4lIdK6fsOT8uNrmKxvYCJdjdRwAMj2ZjC2zTSxL-YKky0s-4Pb6eML7ze3Ouj54HrpUlfSWx52xF_ZK2TYw?auto=format&dpr=1&w=750',
  'https://i.seadn.io/gae/Nhn_GZkns5Mo8Ks33Q9u_ER3wbiVZcBWHWDWc84JWXCceqhZNenqbl3RT_61AmHxzx9yc57Ke4eRs_VJl-1LY4LU075HDQp8cB2IPw?auto=format&dpr=1&w=750',
  'https://i.seadn.io/gae/3vScLGUcTB7yhItRYXuAFcPGFNJ3kgO0mXeUSUfEMBjGkGPKz__smtXyUlRxzZjr1Y5x8hz1QXoBQSEb8wm4oBByeQC_8WOCaDON4Go?auto=format&dpr=1&w=750',
  'https://i.seadn.io/gae/s8XNoLgpMIdjmOuOYy4qNjLrg59WPd9HRUp31uG3FLlSDzE68_HQfFYeAotCHBLYwB8ugByqi8hTEiH-gRWhu2DcvkD6bVDGSY1RhQ?auto=format&dpr=1&w=48',
  'https://i.seadn.io/gae/0tU9duZZsSeVxpcCJTGiPzqGF47ghOf0_b2rVcURBX-EjnQNY2xlBB3d1AX_XvtQC6MOMihEY8miYv-bH-i49F4IY_pks5KPeB19bw?auto=format&dpr=1&w=64',
  'https://i.seadn.io/gcs/files/fedec03593a44488bc31f6365781069a.png?auto=format&dpr=1&w=512',
]

function urlToMapKey(url: string): string {
  try {
    const u = new URL(url)
    return u.origin + u.pathname
  } catch {
    return url
  }
}

/** 1x1 透明 PNG，与 image-proxy 期望的 Content-Type 一致 */
const MINIMAL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

function main() {
  if (!fs.existsSync(LANDING_ASSETS_DIR)) {
    fs.mkdirSync(LANDING_ASSETS_DIR, { recursive: true })
    logger.info('generateLandingPlaceholders: Created directory', { dir: LANDING_ASSETS_DIR })
  }

  const urlToFile: Record<string, string> = {}
  for (let i = 0; i < SEADN_URLS.length; i++) {
    const url = SEADN_URLS[i]
    const key = urlToMapKey(url)
    const filename = `nft-${i}.png`
    const filepath = path.join(LANDING_ASSETS_DIR, filename)
    fs.writeFileSync(filepath, MINIMAL_PNG)
    urlToFile[key] = filename
  }

  fs.writeFileSync(URL_TO_FILE_JSON, JSON.stringify(urlToFile, null, 2), 'utf-8')
  logger.info('generateLandingPlaceholders: Done', {
    count: SEADN_URLS.length,
    dir: LANDING_ASSETS_DIR,
    urlToFileJson: URL_TO_FILE_JSON,
  })
}

main()
