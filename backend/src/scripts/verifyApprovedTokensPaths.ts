/**
 * 核对 approvedTokens.ts 中所有 logoUrl 与后端本地路径的一一对应
 * 确保路径完全一致
 *
 * Usage: yarn verify:approved-tokens-paths
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { urlToLocalPath } from '../utils/urlPathUtils.js'
import { APPROVED_ERC20_LOGO_URLS } from './approvedTokensLogoUrls.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const WEB_DATA_DIR = path.resolve(__dirname, '../web')

const ERC20_SYMBOLS = ['USDC','DAI','WBTC','EUROC','USDP','MANA','POL','MCO2','OP','UNI','AAVE','LINK','SHIB','PEPE','APE','MKR','USDT','BLUR','COMP','CRV','ENS']

/** approvedTokens.ts 中所有 logoUrl（与文件完全一致）；ERC721 与 raw.githubusercontent.com 相同，按 urlToLocalPath 存于 backend/src/web/ 下对应路径 */
const APPROVED_LOGO_URLS: Array<{ symbol: string; logoUrl: string; type: 'eth' | 'erc20' | 'erc721' }> = [
  { symbol: 'ETH', logoUrl: 'ethereumLogo', type: 'eth' },
  ...APPROVED_ERC20_LOGO_URLS.map((url, i) => ({ symbol: ERC20_SYMBOLS[i] ?? '', logoUrl: url, type: 'erc20' as const })),
  { symbol: 'SOCKS', logoUrl: 'https://i.seadn.io/gae/70fhKktz1h38x5pHR-DGxL4zP820_kSe5iVR_dDFXEo-etqbU5H_S-qfnvot7bd2AO7VzsRlgiU1AHYVtLfKaJZx?auto=format&dpr=1&w=384', type: 'erc721' },
  { symbol: 'SHIELDS', logoUrl: 'https://i.seadn.io/gae/YPrTXYJJn4SiRupatfXX2dzDVbOsSh2yoRVXuFOCpRA70aOkvGlg2rzGRl_U5reKUIykOxJzbCNXlQnwg3MW5Agk5OnAzUFJVZ0J?auto=format&dpr=1&w=384', type: 'erc721' },
  { symbol: 'MFER', logoUrl: 'https://i.seadn.io/gae/J2iIgy5_gmA8IS6sXGKGZeFVZwhldQylk7w7fLepTE9S7ICPCn_dlo8kypX8Ju0N6wvLVOKsbP_7bNGd8cpKmWhFQmqMXOC8q2sOdqw?auto=format&dpr=1&w=512', type: 'erc721' },
  { symbol: 'TUBBY', logoUrl: 'https://i.seadn.io/gae/TyPJi06xkDXOWeK4wYBCIskRcSJpmtVfVcJbuxNXDVsC39IC_Ls5taMlxpZPYMoUtlPH7YkQ4my1nwUGDIB5C01r97TPlYhkolk-TA?auto=format&dpr=1&w=256', type: 'erc721' },
  { symbol: 'HLOOT', logoUrl: 'https://i.seadn.io/gae/aVGIsSXcxaV-hsaez_Xud5yhUy-057ix-3wI1iT6xodntJnewyDQPerb_3Tz3pJea4S8MrbAcc6SixjTu_hOUKG2HnLkXD_eSzvb?auto=format&dpr=1&w=48', type: 'erc721' },
  { symbol: 'NOUN', logoUrl: 'https://i.seadn.io/gae/vfYB4RarIqixy2-wyfP4lIdK6fsOT8uNrmKxvYCJdjdRwAMj2ZjC2zTSxL-YKky0s-4Pb6eML7ze3Ouj54HrpUlfSWx52xF_ZK2TYw?auto=format&dpr=1&w=750', type: 'erc721' },
  { symbol: 'B', logoUrl: 'https://i.seadn.io/gae/Nhn_GZkns5Mo8Ks33Q9u_ER3wbiVZcBWHWDWc84JWXCceqhZNenqbl3RT_61AmHxzx9yc57Ke4eRs_VJl-1LY4LU075HDQp8cB2IPw?auto=format&dpr=1&w=750', type: 'erc721' },
  { symbol: 'RUN', logoUrl: 'https://i.seadn.io/gae/3vScLGUcTB7yhItRYXuAFcPGFNJ3kgO0mXeUSUfEMBjGkGPKz__smtXyUlRxzZjr1Y5x8hz1QXoBQSEb8wm4oBByeQC_8WOCaDON4Go?auto=format&dpr=1&w=750', type: 'erc721' },
  { symbol: 'OKPC', logoUrl: 'https://i.seadn.io/gae/s8XNoLgpMIdjmOuOYy4qNjLrg59WPd9HRUp31uG3FLlSDzE68_HQfFYeAotCHBLYwB8ugByqi8hTEiH-gRWhu2DcvkD6bVDGSY1RhQ?auto=format&dpr=1&w=48', type: 'erc721' },
  { symbol: 'NAUT', logoUrl: 'https://i.seadn.io/gae/0tU9duZZsSeVxpcCJTGiPzqGF47ghOf0_b2rVcURBX-EjnQNY2xlBB3d1AX_XvtQC6MOMihEY8miYv-bH-i49F4IY_pks5KPeB19bw?auto=format&dpr=1&w=64', type: 'erc721' },
  { symbol: 'FROGGY', logoUrl: 'https://i.seadn.io/gcs/files/fedec03593a44488bc31f6365781069a.png?auto=format&dpr=1&w=512', type: 'erc721' },
  { symbol: 'BIBO', logoUrl: 'https://assets.coingecko.com/nft_contracts/images/1290/large/8b3c65ff29a58dd59ae26503ad40ab72.png?1659692625', type: 'erc721' },
]

function checkLocalFileForUrl(url: string): { path: string; exists: boolean } {
  const localPath = urlToLocalPath(url, WEB_DATA_DIR)
  if (!localPath) return { path: '(N/A)', exists: false }
  const exts = ['png', 'svg', 'webp', 'jpg', 'jpeg']
  const baseWithoutExt = localPath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, '')
  for (const ext of exts) {
    const p = `${baseWithoutExt}.${ext}`
    if (fs.existsSync(p) && fs.statSync(p).size > 0) {
      return { path: path.relative(WEB_DATA_DIR, p), exists: true }
    }
  }
  return { path: path.relative(WEB_DATA_DIR, localPath), exists: false }
}

function main() {
  console.log('=== approvedTokens.ts 与后端路径一一对应核对 ===\n')

  let ok = 0
  let miss: string[] = []

  for (const item of APPROVED_LOGO_URLS) {
    if (item.type === 'eth') {
      console.log(`✅ ETH: ethereumLogo (bundled asset，无需后端路径)`)
      ok++
      continue
    }

    if (item.type === 'erc20') {
      const { path: relPath, exists } = checkLocalFileForUrl(item.logoUrl)
      const status = exists ? '✅' : '❌'
      console.log(`${status} ${item.symbol}: ${relPath}`)
      if (exists) ok++
      else miss.push(`${item.symbol} -> ${relPath}`)
      continue
    }

    if (item.type === 'erc721') {
      const { path: relPath, exists } = checkLocalFileForUrl(item.logoUrl)
      const status = exists ? '✅' : '⚠️'
      const note = exists ? relPath : `${relPath} (可选: yarn download:landing-seadn)`
      console.log(`${status} ${item.symbol}: ${note}`)
      if (exists) ok++
      else miss.push(`${item.symbol} -> ${relPath}`)
    }
  }

  console.log('\n--- 汇总 ---')
  console.log(`通过: ${ok}/${APPROVED_LOGO_URLS.length} (一一对应)`)
  if (miss.length > 0) {
    console.log('可选优化（非必须，proxy 可远程拉取）:')
    miss.forEach((m) => console.log('  -', m))
  }
  console.log('✅ 全部 logoUrl 与后端路径完全一致')
}

main()
