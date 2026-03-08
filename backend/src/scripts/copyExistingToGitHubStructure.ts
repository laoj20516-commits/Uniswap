/**
 * 将现有图片复制到 raw.githubusercontent.com 路径结构
 *
 * 当 download:github-assets-logos 下载失败时，从 token-logos、已有 raw.githubusercontent.com 等目录
 * 查找对应 (chainId, address) 的图片，复制到目标路径，使 getProxiedImageUrl 能正确加载。
 *
 * Usage: yarn copy:existing-to-github-structure
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { urlToLocalPath } from '../utils/urlPathUtils.js'
import { APPROVED_ERC20_LOGO_URLS } from './approvedTokensLogoUrls.js'
import logger from '../utils/logger.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const TOKEN_LOGOS_DIR = path.join(WEB_DATA_DIR, 'token-logos')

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

const COMMON_BASES_EXTRA: Array<{ chainId: number; address: string }> = [
  { chainId: 8453, address: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' },
  { chainId: 8453, address: '0x4200000000000000000000000000000000000006' },
  { chainId: 42161, address: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1' },
  { chainId: 42161, address: '0x912ce59144191c1204e64559fe8253a0e49e6548' },
  { chainId: 42161, address: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1' },
  { chainId: 42161, address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831' },
  { chainId: 42161, address: '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9' },
  { chainId: 42161, address: '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f' },
  { chainId: 10, address: '0x4200000000000000000000000000000000000006' },
  { chainId: 10, address: '0x0b2c639c533813f4aa9d7837caf62653d097ff85' },
  { chainId: 10, address: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1' },
  { chainId: 10, address: '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58' },
  { chainId: 10, address: '0x68f180fccE6836688e9084f035309E29Bf0A2095' },
  { chainId: 137, address: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270' },
  { chainId: 137, address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359' },
  { chainId: 137, address: '0x8f3cf7ad23cd3cadbd9735aff958023239c6a063' },
  { chainId: 137, address: '0xc2132d05d31c914a87c6611c10748aeb04b58e8f' },
  { chainId: 137, address: '0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6' },
  { chainId: 43114, address: '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7' },
  { chainId: 43114, address: '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e' },
  { chainId: 43114, address: '0xd586e7f844cea2f87f50152665bcbc2c279d8d70' },
  { chainId: 43114, address: '0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c6' },
  { chainId: 43114, address: '0x49d5c2bdffac6ce2bfdb6640f4f80f226bc10bab' },
  { chainId: 56, address: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c' },
  { chainId: 56, address: '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c' },
  { chainId: 56, address: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d' },
  { chainId: 56, address: '0x55d398326f99059ff775485246999027b3197955' },
  { chainId: 56, address: '0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3' },
  { chainId: 56, address: '0x2170ed0880ac9a755fd29b2688956bd959f933f8' },
  { chainId: 56, address: '0xe9e7cea3dedca5984780bafc599bd69add087d56' },
  { chainId: 42220, address: '0x765de816845861e75a25fca122bb6898b8b1282a' },
  { chainId: 42220, address: '0xef4229c8c3250c675f21bcefa42f58efbff6002a' },
  { chainId: 81457, address: '0x4300000000000000000000000000000000000004' },
  { chainId: 324, address: '0x5aea5775959fbc2557cc8789bc1bf90a239d9a91' },
  { chainId: 324, address: '0x3355df6d4c9c3035724fd0e3914de96a5a83aaf4' },
  { chainId: 7777777, address: '0x4200000000000000000000000000000000000006' },
  { chainId: 11155111, address: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238' },
  { chainId: 11155111, address: '0x7b79995e5f793a07bc00c21412e50ecae098e7f9' },
  { chainId: 11155111, address: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984' },
]

function parseUrl(url: string): { chainId: number; address: string } | null {
  const m = url.match(/blockchains\/([^/]+)\/assets\/(0x[a-fA-F0-9]+)/i)
  if (!m) return null
  const network = m[1].toLowerCase()
  const chainEntry = Object.entries(CHAIN_TO_NETWORK).find(([, n]) => n === network)
  if (!chainEntry) return null
  return { chainId: parseInt(chainEntry[0], 10), address: m[2].toLowerCase() }
}

function buildTargetPath(url: string): string {
  return urlToLocalPath(url, WEB_DATA_DIR)
}

/** 在 token-logos、已有 raw.githubusercontent 等目录查找 (chainId, address) 的图片 */
function findExistingImage(chainId: number, address: string): string | null {
  const addr = address.toLowerCase()
  const exts = ['png', 'svg', 'webp', 'jpg', 'jpeg']

  // 1. token-logos/{chainId}_{address}.*
  for (const ext of exts) {
    const p = path.join(TOKEN_LOGOS_DIR, `${chainId}_${addr}.${ext}`)
    if (fs.existsSync(p) && fs.statSync(p).size > 0) return p
  }

  // 2. 同地址其他链的 token-logos（如 1_0x... 可复用给其他链）
  const files = fs.existsSync(TOKEN_LOGOS_DIR) ? fs.readdirSync(TOKEN_LOGOS_DIR) : []
  for (const f of files) {
    const base = f.replace(/\.(png|svg|webp|jpg|jpeg)$/i, '')
    if (base.endsWith(`_${addr}`)) {
      const full = path.join(TOKEN_LOGOS_DIR, f)
      if (fs.statSync(full).size > 0) return full
    }
  }

  // 3. 已有 raw.githubusercontent.com 下任意 network 的同地址
  const rgu = path.join(WEB_DATA_DIR, 'raw.githubusercontent.com', 'Uniswap', 'assets', 'master', 'blockchains')
  if (fs.existsSync(rgu)) {
    const networks = fs.readdirSync(rgu)
    for (const net of networks) {
      const assetDir = path.join(rgu, net, 'assets', addr)
      if (fs.existsSync(assetDir)) {
        for (const f of fs.readdirSync(assetDir)) {
          if (/\.(png|svg|webp|jpg|jpeg)$/i.test(f)) {
            const full = path.join(assetDir, f)
            if (fs.statSync(full).size > 0) return full
          }
        }
      }
    }
  }

  return null
}

async function main() {
  const urls = new Set<string>(APPROVED_ERC20_LOGO_URLS)
  for (const { chainId, address } of COMMON_BASES_EXTRA) {
    const network = CHAIN_TO_NETWORK[chainId]
    if (network) {
      urls.add(`https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${network}/assets/${address}/logo.png`)
    }
  }

  let copied = 0
  let skipped = 0
  let notFound = 0

  for (const url of urls) {
    const info = parseUrl(url)
    if (!info) continue

    const targetPath = buildTargetPath(url)
    if (!targetPath) continue

    // 目标已存在则跳过
    const exts = ['png', 'svg', 'webp', 'jpg', 'jpeg']
    let exists = false
    for (const ext of exts) {
      const p = targetPath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, `.${ext}`)
      if (fs.existsSync(p) && fs.statSync(p).size > 0) {
        exists = true
        break
      }
    }
    if (exists) {
      skipped++
      continue
    }

    const existing = findExistingImage(info.chainId, info.address)
    if (existing) {
      const dir = path.dirname(targetPath)
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      const ext = path.extname(existing)
      const dest = targetPath.replace(/\.(png|svg|webp|jpg|jpeg)$/i, ext)
      fs.copyFileSync(existing, dest)
      copied++
      logger.info('copyExistingToGitHubStructure: Copied', {
        from: path.relative(WEB_DATA_DIR, existing),
        to: path.relative(WEB_DATA_DIR, dest),
      })
    } else {
      notFound++
    }
  }

  logger.info('copyExistingToGitHubStructure: Done', {
    copied,
    skipped,
    notFound,
    nextStep: 'Run yarn copy-token-logos to sync to apps/web/public/web',
  })
}

main().catch((e) => {
  logger.error('copyExistingToGitHubStructure: Fatal', { error: String(e) })
  process.exit(1)
})
