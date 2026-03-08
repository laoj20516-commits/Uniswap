/**
 * 按 /web/raw.githubusercontent.com/... 结构下载 Uniswap GitHub Assets 资源
 *
 * 与 getProxiedImageUrl 的 toLocalWebPath 完全一致：
 * URL: https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/{network}/assets/{address}/logo.png
 * 输出: backend/src/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/{network}/assets/{address}/logo.png
 *
 * 运行 copy-token-logos 后，apps/web/public/web/ 下会有相同结构，前端可直接通过 /web/... 加载。
 *
 * Usage:
 *   yarn download:github-assets-logos
 *   yarn download:github-assets-logos --force   # 强制重新下载
 *
 * 若网络受限可设置代理：
 *   HTTPS_PROXY=http://127.0.0.1:1080 yarn download:github-assets-logos
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { urlToLocalPath } from '../utils/urlPathUtils.js'
import { downloadTokenLogosMain } from './downloadTokenLogos.js'
import { APPROVED_ERC20_LOGO_URLS } from './approvedTokensLogoUrls.js'
import logger from '../utils/logger.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const WEB_DATA_DIR = path.resolve(__dirname, '../web')

/** chainId -> Uniswap assets repo 的 blockchains 目录名（与 chainInfo.assetRepoNetworkName 对应） */
const CHAIN_TO_NETWORK: Record<number, string> = {
  1: 'ethereum',
  10: 'optimism',
  137: 'polygon',
  42161: 'arbitrum',
  8453: 'base',
  56: 'smartchain',
  43114: 'avalanchec',
  42220: 'celo',
  81457: 'blast',
  324: 'zksync',
  7777777: 'zora',
  1868: 'soneium',
  480: 'unichain',
  1301: 'worldcoin',
  501: 'solana',
  11155111: 'sepolia',
}

/** COMMON_BASES 中所有代币（chainId, address）追加列表，补充 APPROVED_ERC20_LOGO_URLS 未覆盖的 */
const COMMON_BASES_EXTRA: Array<{ chainId: number; address: string }> = [
  // Base
  { chainId: 8453, address: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' }, // USDC_BASE
  { chainId: 8453, address: '0x4200000000000000000000000000000000000006' }, // WETH Base
  // Arbitrum
  { chainId: 42161, address: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1' }, // WETH
  { chainId: 42161, address: '0x912ce59144191c1204e64559fe8253a0e49e6548' }, // ARB
  { chainId: 42161, address: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1' }, // DAI
  { chainId: 42161, address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831' }, // USDC
  { chainId: 42161, address: '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9' }, // USDT
  { chainId: 42161, address: '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f' }, // WBTC
  // Optimism
  { chainId: 10, address: '0x4200000000000000000000000000000000000006' }, // WETH
  { chainId: 10, address: '0x0b2c639c533813f4aa9d7837caf62653d097ff85' }, // USDC
  { chainId: 10, address: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1' }, // DAI
  { chainId: 10, address: '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58' }, // USDT
  { chainId: 10, address: '0x68f180fccE6836688e9084f035309E29Bf0A2095' }, // WBTC
  // Polygon
  { chainId: 137, address: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270' }, // WMATIC
  { chainId: 137, address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359' }, // USDC
  { chainId: 137, address: '0x8f3cf7ad23cd3cadbd9735aff958023239c6a063' }, // DAI
  { chainId: 137, address: '0xc2132d05d31c914a87c6611c10748aeb04b58e8f' }, // USDT
  { chainId: 137, address: '0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6' }, // WBTC
  // Avalanche
  { chainId: 43114, address: '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7' }, // WAVAX
  { chainId: 43114, address: '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e' }, // USDC
  { chainId: 43114, address: '0xd586e7f844cea2f87f50152665bcbc2c279d8d70' }, // DAI
  { chainId: 43114, address: '0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c6' }, // USDT
  { chainId: 43114, address: '0x49d5c2bdffac6ce2bfdb6640f4f80f226bc10bab' }, // WETH.e
  // BNB
  { chainId: 56, address: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c' }, // WBNB
  { chainId: 56, address: '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c' }, // BTCB
  { chainId: 56, address: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d' }, // USDC
  { chainId: 56, address: '0x55d398326f99059ff775485246999027b3197955' }, // USDT
  { chainId: 56, address: '0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3' }, // DAI
  { chainId: 56, address: '0x2170ed0880ac9a755fd29b2688956bd959f933f8' }, // ETH
  { chainId: 56, address: '0xe9e7cea3dedca5984780bafc599bd69add087d56' }, // BUSD
  // Celo
  { chainId: 42220, address: '0x765de816845861e75a25fca122bb6898b8b1282a' }, // cUSD
  { chainId: 42220, address: '0xef4229c8c3250c675f21bcefa42f58efbff6002a' }, // USDC
  // Blast
  { chainId: 81457, address: '0x4300000000000000000000000000000000000004' }, // WETH
  // zkSync
  { chainId: 324, address: '0x5aea5775959fbc2557cc8789bc1bf90a239d9a91' }, // WETH
  { chainId: 324, address: '0x3355df6d4c9c3035724fd0e3914de96a5a83aaf4' }, // USDC
  // Zora
  { chainId: 7777777, address: '0x4200000000000000000000000000000000000006' }, // WETH
  // Sepolia
  { chainId: 11155111, address: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238' }, // USDC
  { chainId: 11155111, address: '0x7b79995e5f793a07bc00c21412e50ecae098e7f9' }, // WETH
  { chainId: 11155111, address: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984' }, // UNI (same as mainnet)
]

function parseUrl(url: string): { chainId: number; address: string } | null {
  const m = url.match(/blockchains\/([^/]+)\/assets\/(0x[a-fA-F0-9]+)/i)
  if (!m) return null
  const network = m[1].toLowerCase()
  const chainEntry = Object.entries(CHAIN_TO_NETWORK).find(([, n]) => n === network)
  if (!chainEntry) return null
  return { chainId: parseInt(chainEntry[0], 10), address: m[2].toLowerCase() }
}

function buildGitHubUrl(network: string, address: string): string {
  return `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${network}/assets/${address}/logo.png`
}

async function main() {
  const force = process.argv.includes('--force')

  if (!fs.existsSync(WEB_DATA_DIR)) {
    fs.mkdirSync(WEB_DATA_DIR, { recursive: true })
  }

  const urls = new Set<string>(APPROVED_ERC20_LOGO_URLS)

  for (const { chainId, address } of COMMON_BASES_EXTRA) {
    const network = CHAIN_TO_NETWORK[chainId]
    if (network) {
      urls.add(buildGitHubUrl(network, address))
    }
  }

  const urlList = Array.from(urls)
  logger.info('downloadGitHubAssetsLogos: Starting', {
    total: urlList.length,
    force,
    outputBase: path.join(WEB_DATA_DIR, 'raw.githubusercontent.com'),
  })

  let success = 0
  let skipped = 0
  let failed = 0

  const CONCURRENCY = 3
  for (let i = 0; i < urlList.length; i += CONCURRENCY) {
    const batch = urlList.slice(i, i + CONCURRENCY)
    await Promise.all(
      batch.map(async (logoUrl) => {
        const info = parseUrl(logoUrl)
        const chainId = info?.chainId ?? 1
        const address = info?.address ?? logoUrl.split('/assets/')[1]?.split('/')[0] ?? ''
        if (!address) {
          logger.warn('downloadGitHubAssetsLogos: Could not parse address', { logoUrl })
          failed++
          return
        }

        const savePath = urlToLocalPath(logoUrl, WEB_DATA_DIR)
        if (!savePath) {
          failed++
          return
        }

        if (force && fs.existsSync(savePath)) {
          try {
            fs.unlinkSync(savePath)
          } catch {
            /* ignore */
          }
        }

        const result = await downloadTokenLogosMain(chainId, address, logoUrl, savePath)

        if (result.success) {
          if (result.skipped) skipped++
          else success++
        } else {
          failed++
          logger.warn('downloadGitHubAssetsLogos: Failed', { url: logoUrl, error: result.error })
        }
      }),
    )

    if ((i + CONCURRENCY) % 15 === 0 || i + CONCURRENCY >= urlList.length) {
      logger.info(`downloadGitHubAssetsLogos: Progress ${Math.min(i + CONCURRENCY, urlList.length)}/${urlList.length}`)
    }
    if (i + CONCURRENCY < urlList.length) {
      await new Promise((r) => setTimeout(r, 200))
    }
  }

  logger.info('downloadGitHubAssetsLogos: Done', {
    total: urlList.length,
    success,
    skipped,
    failed,
    outputDir: path.join(WEB_DATA_DIR, 'raw.githubusercontent.com'),
    nextStep: 'Run yarn copy-token-logos (or prestart) to sync to apps/web/public/web',
  })
}

main().catch((e) => {
  logger.error('downloadGitHubAssetsLogos: Fatal', { error: String(e) })
  process.exit(1)
})
