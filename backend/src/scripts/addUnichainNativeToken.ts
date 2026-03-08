/**
 * Script to add UNICHAIN native token data to localTokens.json
 *
 * This script adds the UNICHAIN native token (ETH) to localTokens.json
 * with the proper structure matching unifiedDataSource.json format.
 *
 * Features:
 * - Checks if UNICHAIN native token already exists
 * - Creates native token entry with proper structure
 * - Preserves existing data
 * - Uses chainInfo.types.ts for consistent chain information
 *
 * Usage:
 *   tsx server/src/scripts/addUnichainNativeToken.ts
 *   or
 *   npm run add:unichain-native-token
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { Chain } from '../types/chain.js'
import { Currency, GraphQLTypename, TokenStandard } from '../types/graphql.js'
import type { LocalTokenDataSource, TokenReference, FeeData, BlockaidFees } from '../types/dataSource.types.js'
import { getBackendChainInfo, getNativeCurrencyInfo } from '../types/chainInfo.types.js'
import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'
import { getChainId } from '../graphql/client.js'
import logger from '../utils/logger.js'

/**
 * Extended TokenReference that matches actual JSON data structure
 */
interface ExtendedTokenReference extends TokenReference {
  standard?: string
  feeData?: FeeData
}

/**
 * Extended BlockaidFees that matches actual JSON data structure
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

// UNICHAIN chain configuration
const UNICHAIN_CHAIN = Chain.Unichain
const UNICHAIN_CHAIN_ID = getChainId(UNICHAIN_CHAIN)

if (!UNICHAIN_CHAIN_ID) {
  throw new Error(`Failed to get chainId for UNICHAIN`)
}

// ✅ 使用 chainInfo.types.ts 中的 getBackendChainInfo 来获取完整的链信息，确保一致性
// Use getBackendChainInfo from chainInfo.types.ts to get complete chain info, ensuring consistency
const UNICHAIN_CHAIN_INFO = getBackendChainInfo(UNICHAIN_CHAIN, UNICHAIN_CHAIN_ID)

// ✅ 验证 UniverseChainInfo 接口的所有必需字段
// Validate all required fields of UniverseChainInfo interface
if (
  !UNICHAIN_CHAIN_INFO ||
  !UNICHAIN_CHAIN_INFO.chain ||
  !UNICHAIN_CHAIN_INFO.chainId ||
  !UNICHAIN_CHAIN_INFO.id ||
  !UNICHAIN_CHAIN_INFO.name ||
  !UNICHAIN_CHAIN_INFO.label ||
  !UNICHAIN_CHAIN_INFO.explorer ||
  !UNICHAIN_CHAIN_INFO.nativeCurrency ||
  !UNICHAIN_CHAIN_INFO.wrappedNativeCurrency
) {
  throw new Error(
    `Failed to get complete chain info for UNICHAIN (chainId ${UNICHAIN_CHAIN_ID}). ` +
    `Missing required UniverseChainInfo fields: ${JSON.stringify({
      chain: !!UNICHAIN_CHAIN_INFO?.chain,
      chainId: !!UNICHAIN_CHAIN_INFO?.chainId,
      id: !!UNICHAIN_CHAIN_INFO?.id,
      name: !!UNICHAIN_CHAIN_INFO?.name,
      label: !!UNICHAIN_CHAIN_INFO?.label,
      explorer: !!UNICHAIN_CHAIN_INFO?.explorer,
      nativeCurrency: !!UNICHAIN_CHAIN_INFO?.nativeCurrency,
      wrappedNativeCurrency: !!UNICHAIN_CHAIN_INFO?.wrappedNativeCurrency,
    })}`
  )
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
 * Check if UNICHAIN native token exists in the existing tokens array
 */
function nativeTokenExists(existingTokens: LocalTokenDataSource[]): boolean {
  const nativeAddress = DEFAULT_NATIVE_ADDRESS.toLowerCase()
  return existingTokens.some(
    (token) =>
      token.chainId === UNICHAIN_CHAIN_ID &&
      token.address?.toLowerCase() === nativeAddress
  )
}

/**
 * Create UNICHAIN native token entry
 * ✅ 使用 UniverseChainInfo 接口的完整信息来生成原生代币数据
 * Uses complete UniverseChainInfo interface information to generate native token data
 */
function createUnichainNativeTokenEntry(): LocalTokenDataSource {
  const nativeAddress = DEFAULT_NATIVE_ADDRESS.toLowerCase()
  const tokenId = `${UNICHAIN_CHAIN_ID}:${nativeAddress}`

  // ✅ 使用 UniverseChainInfo 接口的完整信息
  // Use complete UniverseChainInfo interface information
  const chainName = UNICHAIN_CHAIN_INFO.label || UNICHAIN_CHAIN_INFO.name || 'Unichain'
  const explorerUrl = UNICHAIN_CHAIN_INFO.explorer?.url || 'https://uniscan.xyz/'
  const infoLink = UNICHAIN_CHAIN_INFO.infoLink || 'https://app.uniswap.org/explore/tokens/unichain'

  // ✅ 使用 getNativeCurrencyInfo 获取原生代币信息
  // Use getNativeCurrencyInfo to get native currency information
  const nativeCurrencyInfo = getNativeCurrencyInfo(UNICHAIN_CHAIN)

  // ✅ 生成 logo URI 和 URL（与 unifiedDataSource.json 格式一致）
  // Generate logo URI and URL (consistent with unifiedDataSource.json format)
  const logoPath = `/web/token-logos/${UNICHAIN_CHAIN_ID}_native.png`
  const logoUrl = `http://localhost:3000${logoPath}`

  return {
    id: tokenId,
    chainId: UNICHAIN_CHAIN_ID,
    chain: UNICHAIN_CHAIN_INFO.chain,
    address: nativeAddress,
    symbol: nativeCurrencyInfo.symbol,
    name: nativeCurrencyInfo.name,
    decimals: nativeCurrencyInfo.decimals,
    standard: TokenStandard.Native,
    logoURI: logoUrl, // ✅ 使用完整 URL，与 unifiedDataSource.json 格式一致
    project: {
      id: nativeCurrencyInfo.symbol.toLowerCase(),
      name: nativeCurrencyInfo.name,
      safetyLevel: 'VERIFIED',
      isSpam: false,
      spamCode: null,
      description: `${nativeCurrencyInfo.name} is a cryptocurrency token on ${chainName} (${UNICHAIN_CHAIN_ID})`,
      homepageUrl: explorerUrl,
      infoLink: infoLink,
      twitterName: nativeCurrencyInfo.symbol,
      __typename: GraphQLTypename.TokenProject,
      tokens: [
        {
          __typename: GraphQLTypename.Token,
          id: tokenId,
          address: nativeAddress,
          chain: UNICHAIN_CHAIN_INFO.chain,
          decimals: nativeCurrencyInfo.decimals,
          name: nativeCurrencyInfo.name,
          symbol: nativeCurrencyInfo.symbol,
          standard: TokenStandard.Native,
          feeData: {
            __typename: GraphQLTypename.FeeData,
            buyFeeBps: '0',
            sellFeeBps: '0',
          },
        } as ExtendedTokenReference,
      ],
      logoURI: logoPath, // ✅ 使用相对路径
      logoUrl: logoUrl, // ✅ 添加完整 URL（与 unifiedDataSource.json 格式一致）
      logo: {
        // ✅ 添加 logo 对象（与 unifiedDataSource.json 格式一致）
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
        address: nativeAddress,
        chain: UNICHAIN_CHAIN_INFO.chain,
        decimals: nativeCurrencyInfo.decimals,
        name: nativeCurrencyInfo.name,
        symbol: nativeCurrencyInfo.symbol,
        standard: TokenStandard.Native,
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
    isBridged: false,
    price: 0,
    priceChange24h: 0,
    priceChange1h: 0,
    __typename: GraphQLTypename.Token,
  }
}

/**
 * Main function to add UNICHAIN native token
 */
async function addUnichainNativeToken(): Promise<void> {
  logger.info('Starting UNICHAIN native token data generation...')
  logger.info(`Chain: ${UNICHAIN_CHAIN}, ChainId: ${UNICHAIN_CHAIN_ID}`)

  // Load existing tokens
  const existingTokens = loadExistingTokens()
  logger.info(`Loaded ${existingTokens.length} existing tokens from ${LOCAL_TOKENS_PATH}`)

  // Check if native token already exists
  if (nativeTokenExists(existingTokens)) {
    logger.info('✅ UNICHAIN native token already exists in localTokens.json')
    logger.info('No action needed.')
    return
  }

  // Create native token entry
  const nativeToken = createUnichainNativeTokenEntry()
  logger.info(`Created entry for ${nativeToken.symbol} (${nativeToken.address})`)

  // Merge with existing tokens
  const allTokens = [...existingTokens, nativeToken]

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
    logger.info(`   Added UNICHAIN native token: ${nativeToken.symbol} (${nativeToken.address})`)
    logger.info(`   Preserved ${existingTokens.length} existing tokens`)

    // Log summary
    logger.info('\n=== Summary ===')
    logger.info(`Total tokens: ${allTokens.length}`)
    logger.info(`New token added: UNICHAIN native ${nativeToken.symbol}`)
    logger.info(`Existing tokens: ${existingTokens.length}`)
    logger.info('================\n')
  } catch (error) {
    logger.error(`Error saving tokens data: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }

  logger.info('UNICHAIN native token data generation completed!')
  logger.info('\n⚠️  Next steps:')
  logger.info('1. Run the consolidation script to update unifiedDataSource.json:')
  logger.info('   npm run consolidate:unified-data-source')
  logger.info('   or')
  logger.info('   tsx server/src/scripts/consolidateDataSource.ts')
}

// Run the script if executed directly
if (import.meta.url === `file://${process.argv[1]}` || import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  addUnichainNativeToken()
    .then(() => {
      process.exit(0)
    })
    .catch((error) => {
      logger.error(`Script failed: ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    })
}

