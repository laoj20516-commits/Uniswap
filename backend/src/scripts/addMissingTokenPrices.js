/**
 * Script to add missing token price data to localTokens.json
 *
 * Fetches REAL market prices only: CoinGecko (when enabled) > Subgraph > Pool explicit price.
 * Rejects pool_calculated_* (estimated from TVL/supply) to avoid wrong data.
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import dotenv from 'dotenv'
import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'
import { ApolloClient, InMemoryCache, createHttpLink } from '@apollo/client/core/index.js'

// Load .env so ENABLE_COINGECKO_PRICE_API etc. are available when run via `yarn add:missing-token-prices`
const cwd = process.cwd()
dotenv.config({ path: path.resolve(cwd, '.env.defaults'), override: false })
dotenv.config({ path: path.resolve(cwd, '.env'), override: false })

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_TOKENS_PATH = path.resolve(__dirname, '../web/localTokens.json')
const MISSING_PRICE_TOKENS_PATH = path.resolve(__dirname, '../web/missingPriceTokens.json')

// Subgraph URLs for different chains (aligned with server/src/config/graphql.ts)
const SUBGRAPH_URLS = {
  ETHEREUM: process.env.ETHEREUM_SUBGRAPH_URL ||
            process.env.UNISWAP_V3_SUBGRAPH_URL ||
            (process.env.THEGRAPH_API_KEY
              ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/Ei5typKWPepPSgqkaKf3p5bPhgJesnu1RuRpytc2JN1L`
              : 'https://gateway.thegraph.com/api/subgraphs/id/Ei5typKWPepPSgqkaKf3p5bPhgJesnu1RuRpytc2JN1L'),
  POLYGON: process.env.POLYGON_SUBGRAPH_URL ||
           (process.env.THEGRAPH_API_KEY
             ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/name/ianlapham/uniswap-v3-polygon`
             : 'https://api.thegraph.com/subgraphs/name/ianlapham/uniswap-v3-polygon'),
  ARBITRUM: process.env.ARBITRUM_SUBGRAPH_URL ||
            (process.env.THEGRAPH_API_KEY
              ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/name/ianlapham/uniswap-arbitrum-one`
              : 'https://api.thegraph.com/subgraphs/name/ianlapham/uniswap-arbitrum-one'),
  BASE: process.env.BASE_SUBGRAPH_URL ||
        (process.env.THEGRAPH_API_KEY
          ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/name/uniswap/base`
          : 'https://api.thegraph.com/subgraphs/name/uniswap/base'),
  OPTIMISM: process.env.OPTIMISM_SUBGRAPH_URL ||
            (process.env.THEGRAPH_API_KEY
              ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/name/ianlapham/optimism-post-regenesis`
              : 'https://api.thegraph.com/subgraphs/name/ianlapham/optimism-post-regenesis'),
}

// Only accept REAL price sources (no pool_calculated_* estimates)
const REAL_PRICE_SOURCES = new Set(['coingecko', 'subgraph', 'pool_data'])

function isRealPriceSource(source) {
  return source && REAL_PRICE_SOURCES.has(String(source))
}

// Price sanity: reject obviously wrong values
const MIN_VALID_PRICE = 1e-15
const MAX_VALID_PRICE = 1e7

function isPriceSane(price) {
  if (price == null || typeof price !== 'number' || !Number.isFinite(price)) return false
  if (price <= 0) return false
  if (price < MIN_VALID_PRICE || price > MAX_VALID_PRICE) return false
  return true
}

// CoinGecko: chain name -> platform id (for contract address) and native coin id
const COINGECKO_PLATFORM = {
  ETHEREUM: 'ethereum',
  POLYGON: 'polygon-pos',
  ARBITRUM: 'arbitrum-one',
  BASE: 'base',
  OPTIMISM: 'optimistic-ethereum',
  BNB: 'binance-smart-chain',
  AVALANCHE: 'avalanche',
  CELO: 'celo',
  ZKSYNC: 'zksync',
  UNICHAIN: 'ethereum',
  SONEIUM: 'ethereum',
  WORLDCHAIN: 'ethereum',
  SOLANA: 'solana',
}
const COINGECKO_NATIVE_ID = {
  ETHEREUM: 'ethereum',
  POLYGON: 'matic-network',
  ARBITRUM: 'ethereum',
  OPTIMISM: 'ethereum',
  BASE: 'ethereum',
  BNB: 'binancecoin',
  AVALANCHE: 'avalanche-2',
  CELO: 'celo',
  UNICHAIN: 'ethereum',
  SONEIUM: 'ethereum',
  WORLDCHAIN: 'ethereum',
  SOLANA: 'solana',
}

// Addresses that mean "native token" (no contract) for CoinGecko native-coin API
const NATIVE_TOKEN_ADDRESSES = new Set([
  DEFAULT_NATIVE_ADDRESS,
  '0x0000000000000000000000000000000000000000',
])

function isNativeTokenAddress(addr) {
  return addr && NATIVE_TOKEN_ADDRESSES.has(addr.toLowerCase())
}

/**
 * Fetch REAL market price from CoinGecko API (when ENABLE_COINGECKO_PRICE_API=true)
 */
async function fetchPriceFromCoinGecko(chain, tokenAddress) {
  if (process.env.ENABLE_COINGECKO_PRICE_API !== 'true') return null
  const lower = (tokenAddress || '').toLowerCase()
  const platform = COINGECKO_PLATFORM[chain]
  if (!platform) return null
  const apiKey = process.env.COINGECKO_API_KEY
  const apiKeyParam = apiKey ? `?x_cg_demo_api_key=${apiKey}` : ''
  let url
  if (isNativeTokenAddress(lower)) {
    const nativeId = COINGECKO_NATIVE_ID[chain] || 'ethereum'
    url = `https://api.coingecko.com/api/v3/coins/${nativeId}${apiKeyParam}`
  } else {
    url = `https://api.coingecko.com/api/v3/coins/${platform}/contract/${lower}${apiKeyParam}`
  }
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Uniswap-Interface/1.0' },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return null
    const data = await res.json()
    const price = data?.market_data?.current_price?.usd
    if (price == null || typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null
    return {
      price,
      symbol: data?.symbol?.toUpperCase() || undefined,
      name: data?.name || undefined,
      decimals: data?.detail_platform?.[platform]?.decimal_place ?? 18,
      source: 'coingecko',
    }
  } catch (e) {
    return null
  }
}

// GraphQL query to get token price from subgraph
const GET_TOKEN_PRICE_QUERY = `
  query GetTokenPrice($tokenId: ID!) {
    token(id: $tokenId) {
      id
      symbol
      name
      decimals
      priceUSD
    }
    tokenDayDatas(
      first: 1
      orderBy: date
      orderDirection: desc
      where: { token: $tokenId }
    ) {
      priceUSD
      date
    }
  }
`

// Fallback: tokens to process when missingPriceTokens.json is not present
const MISSING_PRICE_TOKENS_FALLBACK = [
  { chain: 'OPTIMISM', chainId: 10, address: '0x72e5390edb7727e3d4e3436451dadaff675dbcc0' },
  { chain: 'OPTIMISM', chainId: 10, address: '0xec4a1c7a4e9fdc7cc621b548a931c92bc08a679a' },
  { chain: 'OPTIMISM', chainId: 10, address: '0xaaee1a9723aadb7afa2810263653a34ba2c21c7a' },
  { chain: 'OPTIMISM', chainId: 10, address: '0x8d52061af43c52204c717d0610ea8f52f955ce0b' },
]

/**
 * Load token list from missingPriceTokens.json (payload.tokens).
 * Run `yarn list:tokens-without-price --save` to generate that file.
 */
function loadTokensFromMissingPriceFile() {
  try {
    if (!fs.existsSync(MISSING_PRICE_TOKENS_PATH)) {
      return null
    }
    const raw = fs.readFileSync(MISSING_PRICE_TOKENS_PATH, 'utf-8')
    const payload = JSON.parse(raw)
    const tokens = payload?.tokens
    if (!Array.isArray(tokens) || tokens.length === 0) {
      return null
    }
    return tokens
  } catch (e) {
    console.warn('Could not read missingPriceTokens.json:', e.message)
    return null
  }
}

/**
 * Create Apollo Client for a chain
 */
function createChainClient(subgraphUrl) {
  const httpLink = createHttpLink({
    uri: subgraphUrl,
    fetch: fetch,
  })

  return new ApolloClient({
    link: httpLink,
    cache: new InMemoryCache(),
    defaultOptions: {
      query: {
        fetchPolicy: 'network-only',
        errorPolicy: 'all',
      },
    },
  })
}

/**
 * Extract token price from local pools data
 * If token is in a pool, we can derive price from pool data
 * For V2 pools without explicit price, calculate from TVL and supply
 */
function extractPriceFromPools(chainId, tokenAddress) {
  try {
    const poolsPath = path.resolve(__dirname, '../web/localPools.json')
    const poolsContent = fs.readFileSync(poolsPath, 'utf-8')
    const pools = JSON.parse(poolsContent)

    if (!Array.isArray(pools)) {
      return null
    }

    const lowerAddress = tokenAddress.toLowerCase()

    // Find pools containing this token
    for (const pool of pools) {
      const poolChainId = pool.chainId
      if (poolChainId !== chainId) continue

      const token0Address = pool.token0?.address?.toLowerCase()
      const token1Address = pool.token1?.address?.toLowerCase()
      const token0Price = pool.token0Price
      const token1Price = pool.token1Price

      // Priority 1: Use explicit price if available (V3 pools usually have this)
      if (token0Address === lowerAddress && token0Price) {
        const price = typeof token0Price === 'string' ? parseFloat(token0Price) : token0Price
        if (!isNaN(price) && isFinite(price) && price > 0) {
          return {
            price,
            symbol: pool.token0?.symbol,
            name: pool.token0?.name,
            decimals: typeof pool.token0?.decimals === 'string' ? parseInt(pool.token0.decimals, 10) : (pool.token0?.decimals || 18),
            source: 'pool_data'
          }
        }
      }

      if (token1Address === lowerAddress && token1Price) {
        const price = typeof token1Price === 'string' ? parseFloat(token1Price) : token1Price
        if (!isNaN(price) && isFinite(price) && price > 0) {
          return {
            price,
            symbol: pool.token1?.symbol,
            name: pool.token1?.name,
            decimals: typeof pool.token1?.decimals === 'string' ? parseInt(pool.token1.decimals, 10) : (pool.token1?.decimals || 18),
            source: 'pool_data'
          }
        }
      }

      // Priority 2: Calculate price from pool TVL and supply (for V2 pools without explicit price)
      const tvlUSD = typeof pool.totalValueLockedUSD === 'object' ? pool.totalValueLockedUSD.value : pool.totalValueLockedUSD
      const token0Supply = parseFloat(pool.token0Supply || '0')
      const token1Supply = parseFloat(pool.token1Supply || '0')

      if (!tvlUSD || tvlUSD <= 0 || (!token0Supply && !token1Supply)) {
        continue
      }

      // Check if paired with known tokens (USDC, USDT, WETH)
      const isUSDC = token0Address === '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' ||
                     token1Address === '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
      const isUSDT = token0Address === '0xdac17f958d2ee523a2206206994597c13d831ec7' ||
                     token1Address === '0xdac17f958d2ee523a2206206994597c13d831ec7'
      const isWETH = token0Address === '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' ||
                     token1Address === '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'

      // For stablecoin pairs: Price = (TVL / 2) / tokenSupply
      if (token0Address === lowerAddress && (isUSDC || isUSDT) && token0Supply > 0) {
        const estimatedPrice = (tvlUSD / 2) / token0Supply
        if (!isNaN(estimatedPrice) && isFinite(estimatedPrice) && estimatedPrice > 0 && estimatedPrice < 1e10) {
          return {
            price: estimatedPrice,
            symbol: pool.token0?.symbol,
            name: pool.token0?.name,
            decimals: typeof pool.token0?.decimals === 'string' ? parseInt(pool.token0.decimals, 10) : (pool.token0?.decimals || 18),
            source: 'pool_calculated'
          }
        }
      }

      if (token1Address === lowerAddress && (isUSDC || isUSDT) && token1Supply > 0) {
        const estimatedPrice = (tvlUSD / 2) / token1Supply
        if (!isNaN(estimatedPrice) && isFinite(estimatedPrice) && estimatedPrice > 0 && estimatedPrice < 1e10) {
          return {
            price: estimatedPrice,
            symbol: pool.token1?.symbol,
            name: pool.token1?.name,
            decimals: typeof pool.token1?.decimals === 'string' ? parseInt(pool.token1.decimals, 10) : (pool.token1?.decimals || 18),
            source: 'pool_calculated'
          }
        }
      }

      // For WETH pairs: Price = (WETH supply * WETH price) / token supply
      // WETH price ≈ $3000 (approximate)
      const wethPrice = 3000
      if (token0Address === lowerAddress && isWETH && token0Supply > 0 && token1Supply > 0) {
        const estimatedPrice = (token1Supply * wethPrice) / token0Supply
        if (!isNaN(estimatedPrice) && isFinite(estimatedPrice) && estimatedPrice > 0 && estimatedPrice < 1e10) {
          return {
            price: estimatedPrice,
            symbol: pool.token0?.symbol,
            name: pool.token0?.name,
            decimals: typeof pool.token0?.decimals === 'string' ? parseInt(pool.token0.decimals, 10) : (pool.token0?.decimals || 18),
            source: 'pool_calculated_weth'
          }
        }
      }

      if (token1Address === lowerAddress && isWETH && token0Supply > 0 && token1Supply > 0) {
        const estimatedPrice = (token0Supply * wethPrice) / token1Supply
        if (!isNaN(estimatedPrice) && isFinite(estimatedPrice) && estimatedPrice > 0 && estimatedPrice < 1e10) {
          return {
            price: estimatedPrice,
            symbol: pool.token1?.symbol,
            name: pool.token1?.name,
            decimals: typeof pool.token1?.decimals === 'string' ? parseInt(pool.token1.decimals, 10) : (pool.token1?.decimals || 18),
            source: 'pool_calculated_weth'
          }
        }
      }

      // For token/token pairs: Calculate from TVL and supply ratio
      // Price = (TVL * tokenSupplyRatio) / tokenSupply
      // Where tokenSupplyRatio = tokenSupply / (token0Supply + token1Supply)
      if (token0Address === lowerAddress && token0Supply > 0 && token1Supply > 0) {
        // Calculate price based on TVL and supply ratio
        // Assuming equal value: token0Value = token1Value = TVL / 2
        // token0Price = (TVL / 2) / token0Supply
        const estimatedPrice = (tvlUSD / 2) / token0Supply
        if (!isNaN(estimatedPrice) && isFinite(estimatedPrice) && estimatedPrice > 0 && estimatedPrice < 1e10) {
          return {
            price: estimatedPrice,
            symbol: pool.token0?.symbol,
            name: pool.token0?.name,
            decimals: typeof pool.token0?.decimals === 'string' ? parseInt(pool.token0.decimals, 10) : (pool.token0?.decimals || 18),
            source: 'pool_calculated_generic'
          }
        }
      }

      if (token1Address === lowerAddress && token0Supply > 0 && token1Supply > 0) {
        const estimatedPrice = (tvlUSD / 2) / token1Supply
        if (!isNaN(estimatedPrice) && isFinite(estimatedPrice) && estimatedPrice > 0 && estimatedPrice < 1e10) {
          return {
            price: estimatedPrice,
            symbol: pool.token1?.symbol,
            name: pool.token1?.name,
            decimals: typeof pool.token1?.decimals === 'string' ? parseInt(pool.token1.decimals, 10) : (pool.token1?.decimals || 18),
            source: 'pool_calculated_generic'
          }
        }
      }
    }

    return null
  } catch (error) {
    console.error(`Error extracting price from pools for ${chainId}:${tokenAddress}:`, error.message)
    return null
  }
}

/**
 * Fetch token price from subgraph (fallback)
 */
async function fetchTokenPriceFromSubgraph(chain, tokenAddress) {
  try {
    const subgraphUrl = SUBGRAPH_URLS[chain]
    if (!subgraphUrl) {
      return null
    }

    const client = createChainClient(subgraphUrl)
    const lowerAddress = tokenAddress.toLowerCase()
    const tokenId = lowerAddress

    const result = await client.query({
      query: GET_TOKEN_PRICE_QUERY,
      variables: { tokenId },
    })

    const token = result.data?.token
    const tokenDayData = result.data?.tokenDayDatas?.[0]

    // Priority: tokenDayData.priceUSD > token.priceUSD
    const priceUSD = tokenDayData?.priceUSD || token?.priceUSD

    if (priceUSD) {
      const price = parseFloat(priceUSD.toString())
      if (!isNaN(price) && isFinite(price) && price > 0) {
        return {
          price,
          symbol: token?.symbol,
          name: token?.name,
          decimals: token?.decimals,
          source: 'subgraph'
        }
      }
    }

    return null
  } catch (error) {
    // Don't log error here, will try pool data fallback
    return null
  }
}

/**
 * Update token in localTokens.json with price data
 */
function updateTokenPrice(localTokens, chainId, address, priceData) {
  const lowerAddress = address.toLowerCase()
  let updated = false

  for (let i = 0; i < localTokens.length; i++) {
    const token = localTokens[i]
    const tokenChainId = token.chainId || (token.chain ? getChainIdFromChain(token.chain) : null)
    const tokenAddress = token.address?.toLowerCase()

    // Match by chainId and address
    if (tokenChainId === chainId && tokenAddress === lowerAddress) {
      // Update price data
      if (!token.market) {
        token.market = {}
      }
      if (!token.market.price) {
        token.market.price = {
          __typename: 'Amount',
          id: `${chainId}:${lowerAddress}:price`,
          value: priceData.price,
          currency: 'USD',
        }
      } else {
        token.market.price.value = priceData.price
      }

      // Also update root level price for backward compatibility
      token.price = priceData.price

      // Update symbol/name/decimals if missing
      if (priceData.symbol && !token.symbol) {
        token.symbol = priceData.symbol
      }
      if (priceData.name && !token.name) {
        token.name = priceData.name
      }
      if (priceData.decimals !== undefined && !token.decimals) {
        token.decimals = priceData.decimals
      }

      updated = true
      console.log(`  ✓ Updated ${token.symbol || address} (${chainId}:${address}) with price: $${priceData.price}`)
      break
    }

    // Also check tokenId format: "chainId:address"
    if (token.id && typeof token.id === 'string') {
      const [idChainId, idAddress] = token.id.split(':')
      if (idChainId && idAddress) {
        const parsedChainId = parseInt(idChainId, 10)
        if (parsedChainId === chainId && idAddress.toLowerCase() === lowerAddress) {
          // Update price data
          if (!token.market) {
            token.market = {}
          }
          if (!token.market.price) {
            token.market.price = {
              __typename: 'Amount',
              id: `${chainId}:${lowerAddress}:price`,
              value: priceData.price,
              currency: 'USD',
            }
          } else {
            token.market.price.value = priceData.price
          }

          token.price = priceData.price

          if (priceData.symbol && !token.symbol) {
            token.symbol = priceData.symbol
          }
          if (priceData.name && !token.name) {
            token.name = priceData.name
          }
          if (priceData.decimals !== undefined && !token.decimals) {
            token.decimals = priceData.decimals
          }

          updated = true
          console.log(`  ✓ Updated ${token.symbol || address} (${chainId}:${address}) with price: $${priceData.price}`)
          break
        }
      }
    }
  }

  return updated
}

/**
 * Add new token if it doesn't exist
 */
function addNewToken(localTokens, chain, chainId, address, priceData) {
  const lowerAddress = address.toLowerCase()
  const tokenId = `${chainId}:${lowerAddress}`

  const newToken = {
    chainId,
    chain,
    address: lowerAddress,
    id: tokenId,
    symbol: priceData.symbol || 'UNKNOWN',
    name: priceData.name || 'Unknown Token',
    decimals: priceData.decimals || 18,
    standard: 'ERC20',
    price: priceData.price,
    market: {
      id: `${tokenId}:market`,
      price: {
        __typename: 'Amount',
        id: `${tokenId}:price`,
        value: priceData.price,
        currency: 'USD',
      },
      __typename: 'TokenMarket',
      priceSource: 'SUBGRAPH',
      token: {
        __typename: 'Token',
        id: tokenId,
        address: lowerAddress,
        chain,
        decimals: priceData.decimals || 18,
        name: priceData.name || 'Unknown Token',
        symbol: priceData.symbol || 'UNKNOWN',
        standard: 'ERC20',
      },
    },
  }

  localTokens.push(newToken)
  console.log(`  ✓ Added new token ${priceData.symbol || address} (${chainId}:${address}) with price: $${priceData.price}`)
}

/**
 * Get chainId from chain name (simple mapping)
 */
function getChainIdFromChain(chain) {
  const mapping = {
    OPTIMISM: 10,
    ETHEREUM: 1,
    POLYGON: 137,
    ARBITRUM: 42161,
    BASE: 8453,
    BNB: 56,
    AVALANCHE: 43114,
    CELO: 42220,
    BLAST: 81457,
    ZORA: 7777777,
    ZKSYNC: 324,
    UNICHAIN: 130,
    SONEIUM: 1946,
    WORLDCHAIN: 480,
  }
  return mapping[chain] || null
}

/**
 * Main function to add missing token prices
 */
async function addMissingTokenPrices() {
  try {
    // Read existing tokens
    const fileContent = fs.readFileSync(LOCAL_TOKENS_PATH, 'utf-8')
    const localTokens = JSON.parse(fileContent)

    if (!Array.isArray(localTokens)) {
      throw new Error('localTokens.json is not an array')
    }

    const loadedList = loadTokensFromMissingPriceFile() ?? MISSING_PRICE_TOKENS_FALLBACK
    const fromFile = loadedList !== MISSING_PRICE_TOKENS_FALLBACK
    // Deduplicate by chainId+address to avoid processing and double-logging the same token
    const seen = new Set()
    const tokensToProcess = loadedList.filter((t) => {
      const key = `${t.chainId}:${(t.address || '').toLowerCase()}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    console.log(`Loaded ${localTokens.length} tokens from localTokens.json`)
    console.log(`Token list: ${fromFile ? 'missingPriceTokens.json (payload.tokens)' : 'fallback (missingPriceTokens.json not found)'}`)
    console.log(`\nFetching prices for ${tokensToProcess.length} tokens (deduplicated)...\n`)

    let updatedCount = 0
    let addedCount = 0
    let failedCount = 0
    let rejectedCount = 0

    const useCoinGecko = process.env.ENABLE_COINGECKO_PRICE_API === 'true'
    if (useCoinGecko) {
      console.log('Using REAL prices: CoinGecko (primary) → Subgraph → Pool explicit price only.\n')
    } else {
      console.log('Using: Subgraph → Pool explicit price only (set ENABLE_COINGECKO_PRICE_API=true for CoinGecko).\n')
    }

    for (const tokenInfo of tokensToProcess) {
      const { chain, chainId, address } = tokenInfo
      console.log(`Fetching price for ${chain} (${chainId}):${address}...`)

      let priceData = null

      // 1. REAL: CoinGecko (market price) when enabled
      if (useCoinGecko) {
        priceData = await fetchPriceFromCoinGecko(chain, address)
        if (priceData) console.log(`  Got price from CoinGecko: $${priceData.price}`)
      }

      // 2. REAL: Subgraph (Uniswap priceUSD)
      if (!priceData || !priceData.price) {
        if (useCoinGecko) console.log(`  No CoinGecko, trying subgraph...`)
        priceData = await fetchTokenPriceFromSubgraph(chain, address)
      }

      // 3. REAL only: Pool explicit price (token0Price/token1Price); reject pool_calculated_*
      if (!priceData || !priceData.price) {
        const poolResult = extractPriceFromPools(chainId, address)
        if (poolResult && poolResult.price != null && isRealPriceSource(poolResult.source)) {
          priceData = poolResult
        }
        // If pool returned pool_calculated_* we ignore it (not real market price)
      }

      if (priceData && priceData.price !== undefined && priceData.price !== null) {
        if (!isRealPriceSource(priceData.source)) {
          console.log(`  ✗ Rejected: source "${priceData.source}" is not a real price (only coingecko/subgraph/pool_data accepted)`)
          rejectedCount++
        } else if (!isPriceSane(priceData.price)) {
          console.log(`  ✗ Rejected: price $${priceData.price} out of sane range [${MIN_VALID_PRICE}, ${MAX_VALID_PRICE}] (source: ${priceData.source})`)
          rejectedCount++
        } else {
          console.log(`  ✓ Found REAL price: $${priceData.price} (source: ${priceData.source})`)
          const updated = updateTokenPrice(localTokens, chainId, address, priceData)
          if (updated) {
            updatedCount++
          } else {
            addNewToken(localTokens, chain, chainId, address, priceData)
            addedCount++
          }
          await new Promise(resolve => setTimeout(resolve, 500))
        }
      } else {
        console.log(`  ✗ Failed to fetch price for ${address}`)
        failedCount++
      }
    }

    // Write back to file
    fs.writeFileSync(LOCAL_TOKENS_PATH, JSON.stringify(localTokens, null, 2), 'utf-8')

    console.log(`\n✅ Successfully updated localTokens.json:`)
    console.log(`  - Updated: ${updatedCount} tokens`)
    console.log(`  - Added: ${addedCount} tokens`)
    console.log(`  - Failed (no price): ${failedCount} tokens`)
    if (rejectedCount > 0) {
      console.log(`  - Rejected (price out of range): ${rejectedCount} tokens`)
    }
    console.log(`  - Total tokens in file: ${localTokens.length}`)
  } catch (error) {
    console.error('Error adding missing token prices:', error)
    throw error
  }
}

// Run the script
addMissingTokenPrices()

