/**
 * Download Landing page NFT images to local, using urlToLocalPath structure
 *
 * 与 raw.githubusercontent.com 一致：按 URL 结构保存到 backend/src/web/ 下对应路径。
 * 例如 https://i.seadn.io/gae/xxx → backend/src/web/i.seadn.io/gae/xxx.webp
 *     https://assets.coingecko.com/nft_contracts/.../xxx.png → backend/src/web/assets.coingecko.com/.../xxx.png
 *
 * 前端 apps/web/src/pages/Landing/assets/approvedTokens.ts 中 approvedERC721 的 logoUrl 与路径一一对应。
 *
 * Usage:
 *   yarn run download:landing-seadn
 *
 * 若本机无法解析 i.seadn.io，可设置代理：
 *   HTTPS_PROXY=http://127.0.0.1:1080  yarn run download:landing-seadn
 */

import fs from 'fs'
import path from 'path'
import axios from 'axios'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { HttpsProxyAgent } from 'https-proxy-agent'
import logger from '../utils/logger.js'
import { urlToLocalPath } from '../utils/urlPathUtils.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const WEB_DIR = path.resolve(__dirname, '../web')

/** 与 approvedTokens.ts approvedERC721 的 logoUrl 完全一致（11 条 seadn + 1 条 coingecko） */
const LANDING_NFT_URLS = [
  'https://i.seadn.io/gae/70fhKktz1h38x5pHR-DGxL4zP820_kSe5iVR_dDFXEo-etqbU5H_S-qfnvot7bd2AO7VzsRlgiU1AHYVtLfKaJZx?auto=format&dpr=1&w=384',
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
  'https://assets.coingecko.com/nft_contracts/images/1290/large/8b3c65ff29a58dd59ae26503ad40ab72.png?1659692625',
]

const IMAGE_EXTS = ['png', 'svg', 'webp', 'jpg', 'jpeg']

/** 根据 pathname 和 contentType 决定保存路径；placeholder 时非 i.seadn.io 强制 .webp */
/** i.seadn.io 的 pathname 无扩展名时，不添加扩展名，与前端 getProxiedImageUrl 路径一致 */
function getSavePath(url: string, contentType: string, forPlaceholder = false): string {
  const basePath = urlToLocalPath(url, WEB_DIR)
  if (!basePath) return ''
  const baseWithoutExt = basePath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, '')
  if (forPlaceholder) {
    if (url.includes('i.seadn.io')) return basePath
    return `${baseWithoutExt}.webp`
  }
  const hasImageExt = IMAGE_EXTS.some((ext) => basePath.toLowerCase().endsWith(`.${ext}`))
  if (hasImageExt) return basePath
  if (url.includes('i.seadn.io')) {
    return basePath
  }
  let ext = 'webp'
  if (contentType.includes('webp')) ext = 'webp'
  else if (contentType.includes('png')) ext = 'png'
  else if (contentType.includes('jpeg') || contentType.includes('jpg')) ext = 'jpg'
  else if (contentType.includes('gif')) ext = 'gif'
  return `${basePath}.${ext}`
}

async function main() {
  const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy
  const httpsAgent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined
  if (proxyUrl) {
    logger.info('downloadLandingSeadn: Using proxy', { proxy: proxyUrl.replace(/:[^:@]+@/, ':****@') })
  }

  let ok = 0
  let fail = 0

  for (let i = 0; i < LANDING_NFT_URLS.length; i++) {
    const url = LANDING_NFT_URLS[i]
    const basePath = urlToLocalPath(url, WEB_DIR)
    if (!basePath) {
      logger.warn('downloadLandingSeadn: Invalid URL', { index: i, url })
      fail++
      continue
    }

    try {
      const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 20000,
        ...(httpsAgent && { httpsAgent, proxy: false }),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'image/webp,image/apng,image/*,*/*;q=0.8',
        },
        validateStatus: (s) => s >= 200 && s < 300,
      })

      if (!res.data || (res.data as ArrayBuffer).byteLength === 0) {
        logger.warn('downloadLandingSeadn: Empty response', { index: i, url: basePath })
        fail++
        throw new Error('Empty response')
      }

      const contentType = (res.headers['content-type'] as string) || ''
      const savePath = getSavePath(url, contentType)
      if (!savePath) {
        fail++
        continue
      }
      const dir = path.dirname(savePath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      fs.writeFileSync(savePath, Buffer.from(res.data as ArrayBuffer))
      ok++
      logger.info('downloadLandingSeadn: Downloaded', { index: i, path: savePath })
    } catch (e) {
      fail++
      const errMsg = e instanceof Error ? e.message : String(e)
      logger.warn(`downloadLandingSeadn: Failed index=${i} url=${basePath} error=${errMsg}`)
      const savePath = getSavePath(url, 'image/webp', true)
      if (savePath) {
        const existingPath = url.includes('i.seadn.io')
          ? basePath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, '') + '.webp'
          : null
        const hasGoodFile =
          (fs.existsSync(savePath) && fs.statSync(savePath).size > 100) ||
          (existingPath && fs.existsSync(existingPath) && fs.statSync(existingPath).size > 100)
        if (hasGoodFile) {
          if (url.includes('i.seadn.io') && existingPath && !fs.existsSync(savePath)) {
            try {
              const dir = path.dirname(savePath)
              if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
              fs.renameSync(existingPath, savePath)
              ok++
              logger.info('downloadLandingSeadn: Renamed .webp to no-ext (preserved)', { index: i, path: savePath })
            } catch (renameErr) {
              logger.warn('downloadLandingSeadn: Failed to rename', { index: i, error: String(renameErr) })
            }
          }
        } else {
          // 下载失败且无已有文件：不写入占位图，避免向实际路径添加扩展名
          logger.info('downloadLandingSeadn: Skipped placeholder (use {} when no local file)', { index: i })
        }
      }
    }
  }

  logger.info('downloadLandingSeadn: Done', { ok, fail, total: LANDING_NFT_URLS.length })
  if (proxyUrl && fail === LANDING_NFT_URLS.length && ok === 0) {
    logger.warn(
      'downloadLandingSeadn: 全部请求失败。可在可访问 i.seadn.io 的机器上执行，再把 server/src/web/ 下对应目录拷回。'
    )
  }
}

main().catch((e) => {
  logger.error('downloadLandingSeadn: Fatal', { error: e instanceof Error ? e.message : String(e) })
  process.exit(1)
})
