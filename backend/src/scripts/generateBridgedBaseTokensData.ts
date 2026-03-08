/**
 * Script to generate missing bridged base token data (from BRIDGED_BASE_ADDRESSES_BY_CHAIN)
 *
 * This script checks for missing bridged base tokens in localTokens.json
 * (on Ethereum mainnet, chainId 1) and creates entries for them if they don't exist.
 *
 * Features:
 * - Checks existing tokens in localTokens.json
 * - Creates missing token entries with proper structure
 * - Preserves existing data
 * - Validates token addresses
 *
 * Usage:
 *   tsx server/src/scripts/generateBridgedBaseTokensData.ts
 *   or
 *   npm run generate:bridged-base-tokens
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { BRIDGED_BASE_CONST, getBridgedBaseAddressesFlat } from '../services/chainInfoService.js'
import { config } from '../config/env.js'
import { Chain } from '../types/chain.js'
import { Currency, GraphQLTypename, TokenStandard } from '../types/graphql.js'
import type { LocalTokenDataSource, TokenReference, FeeData, BlockaidFees } from '../types/dataSource.types.js'
import { getBackendChainInfo } from '../types/chainInfo.types.js'
import logger from '../utils/logger.js'
import { getAbsoluteLogoUrl } from '../utils/logoUrl.js'

/**
 * Extended TokenReference that matches actual JSON data structure
 * Actual data includes standard and feeData fields (as seen in localTokens.json)
 */
interface ExtendedTokenReference extends TokenReference {
  standard?: string
  feeData?: FeeData
}

/**
 * Extended BlockaidFees that matches actual JSON data structure
 * Actual data includes id field (as seen in localTokens.json)
 */
interface ExtendedBlockaidFees extends BlockaidFees {
  id?: string
}

// Get __dirname equivalent for ES modules
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// File paths
const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const LOCAL_TOKENS_PATH = path.join(WEB_DATA_DIR, 'localTokens.json')

// Ethereum mainnet chainId
const ETHEREUM_CHAIN_ID = 1
// ✅ 使用 chainInfo.types.ts 中的 getBackendChainInfo 来获取完整的链信息，确保一致性
// Use getBackendChainInfo from chainInfo.types.ts to get complete chain info, ensuring consistency
const ETHEREUM_CHAIN_INFO = getBackendChainInfo(Chain.Ethereum, ETHEREUM_CHAIN_ID)

// ✅ 验证 UniverseChainInfo 接口的所有必需字段
// Validate all required fields of UniverseChainInfo interface
if (
  !ETHEREUM_CHAIN_INFO ||
  !ETHEREUM_CHAIN_INFO.chain ||
  !ETHEREUM_CHAIN_INFO.chainId ||
  !ETHEREUM_CHAIN_INFO.id ||
  !ETHEREUM_CHAIN_INFO.name ||
  !ETHEREUM_CHAIN_INFO.label ||
  !ETHEREUM_CHAIN_INFO.explorer ||
  !ETHEREUM_CHAIN_INFO.nativeCurrency ||
  !ETHEREUM_CHAIN_INFO.wrappedNativeCurrency
) {
  throw new Error(
    `Failed to get complete chain info for Ethereum (chainId ${ETHEREUM_CHAIN_ID}). ` +
    `Missing required UniverseChainInfo fields: ${JSON.stringify({
      chain: !!ETHEREUM_CHAIN_INFO?.chain,
      chainId: !!ETHEREUM_CHAIN_INFO?.chainId,
      id: !!ETHEREUM_CHAIN_INFO?.id,
      name: !!ETHEREUM_CHAIN_INFO?.name,
      label: !!ETHEREUM_CHAIN_INFO?.label,
      explorer: !!ETHEREUM_CHAIN_INFO?.explorer,
      nativeCurrency: !!ETHEREUM_CHAIN_INFO?.nativeCurrency,
      wrappedNativeCurrency: !!ETHEREUM_CHAIN_INFO?.wrappedNativeCurrency,
    })}`
  )
}

// ✅ 使用 UniverseChainInfo 接口的完整信息
// Use complete UniverseChainInfo interface information
// Note: We use ETHEREUM_CHAIN_INFO.chain directly instead of creating a separate constant
// to ensure we always use the validated chain from UniverseChainInfo interface

/**
 * Token metadata mapping for bridged base tokens (from BRIDGED_BASE_ADDRESSES_BY_CHAIN)
 * Based on frontend definitions and common token information
 */
const BRIDGED_TOKEN_METADATA: Record<string, { symbol: string; name: string; decimals: number }> = {
  [BRIDGED_BASE_CONST.PolMainnet]: {
    symbol: 'POL',
    name: 'Polygon Ecosystem Token',
    decimals: 18,
  },
  [BRIDGED_BASE_CONST.MaticMainnet]: {
    symbol: 'MATIC',
    name: 'Polygon Matic',
    decimals: 18,
  },
  [BRIDGED_BASE_CONST.MaticBnb]: {
    symbol: 'MATIC',
    name: 'Polygon Matic',
    decimals: 18,
  },
  [BRIDGED_BASE_CONST.MaticArbitrum]: {
    symbol: 'MATIC',
    name: 'Polygon Matic',
    decimals: 18,
  },
  [BRIDGED_BASE_CONST.BnbMainnet]: {
    symbol: 'BNB',
    name: 'BNB',
    decimals: 18,
  },
  [BRIDGED_BASE_CONST.BnbArbitrum]: {
    symbol: 'BNB',
    name: 'BNB',
    decimals: 18,
  },
  [BRIDGED_BASE_CONST.CeloMainnet]: {
    symbol: 'CELO',
    name: 'Celo',
    decimals: 18,
  },
  [BRIDGED_BASE_CONST.AvaxBnb]: {
    symbol: 'AVAX',
    name: 'Avalanche',
    decimals: 18,
  },
  [BRIDGED_BASE_CONST.MaticUnichain]: {
    symbol: 'MATIC',
    name: 'Polygon Matic',
    decimals: 18,
  },
  [BRIDGED_BASE_CONST.WethMainnet]: {
    symbol: 'WETH',
    name: 'Wrapped Ether',
    decimals: 18,
  },
}

/**
 * Load existing tokens from localTokens.json
 */
function loadExistingTokens(): LocalTokenDataSource[] {
  try {
    if (fs.existsSync(LOCAL_TOKENS_PATH)) {
      const dataContent = fs.readFileSync(LOCAL_TOKENS_PATH, 'utf-8')
      return JSON.parse(dataContent) as LocalTokenDataSource[]
    }
  } catch (error) {
    logger.warn(`Failed to load existing tokens from ${LOCAL_TOKENS_PATH}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return []
}

/**
 * Check if a token exists in the existing tokens array
 */
function tokenExists(
  existingTokens: LocalTokenDataSource[],
  address: string,
  chainId: number
): boolean {
  const normalizedAddress = address.toLowerCase()
  return existingTokens.some(
    (token) =>
      token.chainId === chainId &&
      token.address?.toLowerCase() === normalizedAddress
  )
}

/**
 * Create a token entry for a BRIDGED_BASE_ADDRESS
 * ✅ 使用 UniverseChainInfo 接口的完整信息来生成代币数据
 * Uses complete UniverseChainInfo interface information to generate token data
 */
function createBridgedTokenEntry(address: string): LocalTokenDataSource {
  const normalizedAddress = address.toLowerCase()
  const metadata = BRIDGED_TOKEN_METADATA[normalizedAddress] || {
    symbol: 'UNKNOWN',
    name: 'Unknown Token',
    decimals: 18,
  }

  const tokenId = `${ETHEREUM_CHAIN_INFO.chainId}:${normalizedAddress}`

  // ✅ 使用 UniverseChainInfo 接口的完整信息
  // Use complete UniverseChainInfo interface information
  const chainName = ETHEREUM_CHAIN_INFO.label || ETHEREUM_CHAIN_INFO.name || 'Ethereum'
  const explorerUrl = ETHEREUM_CHAIN_INFO.explorer?.url || 'https://etherscan.io/'
  const tokenExplorerUrl = `${explorerUrl}token/${normalizedAddress}`
  const infoLink = ETHEREUM_CHAIN_INFO.infoLink || 'https://app.uniswap.org/explore'

  // ✅ 生成 logo URI 和 URL：可 GET 的绝对 URL，与前端 project.logo.url / logoUrl 一致
  const logoPath = `/web/token-logos/${ETHEREUM_CHAIN_INFO.chainId}_${normalizedAddress}.png`
  const logoUrl = getAbsoluteLogoUrl(logoPath) ?? `${(config.domain || 'http://localhost:3000').replace(/\/+$/, '')}${logoPath}`

  return {
    id: tokenId,
    chainId: ETHEREUM_CHAIN_INFO.chainId, // ✅ 使用 UniverseChainInfo.chainId
    chain: ETHEREUM_CHAIN_INFO.chain, // ✅ 使用 UniverseChainInfo.chain
    address: normalizedAddress,
    symbol: metadata.symbol,
    name: metadata.name,
    decimals: metadata.decimals,
    standard: 'ERC20',
    logoURI: logoUrl, // ✅ 使用完整 URL，与 unifiedDataSource.json 格式一致
    project: {
      id: metadata.symbol.toLowerCase(),
      name: metadata.name,
      safetyLevel: 'VERIFIED',
      isSpam: false,
      spamCode: null,
      description: `${metadata.name} is a bridged token on ${chainName} (${ETHEREUM_CHAIN_INFO.chainId})`,
      homepageUrl: tokenExplorerUrl, // ✅ 使用 explorer URL 生成代币链接
      infoLink: infoLink, // ✅ 使用 UniverseChainInfo.infoLink
      twitterName: metadata.symbol,
      __typename: GraphQLTypename.TokenProject,
      tokens: [
        {
          __typename: GraphQLTypename.Token,
          id: tokenId,
          address: normalizedAddress,
          chain: ETHEREUM_CHAIN_INFO.chain,
          decimals: metadata.decimals,
          name: metadata.name,
          symbol: metadata.symbol,
          standard: 'ERC20',
          feeData: {
            __typename: GraphQLTypename.FeeData,
            buyFeeBps: '0',
            sellFeeBps: '0',
          },
        } as ExtendedTokenReference,
      ],
      logoURI: logoUrl, // ✅ 与 logoUrl / logo.url 一致，均为可 GET 的绝对 URL
      logoUrl: logoUrl,
      logo: {
        id: `${tokenId}:logo`,
        url: logoUrl,
        __typename: GraphQLTypename.Image,
      },
    },
    market: {
      id: `${tokenId}:market`,
      volume: {
        id: `${tokenId}:volume`,
        value: 0,
        currency: Currency.Usd,
        __typename: GraphQLTypename.Amount,
      },
      price: {
        id: `${tokenId}:price`,
        value: 0,
        currency: Currency.Usd,
        __typename: GraphQLTypename.Amount,
      },
      priceHigh52W: {
        id: `${tokenId}:priceHigh52W`,
        value: 0,
        currency: Currency.Usd,
        __typename: GraphQLTypename.Amount,
      },
      priceLow52W: {
        id: `${tokenId}:priceLow52W`,
        value: 0,
        currency: Currency.Usd,
        __typename: GraphQLTypename.Amount,
      },
      pricePercentChange: {
        id: `${tokenId}:pricePercentChange`,
        value: 0,
        __typename: GraphQLTypename.Amount,
      },
      totalValueLocked: {
        id: `${tokenId}:totalValueLocked`,
        value: 0,
        currency: Currency.Usd,
        __typename: GraphQLTypename.Amount,
      },
      volume24H: {
        id: `${tokenId}:volume24H`,
        value: 0,
        currency: Currency.Usd,
        __typename: GraphQLTypename.Amount,
      },
      __typename: GraphQLTypename.TokenMarket,
      priceSource: 'SUBGRAPH_V3',
      token: {
        __typename: GraphQLTypename.Token,
        id: tokenId,
        address: normalizedAddress,
        chain: ETHEREUM_CHAIN_INFO.chain,
        decimals: metadata.decimals,
        name: metadata.name,
        symbol: metadata.symbol,
        standard: TokenStandard.Erc20,
      } as ExtendedTokenReference,
      fullyDilutedValuation: {
        id: `${tokenId}:fullyDilutedValuation`,
        value: 0,
        currency: Currency.Usd,
        __typename: GraphQLTypename.Amount,
      },
      marketCap: {
        id: `${tokenId}:marketCap`,
        value: 0,
        currency: Currency.Usd,
        __typename: GraphQLTypename.Amount,
      },
    },
    feeData: {
      buyFeeBps: '0',
      sellFeeBps: '0',
      __typename: GraphQLTypename.FeeData,
    },
    protectionInfo: {
      result: 'BENIGN',
      attackTypes: [],
      blockaidFees: {
        __typename: GraphQLTypename.BlockaidFees,
        id: `blockaidFees_${tokenId}`,
        buy: '0',
        sell: '0',
        transfer: '0',
      } as ExtendedBlockaidFees,
    },
    isBridged: true,
    price: 0,
    priceChange24h: 0,
    priceChange1h: 0,
    __typename: GraphQLTypename.Token,
  }
}

/**
 * Main function to generate missing bridged base tokens
 */
async function generateBridgedBaseTokensData(): Promise<void> {
  const bridgedBaseAddresses = getBridgedBaseAddressesFlat()
  logger.info('Starting bridged base tokens data generation...')
  logger.info(
    `Checking ${bridgedBaseAddresses.length} bridged base token addresses (mainnet, from BRIDGED_BASE; 10 L2 chains in token-list-bridge-utils providers)`
  )

  // Load existing tokens
  const existingTokens = loadExistingTokens()
  logger.info(`Loaded ${existingTokens.length} existing tokens from ${LOCAL_TOKENS_PATH}`)

  // Find missing tokens
  const missingTokens: string[] = []
  const existingAddresses: string[] = []

  for (const address of bridgedBaseAddresses) {
    if (tokenExists(existingTokens, address, ETHEREUM_CHAIN_INFO.chainId!)) {
      existingAddresses.push(address)
    } else {
      missingTokens.push(address)
    }
  }

  logger.info(`Found ${existingAddresses.length} existing tokens`)
  logger.info(`Found ${missingTokens.length} missing tokens`)

  if (missingTokens.length === 0) {
    logger.info('✅ All bridged base tokens (BRIDGED_BASE_ADDRESSES_BY_CHAIN) already exist in localTokens.json')
    logger.info('No action needed.')
    return
  }

  // Create entries for missing tokens
  const newTokens: LocalTokenDataSource[] = []
  for (const address of missingTokens) {
    const tokenEntry = createBridgedTokenEntry(address)
    newTokens.push(tokenEntry)
    logger.info(`Created entry for ${tokenEntry.symbol} (${address})`)
  }

  // Merge with existing tokens
  const allTokens = [...existingTokens, ...newTokens]

  // Sort by chainId, then by address for consistency
  allTokens.sort((a, b) => {
    if (a.chainId !== b.chainId) {
      return (a.chainId || 0) - (b.chainId || 0)
    }
    const addrA = (a.address || '').toLowerCase()
    const addrB = (b.address || '').toLowerCase()
    return addrA.localeCompare(addrB)
  })

  // Save to file
  try {
    const dir = path.dirname(LOCAL_TOKENS_PATH)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
      logger.debug(`Created directory: ${dir}`)
    }

    fs.writeFileSync(LOCAL_TOKENS_PATH, JSON.stringify(allTokens, null, 2), 'utf-8')
    logger.info(`✅ Successfully saved ${allTokens.length} tokens to ${LOCAL_TOKENS_PATH}`)
    logger.info(`   Added ${newTokens.length} new bridged base tokens`)
    logger.info(`   Preserved ${existingTokens.length} existing tokens`)

    // Log summary
    logger.info('\n=== Summary ===')
    logger.info(`Total tokens: ${allTokens.length}`)
    logger.info(`New tokens added: ${newTokens.length}`)
    logger.info(`Existing tokens: ${existingTokens.length}`)
    logger.info('\nNew tokens:')
    for (const token of newTokens) {
      logger.info(`  - ${token.symbol} (${token.address})`)
    }
    logger.info('================\n')
  } catch (error) {
    logger.error(`Error saving tokens data: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }

  logger.info('Bridged base tokens data generation completed!')
  logger.info('\n⚠️  Next steps:')
  logger.info('1. Run the consolidation script to update unifiedDataSource.json:')
  logger.info('   npm run consolidate:unified-data-source')
  logger.info('   or')
  logger.info('   tsx server/src/scripts/consolidateDataSource.ts')
}

// Run the script if executed directly
if (import.meta.url === `file://${process.argv[1]}` || import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  generateBridgedBaseTokensData()
    .then(() => {
      process.exit(0)
    })
    .catch((error) => {
      logger.error(`Script failed: ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    })
}

