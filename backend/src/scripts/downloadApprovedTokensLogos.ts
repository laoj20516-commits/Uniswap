/**
 * 下载 approvedTokens.ts 中 ERC20 的 logo 到 raw.githubusercontent.com 目录结构
 * 输出路径：backend/src/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/{chain}/assets/{address}/logo.png
 *
 * 主网及以 ETH 作为 gas 的 L2（Optimism/Arbitrum/Base/zkSync/Blast/Zora 等）统一使用 approvedTokens 的 ethereum-logo.png。
 *
 * Usage: yarn download:approved-tokens-logos
 *        yarn download:approved-tokens-logos --force  # 强制重新下载
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { urlToLocalPath } from '../utils/urlPathUtils.js'
import { downloadTokenLogosMain } from './downloadTokenLogos.js'
import logger from '../utils/logger.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const TOKEN_LOGOS_DIR = path.join(WEB_DATA_DIR, 'token-logos')
const ETHEREUM_LOGO_SOURCE = path.resolve(__dirname, '../../../apps/web/src/assets/images/ethereum-logo.png')

import { APPROVED_ERC20_LOGO_URLS } from './approvedTokensLogoUrls.js'

function parseChainIdAndAddress(url: string): { chainId: number; address: string } | null {
  const m = url.match(/blockchains\/([^/]+)\/assets\/(0x[a-fA-F0-9]+)/i)
  if (!m) return null
  const chainName = m[1].toLowerCase()
  const chainMap: Record<string, number> = {
    ethereum: 1,
    polygon: 137,
    optimism: 10,
  }
  const chainId = chainMap[chainName]
  if (!chainId) return null
  return { chainId, address: m[2].toLowerCase() }
}

async function main() {
  const force = process.argv.includes('--force')

  if (!fs.existsSync(WEB_DATA_DIR)) {
    fs.mkdirSync(WEB_DATA_DIR, { recursive: true })
  }

  // 主网及以 ETH 作为 gas 的 L2：统一使用 approvedTokens 的 ethereum-logo.png（与 getLogoUrlForToken ETH_LOGO_URL 对应链一致）
  const ETH_GAS_CHAIN_IDS = [1, 10, 324, 42161, 8453, 81457, 7777777, 130, 480, 1868, 5001, 5002]
  const ETH_ADDRESS_VARIANTS = [
    'native',
    '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    '0x0000000000000000000000000000000000000000',
    '0x4200000000000000000000000000000000000006', // L2 WETH 通用地址
    '0x5aea5775959fbc2557cc8789bc1bf90a239d9a91', // zkSync WETH
    '0x82af49447d8a07e3bd95bd0d56f35241523fbab1', // Arbitrum WETH
  ]
  const ethLogoTargets: string[] = []
  for (const chainId of ETH_GAS_CHAIN_IDS) {
    for (const addr of ETH_ADDRESS_VARIANTS) {
      ethLogoTargets.push(`${chainId}_${addr}.png`)
    }
  }
  if (fs.existsSync(ETHEREUM_LOGO_SOURCE)) {
    if (!fs.existsSync(TOKEN_LOGOS_DIR)) {
      fs.mkdirSync(TOKEN_LOGOS_DIR, { recursive: true })
    }
    for (const target of ethLogoTargets) {
      const destPath = path.join(TOKEN_LOGOS_DIR, target)
      fs.copyFileSync(ETHEREUM_LOGO_SOURCE, destPath)
    }
    logger.info('downloadApprovedTokensLogos: Copied ETH logo to all ETH-gas chains', {
      source: ETHEREUM_LOGO_SOURCE,
      chains: ETH_GAS_CHAIN_IDS,
      count: ethLogoTargets.length,
    })
  } else {
    logger.warn('downloadApprovedTokensLogos: ethereum-logo.png not found, skipping ETH', {
      expected: ETHEREUM_LOGO_SOURCE,
    })
  }

  logger.info('downloadApprovedTokensLogos: Starting', {
    total: APPROVED_ERC20_LOGO_URLS.length,
    force,
  })

  let success = 0
  let skipped = 0
  let failed = 0

  for (const logoUrl of APPROVED_ERC20_LOGO_URLS) {
    const info = parseChainIdAndAddress(logoUrl)
    if (!info) {
      logger.warn('downloadApprovedTokensLogos: Could not parse URL', { logoUrl })
      failed++
      continue
    }

    const savePath = urlToLocalPath(logoUrl, WEB_DATA_DIR)
    if (!savePath) {
      failed++
      continue
    }

    if (force && fs.existsSync(savePath)) {
      try {
        fs.unlinkSync(savePath)
      } catch {
        /* ignore */
      }
    }

    const result = await downloadTokenLogosMain(
      info.chainId,
      info.address,
      logoUrl,
      savePath,
    )

    if (result.success) {
      if (result.skipped) skipped++
      else success++
    } else {
      failed++
      logger.warn('downloadApprovedTokensLogos: Failed', {
        url: logoUrl,
        error: result.error,
      })
    }
  }

  logger.info('downloadApprovedTokensLogos: Done', {
    success,
    skipped,
    failed,
    outputDir: path.join(WEB_DATA_DIR, 'raw.githubusercontent.com'),
  })
}

main().catch((e) => {
  logger.error('downloadApprovedTokensLogos: Fatal', { error: String(e) })
  process.exit(1)
})
