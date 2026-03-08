/**
 * Script to add a token to localTokens.json
 *
 * Usage:
 *   npx tsx server/src/scripts/addTokenToLocalTokens.ts <chain> <address> [symbol] [name] [decimals] [--skip-fetch]
 *
 * Options:
 *   --skip-fetch: Skip fetching token info from chain/CoinGecko, use only provided parameters
 *
 * Examples:
 *   # Auto-fetch from chain/CoinGecko
 *   npx tsx server/src/scripts/addTokenToLocalTokens.ts BASE 0x96d3f37dbec31b763ac0a08ef620027b94fb023a
 *
 *   # Provide all parameters, skip fetching (avoids SSL/TLS errors)
 *   npx tsx server/src/scripts/addTokenToLocalTokens.ts ARBITRUM 0x85c36e4fd9c6c385ac5232fdfe71989ac8666888 USDC "USD Coin" 6 --skip-fetch
 *
 *   # Minimal parameters with skip-fetch (uses defaults for missing fields)
 *   npx tsx server/src/scripts/addTokenToLocalTokens.ts ARBITRUM 0x85c36e4fd9c6c385ac5232fdfe71989ac8666888 --skip-fetch
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { ethers } from 'ethers'
import axios from 'axios'
import { Chain } from '../types/chain.js'
import { mapGraphqlChainToTradingApiChainId } from '../constants/chainAddresses.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_TOKENS_FILE = path.resolve(__dirname, '../web/localTokens.json')
const BACKUP_FILE = path.resolve(__dirname, '../web/localTokens.backup.json')

/**
 * Get chain ID from chain name string
 * ✅ 使用统一的链映射函数，替换硬编码
 * Use unified chain mapping function instead of hardcoded values
 *
 * @param chainName - Chain name string (e.g., "BASE", "ETHEREUM")
 * @returns ChainId number, or null if chain is not supported
 */
function getChainIdFromChainName(chainName: string): number | null {
  // Convert string to Chain enum (uppercase)
  const chain = chainName.toUpperCase() as Chain
  const chainId = mapGraphqlChainToTradingApiChainId(chain)
  if (!chainId) {
    return null
  }
  // Convert ChainId enum to number
  return chainId as unknown as number
}

// ✅ 使用统一的 RPC provider 函数，而不是硬编码的 RPC URLs
// Use unified RPC provider function instead of hardcoded RPC URLs
// This ensures consistent error handling, rate limiting, and fallback RPC support

// ERC20 ABI
const ERC20_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
]

/**
 * 重试函数，支持指数退避
 * Retry function with exponential backoff
 */
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  initialDelay: number = 1000,
  retryableErrors: string[] = ['EPROTO', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', '429', 'Too Many Requests']
): Promise<T> {
  let lastError: Error | unknown
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      const errorMessage = error instanceof Error ? error.message : String(error)
      const isRetryable = retryableErrors.some((retryableError) =>
        errorMessage.includes(retryableError)
      )

      if (!isRetryable || attempt === maxRetries - 1) {
        throw error
      }

      // 指数退避：延迟时间 = initialDelay * 2^attempt
      const delay = initialDelay * Math.pow(2, attempt)
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
  throw lastError
}

/**
 * Get token info from blockchain
 */
async function getTokenInfoFromChain(
  chainId: number,
  address: string
): Promise<{ symbol: string; name: string; decimals: number } | null> {
  try {
    // ✅ 使用统一的 RPC URL 函数，支持 QuickNode、环境变量和 fallback RPC
    // Use unified RPC URL function, supports QuickNode, environment variables, and fallback RPC
    const { getRpcUrl } = await import('../utils/rpc.js')
    const rpcUrl = getRpcUrl(chainId)

    if (!rpcUrl) {
      console.warn(`No RPC URL available for chainId ${chainId}`)
      return null
    }

    // ✅ 使用 ethers v6 的 JsonRpcProvider，并显式指定 network 以避免网络检测错误
    // Use ethers v6 JsonRpcProvider with explicit network to avoid network detection errors
    const network = {
      chainId: chainId,
      name: `chain-${chainId}`, // Use chainId as name to avoid network detection issues
    }
    const provider = new ethers.JsonRpcProvider(rpcUrl, network, { staticNetwork: true })

    // ✅ 首先检查地址是否是合约（带重试机制）
    // First check if address is a contract (with retry mechanism)
    let isContract = false
    try {
      const code = await retryWithBackoff(
        () => provider.getCode(address),
        3, // maxRetries
        1000, // initialDelay (1 second)
        ['EPROTO', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'SSL', 'TLS']
      )
      if (code && code !== '0x' && code !== '0x0') {
        isContract = true
      } else {
        console.warn(`Address ${address} is not a contract on chainId ${chainId}`)
        return null
      }
    } catch (codeError) {
      // ✅ 改进错误处理：区分不同类型的错误
      // Improved error handling: distinguish between different error types
      const errorMessage = codeError instanceof Error ? codeError.message : String(codeError)
      const isRateLimitError = errorMessage.includes('429') ||
                               errorMessage.includes('Too Many Requests') ||
                               errorMessage.includes('rate limit') ||
                               errorMessage.includes('exceeded maximum retry limit')
      const isSslError = errorMessage.includes('EPROTO') ||
                        errorMessage.includes('SSL') ||
                        errorMessage.includes('TLS') ||
                        errorMessage.includes('tlsv1 alert')

      if (isSslError) {
        // ✅ SSL/TLS 错误说明：这不是"缺失"什么，而是 RPC 提供商的 SSL 连接问题
        // SSL/TLS error explanation: This is not "missing" something, but an SSL connection issue with the RPC provider
        //
        // 错误含义：
        // - EPROTO: SSL/TLS 协议错误
        // - 0A000438: OpenSSL 错误代码（TLS alert internal error）
        // - tlsv1 alert internal error: TLS 握手失败
        //
        // 可能的原因：
        // 1. RPC 提供商的 SSL 配置问题（服务器端）
        // 2. 网络连接不稳定（临时网络问题）
        // 3. TLS 版本不兼容（某些 RPC 提供商可能不支持旧版 TLS）
        // 4. Windows 上的 OpenSSL 兼容性问题
        //
        // 解决方案：
        // 1. 使用不同的 RPC provider（通过环境变量配置，如 RPC_URL_1）
        // 2. 配置 QuickNode 或其他更稳定的 RPC 服务（QUICKNODE_ENDPOINT_NAME + QUICKNODE_ENDPOINT_TOKEN）
        // 3. 系统会自动重试（最多 3 次，指数退避）
        // 4. 如果所有重试都失败，会回退到 CoinGecko API
        //
        // Error meaning:
        // - EPROTO: SSL/TLS protocol error
        // - 0A000438: OpenSSL error code (TLS alert internal error)
        // - tlsv1 alert internal error: TLS handshake failure
        //
        // Possible causes:
        // 1. RPC provider's SSL configuration issue (server-side)
        // 2. Unstable network connection (temporary network issue)
        // 3. TLS version incompatibility (some RPC providers may not support older TLS versions)
        // 4. OpenSSL compatibility issues on Windows
        //
        // Solutions:
        // 1. Use a different RPC provider (configure via environment variables, e.g., RPC_URL_1)
        // 2. Configure QuickNode or other more stable RPC services (QUICKNODE_ENDPOINT_NAME + QUICKNODE_ENDPOINT_TOKEN)
        // 3. System will automatically retry (up to 3 times with exponential backoff)
        // 4. If all retries fail, will fallback to CoinGecko API
        if (process.env.VERBOSE_LOGS === 'true') {
          console.warn(`SSL/TLS error when checking if address is a contract (chainId ${chainId}):`, errorMessage.substring(0, 100))
          console.warn(`This is an RPC provider SSL/TLS connection issue, not a missing dependency. Current RPC: ${rpcUrl}`)
          console.warn(`To fix: Configure a different RPC provider via RPC_URL_${chainId} or QuickNode endpoint.`)
        }
      } else if (isRateLimitError) {
        console.warn(`Rate limit exceeded when checking if address is a contract (chainId ${chainId}):`, errorMessage)
        console.warn(`Consider using a different RPC provider or adding rate limiting delays`)
      } else {
        if (process.env.VERBOSE_LOGS === 'true') {
          console.warn(`Failed to check if address is a contract (chainId ${chainId}):`, errorMessage)
        }
      }
      // 继续尝试，可能是 RPC 问题
      // Continue trying, might be RPC issue
    }

    const tokenContract = new ethers.Contract(address, ERC20_ABI, provider)

    // ✅ 使用 try-catch 分别处理每个调用，提供更详细的错误信息
    // Use try-catch for each call separately to provide more detailed error information
    let name: string | null = null
    let symbol: string | null = null
    let decimals: number | null = null

    // ✅ 使用重试机制获取 token 信息
    // Use retry mechanism to fetch token info
    try {
      name = await retryWithBackoff(
        () => tokenContract.name(),
        3,
        1000,
        ['EPROTO', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'SSL', 'TLS']
      )
    } catch (error) {
      // 尝试使用静态调用（如果合约没有实现 name()）
      // Try static call if contract doesn't implement name()
      try {
        name = await retryWithBackoff(
          () => tokenContract.name.staticCall(),
          2, // 减少重试次数，因为这是备用方法
          1000,
          ['EPROTO', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'SSL', 'TLS']
        )
      } catch (staticError) {
        const errorMsg = error instanceof Error ? error.message : String(error)
        const errorCode = (error as any)?.code
        const isCallException = errorCode === 'CALL_EXCEPTION' || errorMsg.includes('CALL_EXCEPTION')
        const isSslError = errorMsg.includes('EPROTO') || errorMsg.includes('SSL') || errorMsg.includes('TLS')

        if (isSslError) {
          // SSL 错误静默处理（非关键）
          // SSL errors handled silently (non-critical)
          if (process.env.VERBOSE_LOGS === 'true') {
            console.warn(`SSL/TLS error when fetching name() for ${address} on chainId ${chainId}`)
          }
        } else if (isCallException) {
          if (process.env.VERBOSE_LOGS === 'true') {
            console.warn(`CALL_EXCEPTION when fetching name() for ${address} on chainId ${chainId}:`, {
              error: errorMsg,
              reason: (error as any)?.reason,
              code: errorCode,
              suggestion: 'Contract may not implement name() function or address is not a valid ERC20 contract',
            })
          }
        } else {
          if (process.env.VERBOSE_LOGS === 'true') {
            console.warn(`Failed to fetch name() for ${address} on chainId ${chainId}:`, errorMsg)
          }
        }
      }
    }

    try {
      symbol = await retryWithBackoff(
        () => tokenContract.symbol(),
        3,
        1000,
        ['EPROTO', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'SSL', 'TLS']
      )
    } catch (error) {
      try {
        symbol = await retryWithBackoff(
          () => tokenContract.symbol.staticCall(),
          2,
          1000,
          ['EPROTO', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'SSL', 'TLS']
        )
      } catch (staticError) {
        const errorMsg = error instanceof Error ? error.message : String(error)
        const errorCode = (error as any)?.code
        const isCallException = errorCode === 'CALL_EXCEPTION' || errorMsg.includes('CALL_EXCEPTION')
        const isSslError = errorMsg.includes('EPROTO') || errorMsg.includes('SSL') || errorMsg.includes('TLS')

        if (isSslError) {
          // SSL 错误静默处理（非关键）
          // SSL errors handled silently (non-critical)
          if (process.env.VERBOSE_LOGS === 'true') {
            console.warn(`SSL/TLS error when fetching symbol() for ${address} on chainId ${chainId}`)
          }
        } else if (isCallException) {
          if (process.env.VERBOSE_LOGS === 'true') {
            console.warn(`CALL_EXCEPTION when fetching symbol() for ${address} on chainId ${chainId}:`, {
              error: errorMsg,
              reason: (error as any)?.reason,
              code: errorCode,
              suggestion: 'Contract may not implement symbol() function',
            })
          }
        } else {
          if (process.env.VERBOSE_LOGS === 'true') {
            console.warn(`Failed to fetch symbol() for ${address} on chainId ${chainId}:`, errorMsg)
          }
        }
      }
    }

    try {
      const decimalsValue = await retryWithBackoff(
        () => tokenContract.decimals(),
        3,
        1000,
        ['EPROTO', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'SSL', 'TLS']
      )
      decimals = Number(decimalsValue)
    } catch (error) {
      try {
        const decimalsValue = await retryWithBackoff(
          () => tokenContract.decimals.staticCall(),
          2,
          1000,
          ['EPROTO', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'SSL', 'TLS']
        )
        decimals = Number(decimalsValue)
      } catch (staticError) {
        const errorMsg = error instanceof Error ? error.message : String(error)
        const errorCode = (error as any)?.code
        const isCallException = errorCode === 'CALL_EXCEPTION' || errorMsg.includes('CALL_EXCEPTION')
        const isSslError = errorMsg.includes('EPROTO') || errorMsg.includes('SSL') || errorMsg.includes('TLS')

        if (isSslError) {
          // SSL 错误静默处理（非关键）
          // SSL errors handled silently (non-critical)
          if (process.env.VERBOSE_LOGS === 'true') {
            console.warn(`SSL/TLS error when fetching decimals() for ${address} on chainId ${chainId}`)
          }
        } else if (isCallException) {
          if (process.env.VERBOSE_LOGS === 'true') {
            console.warn(`CALL_EXCEPTION when fetching decimals() for ${address} on chainId ${chainId}:`, {
              error: errorMsg,
              reason: (error as any)?.reason,
              code: errorCode,
              suggestion: 'Contract may not implement decimals() function, using default 18',
            })
          }
        } else {
          if (process.env.VERBOSE_LOGS === 'true') {
            console.warn(`Failed to fetch decimals() for ${address} on chainId ${chainId}:`, errorMsg)
          }
        }
        // 默认使用 18 位小数（大多数 ERC20 token 的标准）
        // Default to 18 decimals (standard for most ERC20 tokens)
        decimals = 18
      }
    }

    // ✅ 如果至少有一个字段成功获取，返回结果
    // If at least one field was successfully fetched, return result
    if (name || symbol || decimals !== null) {
      return {
        name: name || `Token ${address.slice(0, 8)}...`,
        symbol: symbol || 'TOKEN',
        decimals: decimals ?? 18,
      }
    }

    // 如果所有字段都失败，返回 null
    // If all fields failed, return null
    console.warn(`All ERC20 function calls failed for ${address} on chainId ${chainId}. This may not be a valid ERC20 contract.`)
    return null
  } catch (error) {
    // ✅ 提供更详细的错误信息
    // Provide more detailed error information
    if (error instanceof Error) {
      const errorMessage = error.message
      const errorName = error.name
      const errorCode = (error as any)?.code

      // 检查是否是 CALL_EXCEPTION 错误
      // Check if it's a CALL_EXCEPTION error
      if (errorCode === 'CALL_EXCEPTION' || errorName === 'CALL_EXCEPTION' || errorMessage.includes('CALL_EXCEPTION')) {
        console.warn(`CALL_EXCEPTION for ${address} on chainId ${chainId}:`, {
          error: errorMessage,
          reason: (error as any)?.reason,
          code: errorCode,
          data: (error as any)?.data,
          transaction: (error as any)?.transaction,
          suggestion: 'This address may not be a valid ERC20 contract, or the contract may not implement standard ERC20 functions. Try using CoinGecko API instead.',
        })
      } else {
        console.warn(`Failed to fetch token info from chain for ${address} on chainId ${chainId}:`, {
          error: errorMessage,
          errorName,
          code: errorCode,
        })
      }
    } else {
      console.warn(`Failed to fetch token info from chain for ${address} on chainId ${chainId}:`, String(error))
    }
    return null
  }
}

/**
 * Get token info from CoinGecko
 */
async function getTokenInfoFromCoinGecko(
  chainId: number,
  address: string
): Promise<{ symbol: string; name: string; decimals: number; logoUrl?: string } | null> {
  try {
    const platformMap: Record<number, string> = {
      1: 'ethereum',
      137: 'polygon-pos',
      42161: 'arbitrum-one',
      10: 'optimistic-ethereum',
      8453: 'base',
      56: 'binance-smart-chain',
      43114: 'avalanche',
      42220: 'celo',
      81457: 'blast',
    }

    const platform = platformMap[chainId]
    if (!platform) {
      return null
    }

    const apiKey = process.env.COINGECKO_API_KEY
    const apiKeyParam = apiKey ? `?x_cg_demo_api_key=${apiKey}` : ''
    const url = `https://api.coingecko.com/api/v3/coins/${platform}/contract/${address.toLowerCase()}${apiKeyParam}`

    const response = await axios.get(url, {
      timeout: 5000,
      headers: {
        'User-Agent': 'Uniswap-Interface/1.0',
        'Accept': 'application/json',
      },
    })

    const data = response.data
    if (!data) return null

    return {
      name: data.name || '',
      symbol: data.symbol?.toUpperCase() || '',
      decimals: data.detail_platforms?.[platform]?.decimal_place || 18,
      logoUrl: data.image?.large || data.image?.small || data.image?.thumb,
    }
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      console.log('Token not found in CoinGecko')
    } else {
      console.warn(`Failed to fetch token info from CoinGecko:`, error instanceof Error ? error.message : String(error))
    }
    return null
  }
}

/**
 * Create a token entry for localTokens.json
 * @param preserveAddressCase - If true, do not lowercase address (e.g. Solana base58)
 */
function createTokenEntry(
  chain: string,
  chainId: number,
  address: string,
  symbol: string,
  name: string,
  decimals: number,
  logoUrl?: string,
  preserveAddressCase?: boolean
): any {
  const normalizedAddress = preserveAddressCase ? address : address.toLowerCase()
  const tokenId = `${chainId}:${normalizedAddress}`
  const projectId = symbol.toLowerCase().replace(/[^a-z0-9]/g, '')

  // Default logo path
  const logoURI = logoUrl || `/web/token-logos/${chainId}_${normalizedAddress}.png`

  return {
    chainId,
    address: normalizedAddress,
    symbol,
    name,
    decimals,
    standard: 'ERC20',
    logoURI,
    project: {
      id: projectId,
      name,
      safetyLevel: 'VERIFIED',
      isSpam: false,
      spamCode: null,
      description: `${name} is a cryptocurrency token on chain ${chainId}`,
      homepageUrl: null,
      twitterName: null,
      __typename: 'TokenProject',
      tokens: [
        {
          __typename: 'Token',
          id: tokenId,
          address: normalizedAddress,
          chain,
          decimals,
          name,
          standard: 'ERC20',
          symbol,
          feeData: {
            __typename: 'FeeData',
            buyFeeBps: '0',
            sellFeeBps: '0',
          },
        },
      ],
      logoURI,
    },
    id: tokenId,
    chain,
    market: {
      id: `${tokenId}:market`,
      volume: {
        value: 0,
        id: `${tokenId}:volume`,
        currency: 'USD',
        __typename: 'Amount',
      },
      price: {
        __typename: 'Amount',
        id: `${tokenId}:price`,
        value: 0,
        currency: 'USD',
      },
      priceHigh52W: {
        value: 0,
        id: `${tokenId}:priceHigh52W`,
        currency: 'USD',
        __typename: 'Amount',
      },
      priceLow52W: {
        value: 0,
        id: `${tokenId}:priceLow52W`,
        currency: 'USD',
        __typename: 'Amount',
      },
      pricePercentChange: {
        value: 0,
        id: `${tokenId}:pricePercentChange`,
        __typename: 'Amount',
      },
      totalValueLocked: {
        value: 0,
        id: `${tokenId}:totalValueLocked`,
        currency: 'USD',
        __typename: 'Amount',
      },
      volume24H: {
        value: 0,
        id: `${tokenId}:volume24H`,
        currency: 'USD',
        __typename: 'Amount',
      },
      __typename: 'TokenMarket',
      priceSource: 'SUBGRAPH_V3',
      token: {
        __typename: 'Token',
        id: tokenId,
        address: normalizedAddress,
        chain,
        decimals,
        name,
        standard: 'ERC20',
        symbol,
      },
      fullyDilutedValuation: {
        __typename: 'Amount',
        id: `${tokenId}:fullyDilutedValuation`,
        value: 0,
        currency: 'USD',
      },
      marketCap: {
        __typename: 'Amount',
        id: `${tokenId}:marketCap`,
        value: 0,
        currency: 'USD',
      },
    },
    feeData: {
      buyFeeBps: '0',
      sellFeeBps: '0',
      __typename: 'FeeData',
    },
    protectionInfo: {
      result: 'BENIGN',
      attackTypes: [],
      blockaidFees: {
        __typename: 'BlockaidFees',
        id: `blockaidFees_${tokenId}`,
        buy: '0',
        sell: '0',
        transfer: '0',
      },
    },
    isBridged: false,
  }
}

/**
 * Main function
 */
async function addTokenToLocalTokens() {
  const args = process.argv.slice(2)

  if (args.length < 2) {
    console.error('Usage: npx tsx server/src/scripts/addTokenToLocalTokens.ts <chain> <address> [symbol] [name] [decimals] [--skip-fetch]')
    console.error('Example: npx tsx server/src/scripts/addTokenToLocalTokens.ts BASE 0x96d3f37dbec31b763ac0a08ef620027b94fb023a')
    console.error('Example (skip fetch, avoid SSL errors): npx tsx server/src/scripts/addTokenToLocalTokens.ts ARBITRUM 0x85c36e4fd9c6c385ac5232fdfe71989ac8666888 USDC "USD Coin" 6 --skip-fetch')
    process.exit(1)
  }

  // ✅ 检查 --skip-fetch 选项，跳过链上获取（避免 SSL/TLS 错误）
  // Check for --skip-fetch option to skip chain fetching (avoid SSL/TLS errors)
  const skipFetch = args.includes('--skip-fetch')
  const argsWithoutFlags = args.filter(arg => arg !== '--skip-fetch')

  const [chain, address, symbolArg, nameArg, decimalsArg] = argsWithoutFlags
  const chainId = getChainIdFromChainName(chain)

  if (!chainId) {
    console.error(`Unknown or unsupported chain: ${chain}`)
    console.error(`Supported chains: ETHEREUM, POLYGON, ARBITRUM, OPTIMISM, BASE, BNB, AVALANCHE, CELO, BLAST, etc.`)
    process.exit(1)
  }

  const lowerAddress = address.toLowerCase()

  // Check if token already exists
  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.error(`File not found: ${LOCAL_TOKENS_FILE}`)
    process.exit(1)
  }

  const tokens = JSON.parse(fs.readFileSync(LOCAL_TOKENS_FILE, 'utf-8'))
  const existingToken = tokens.find(
    (t: any) => t.chainId === chainId && t.address?.toLowerCase() === lowerAddress
  )

  if (existingToken) {
    // ✅ 如果提供了 --skip-fetch 和新的参数，允许更新现有 token
    // If --skip-fetch and new parameters are provided, allow updating existing token
    if (skipFetch && (symbolArg || nameArg || decimalsArg)) {
      console.log(`\n📝 Token already exists, but new parameters provided. Updating token...`)
      console.log(`   Current: symbol="${existingToken.symbol}", name="${existingToken.name}", decimals=${existingToken.decimals}`)

      // Update existing token
      if (symbolArg) existingToken.symbol = symbolArg
      if (nameArg) existingToken.name = nameArg
      if (decimalsArg) existingToken.decimals = parseInt(decimalsArg, 10)

      // Update nested fields
      if (existingToken.project) {
        if (symbolArg) existingToken.project.id = symbolArg.toLowerCase().replace(/[^a-z0-9]/g, '')
        if (nameArg) existingToken.project.name = nameArg
        if (existingToken.project.tokens && existingToken.project.tokens[0]) {
          if (symbolArg) existingToken.project.tokens[0].symbol = symbolArg
          if (nameArg) existingToken.project.tokens[0].name = nameArg
          if (decimalsArg) existingToken.project.tokens[0].decimals = parseInt(decimalsArg, 10)
        }
      }
      if (existingToken.market && existingToken.market.token) {
        if (symbolArg) existingToken.market.token.symbol = symbolArg
        if (nameArg) existingToken.market.token.name = nameArg
        if (decimalsArg) existingToken.market.token.decimals = parseInt(decimalsArg, 10)
      }

      console.log(`   Updated: symbol="${existingToken.symbol}", name="${existingToken.name}", decimals=${existingToken.decimals}`)

      // Create backup
      console.log('Creating backup...')
      fs.writeFileSync(BACKUP_FILE, JSON.stringify(tokens, null, 2), 'utf-8')
      console.log(`Backup created: ${BACKUP_FILE}`)

      // Write updated file
      console.log('Writing updated localTokens.json...')
      fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokens, null, 2), 'utf-8')

      console.log('\n✅ Token updated successfully!')
      console.log('\nUpdated token entry:')
      console.log(JSON.stringify(existingToken, null, 2))
      process.exit(0)
    } else {
      console.log(`Token already exists in localTokens.json:`)
      console.log(JSON.stringify(existingToken, null, 2))
      console.log(`\n💡 To update this token, use:`)
      console.log(`   npx tsx server/src/scripts/updateTokenInfo.ts ${chain} ${address} --symbol <SYMBOL> --name "<NAME>" --decimals <DECIMALS>`)
      console.log(`   or provide parameters with --skip-fetch:`)
      console.log(`   npx tsx server/src/scripts/addTokenToLocalTokens.ts ${chain} ${address} <SYMBOL> "<NAME>" <DECIMALS> --skip-fetch`)
      process.exit(0)
    }
  }

  // Initialize token info with provided values or defaults
  let symbol = symbolArg || ''
  let name = nameArg || ''
  let decimals = decimalsArg ? parseInt(decimalsArg, 10) : 18
  let logoUrl: string | undefined

  if (skipFetch) {
    // ✅ 跳过链上获取，直接使用提供的参数（避免 SSL/TLS 错误）
    // Skip fetching from chain, use provided parameters directly (avoid SSL/TLS errors)
    console.log(`\n📝 Adding token to localTokens.json (skip-fetch mode, no SSL/TLS errors):`)
    console.log(`   Chain: ${chain} (chainId: ${chainId})`)
    console.log(`   Address: ${lowerAddress}`)

    if (!symbol) {
      console.warn('⚠️  No symbol provided. Using default: TOKEN')
      symbol = 'TOKEN'
    }
    if (!name) {
      console.warn('⚠️  No name provided. Using default: Unknown Token')
      name = 'Unknown Token'
    }
    if (!decimalsArg) {
      console.warn('⚠️  No decimals provided. Using default: 18')
      decimals = 18
    }

    console.log(`   Symbol: ${symbol}`)
    console.log(`   Name: ${name}`)
    console.log(`   Decimals: ${decimals}`)
  } else {
    // Try to get token info from external sources
    console.log(`Fetching token info for ${chain} (chainId: ${chainId}): ${lowerAddress}...`)

    // Try CoinGecko first
    const coinGeckoInfo = await getTokenInfoFromCoinGecko(chainId, lowerAddress)
    if (coinGeckoInfo) {
      console.log(`✅ Found in CoinGecko: ${coinGeckoInfo.symbol} - ${coinGeckoInfo.name}`)
      symbol = symbol || coinGeckoInfo.symbol
      name = name || coinGeckoInfo.name
      decimals = coinGeckoInfo.decimals
      logoUrl = coinGeckoInfo.logoUrl
    } else {
      // Try blockchain
      const chainInfo = await getTokenInfoFromChain(chainId, lowerAddress)
      if (chainInfo) {
        console.log(`✅ Found on chain: ${chainInfo.symbol} - ${chainInfo.name}`)
        symbol = symbol || chainInfo.symbol
        name = name || chainInfo.name
        decimals = chainInfo.decimals
      } else {
        // Use provided values or defaults
        if (!symbol) {
          console.warn('⚠️  Could not fetch token info. Using defaults.')
          symbol = 'TOKEN'
          name = name || 'Unknown Token'
        }
      }
    }
  }

  // Create token entry
  const tokenEntry = createTokenEntry(chain.toUpperCase(), chainId, lowerAddress, symbol, name, decimals, logoUrl)

  // Create backup
  console.log('Creating backup...')
  fs.writeFileSync(BACKUP_FILE, JSON.stringify(tokens, null, 2), 'utf-8')
  console.log(`Backup created: ${BACKUP_FILE}`)

  // Add token to array
  tokens.push(tokenEntry)

  // Write updated file
  console.log('Writing updated localTokens.json...')
  fs.writeFileSync(LOCAL_TOKENS_FILE, JSON.stringify(tokens, null, 2), 'utf-8')

  console.log('\n✅ Token added successfully!')
  console.log('\nToken entry:')
  console.log(JSON.stringify(tokenEntry, null, 2))
  console.log(`\nTotal tokens in file: ${tokens.length}`)
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('addTokenToLocalTokens.ts') ||
    process.argv[1]?.endsWith('addTokenToLocalTokens.js')) {
  addTokenToLocalTokens().catch((error) => {
    console.error('Error:', error)
    process.exit(1)
  })
}

export {
  addTokenToLocalTokens,
  createTokenEntry,
  getTokenInfoFromCoinGecko,
  getTokenInfoFromChain
}

