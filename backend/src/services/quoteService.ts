/**
 * Quote Service（路由/报价）
 *
 * Implements quote logic for Unified Routing API.
 * Fetches pool data from subgraph and calculates routes and prices.
 *
 * 与 convert（Data API）区分：
 * - 本模块：swap 报价（tokenIn/tokenOut/amount/chainId、CLASSIC/DUTCH/BRIDGE 等），走池子与 Router。
 * - convert：货币换算（derivedETH + bundle），见 graphql/services/convertDataApiService.ts 与 QueryResolver.convert，不查池、不走 Router。
 * 报价请求必须带 tokenInChainId/tokenOutChainId，无「无 chain 默认链 1」语义；convert 的默认链与缓存策略在 convertDataApiService 与 CacheKeyBuilder.convert 中实现。
 *
 * 报价中的 USD 估价锚定 derivedETH：当需要输出代币 USD 价（如 gas 成本以输出代币/USD 计价）时，与 convert 一致，
 * 优先用池子 token.priceUSD（若已有），否则回退到 currencyService.getPriceInUsdFromChainAndAddress（derivedETH 语义：native=1*ethPriceUSD，token=priceUSD）。
 *
 * ## Trading API Quote 数据流（确保一致）
 * 1. 入口：routes/tradingApi/index.ts — 解析 tokenIn/tokenOut（支持 0x0000、DEFAULT_NATIVE_ADDRESS、NATIVE、ETH 等），
 *    识别原生/包装原生后构造 quoteServiceRequest（原样传 requestBody.tokenIn/tokenOut），调用 generateQuote。
 * 2. 本模块 quoteService.ts — resolveCurrencyForPoolLookup(tokenIn, tokenOut) → tokenInForPools/tokenOutForPools（原生→WETH 仅用于查池）；
 *    getTokenInfo(tokenIn/tokenOut) 用 quoteService.blockchain（原生时返回链原生 symbol/name/decimals）；
 *    buildRouteAndQuote 使用请求的 tokenIn/tokenOut 作为输出中的地址（响应保持 0x0000 等 Trading API 约定）。
 * 3. quoteService.addresses.ts — 链地址（WETH、Permit2、Reactor）；quoteService.routeUtils.ts — 路由构建与缓存键（normalizeTokenForCacheKey）；
 *    quoteService.orderUtils.ts — 订单编码（WRAP/UNWRAP 用 WETH 与 DEFAULT_NATIVE_ADDRESS）；quoteService.calculations.ts — 池内 native/WETH 等价。
 * 4. 响应校验：utils/validateTradingApiResponse.ts — QuoteResponseSchema 校验顶层；地址格式由 AddressSchema/isValidAddressFormat 接受 0x0000 与原生符号。
 *
 * ## 命名约定（与 DATA_FLOW.md 一致）
 * - 对外 API：Quote 请求/响应/路由只暴露 tokenIn/tokenOut（或 input.token / output.token）。
 * - 内部：池结构为 token0/token1；方向相关逻辑用 tokenIn/tokenOut；从池取某代币价格时通过 getTokenPriceUSDFromV3Pool(pool, tokenAddress) 做映射。
 */

import { logger } from '../utils/logger.js'
import { BigNumber } from '@ethersproject/bignumber'
import { formatUnits } from '@ethersproject/units'
import { getCurrentTimestamp, formatInterval } from './time-helpers/index.js'
import { generateRequestId } from './hash-helpers.js'
import { safeToNumber } from './math-helpers/index.js'
import { getPoolsFromLocalData } from '../graphql/services/poolService.js'
import { fetchPoolsFromSubgraph } from '../graphql/services/poolService.subgraph.js'
import { getPriceInUsdFromChainAndAddress } from '../graphql/services/currencyService.js'
import { UNKNOWN_TOKEN_SYMBOL } from '../graphql/utils/validation.js'
import { resolveCurrencyForPoolLookup, mapPoolIdsToRequestCurrencies } from './currencyForPools.js'
import { refreshPoolsStateFromChain } from './quoteService.livePoolState.js'

/**
 * 获取报价用池子数据：可选优先使用子图（生产环境实时价格），否则使用本地静态数据。
 * 当 QUOTE_USE_SUBGRAPH_FIRST=true 时先请求子图，有结果则用；失败或为空则回退到本地。
 */
async function getPoolsForQuote(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): Promise<Awaited<ReturnType<typeof getPoolsFromLocalData>>> {
  if (process.env.QUOTE_USE_SUBGRAPH_FIRST === 'true') {
    try {
      const result = await fetchPoolsFromSubgraph(chainId, tokenIn, tokenOut)
      if (result.v3Pools.length > 0 || result.v2Pools.length > 0) {
        logger.debug('quoteService', 'getPoolsForQuote', 'Using subgraph (live) pools for quote', {
          chainId,
          tokenIn: tokenIn.toLowerCase(),
          tokenOut: tokenOut.toLowerCase(),
          v3PoolsCount: result.v3Pools.length,
          v2PoolsCount: result.v2Pools.length,
        })
        return result
      }
    } catch (err) {
      logger.debug('quoteService', 'getPoolsForQuote', 'Subgraph failed or empty, falling back to local pools', {
        chainId,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
  return getPoolsFromLocalData(chainId, tokenIn, tokenOut)
}

/**
 * 从 V3 池子结构中按「代币地址」取出该代币的 priceUSD。
 * 池子使用 token0/token1（合约顺序）；此处按 tokenAddress 映射到方向无关的 price。
 * 仅内部使用，不暴露 token0/token1 到 Quote API。
 */
function getTokenPriceUSDFromV3Pool(
  pool: { token0: { id: string; priceUSD?: string }; token1: { id: string; priceUSD?: string } },
  tokenAddress: string
): string | undefined {
  const lower = tokenAddress.toLowerCase()
  if (pool.token1.id.toLowerCase() === lower) return pool.token1.priceUSD
  if (pool.token0.id.toLowerCase() === lower) return pool.token0.priceUSD
  return undefined
}

// 导入计算函数
import {
  calculateGasCostInOutputToken,
  computeMidPriceFormatted,
} from './quoteService.calculations.js'

// 导入区块链工具函数（含 derivedETH 锚定的价格获取）
import {
  getCurrentBlockNumber,
  estimateGasUsage,
  getBridgeGasEstimate,
  getGasPrice,
  getTokenInfo,
  getTokenPriceUSDForQuote,
} from './quoteService.blockchain.js'

// 导入链地址配置
import {
  getChainAddresses,
  getChainAddressesV2,
  getChainAddressesV3,
  isDutchV3Enabled,
  getWrappedNativeAddress,
} from './quoteService.addresses.js'

// 导入订单生成工具
import {
  generateDutchV1Quote,
  generateDutchV2Quote,
  generateDutchV3Quote,
  generatePriorityQuote,
  generateBridgeQuote,
  generateLimitOrderQuote,
  generateWrapUnwrapQuote,
  generateQuoteId,
} from './quoteService.orderUtils.js'

// 导入路由工具
import {
  buildRouteAndQuote,
  generateRouteString,
} from './quoteService.routeUtils.js'

// 导入类型定义
import type {
  QuoteRequest,
  ClassicQuoteData,
  BridgeQuoteData,
  WrapUnwrapQuoteData,
  LimitOrderQuoteData,
  URAQuoteResponse,
  V3PoolInRoute,
  V2PoolInRoute,
  RoutingType,
  UniswapXv3Config,
} from './quoteService.types.js'
import { getChainFromChainId, NATIVE_ADDRESS_FOR_TRADING_API, UNCONNECTED_ADDRESS } from '../constants/chainAddresses.js'
import { encodeUniversalRouterFromClassicQuote } from './universalRouterEncodeService.js'
import { encodeSwapRouter02FromClassicQuote } from './swapRouterEncodeService.js'
import { getSwapRouteFromClassicQuote, mapSwapRouteToClassicQuoteFields } from './alphaRouterQuoteService.js'
// ============================================================================
// 常量定义
// ============================================================================

/**
 * 支持的路由类型列表
 * 注意：使用 'DUTCH_LIMIT' 而不是 'DUTCH_V1' 以匹配前端期望 (URAQuoteType.DUTCH_V1 = 'DUTCH_LIMIT')
 */
const SUPPORTED_ROUTING_TYPES: readonly RoutingType[] = [
  'CLASSIC',
  'DUTCH_LIMIT',
  'DUTCH_V2',
  'DUTCH_V3',
  'PRIORITY',
  'BRIDGE',
  'LIMIT_ORDER',
  'WRAP',
  'UNWRAP',
] as const

/**
 * 生成报价（主函数）
 * 根据请求的路由类型（CLASSIC, DUTCH_LIMIT, DUTCH_V2, DUTCH_V3, PRIORITY）生成相应的报价
 * 注意：DUTCH_LIMIT 对应前端的 URAQuoteType.DUTCH_V1
 */
export async function generateQuote(request: QuoteRequest): Promise<URAQuoteResponse> {
  const startTime = getCurrentTimestamp()
  const requestId = generateRequestId('req') // 使用统一的请求ID生成函数

  try {
    const {
      tokenIn,
      tokenInChainId,
      tokenOut,
      tokenOutChainId,
      amount,
      type,
      configs,
    } = request

    // 输入验证
    if (!tokenIn || !tokenOut || !amount) {
      throw new Error('Missing required parameters: tokenIn, tokenOut, and amount are required')
    }

    if (BigNumber.from(amount).lte(0)) {
      throw new Error('Amount must be greater than 0')
    }

    if (!type || (type !== 'EXACT_INPUT' && type !== 'EXACT_OUTPUT')) {
      throw new Error('Invalid trade type. Must be EXACT_INPUT or EXACT_OUTPUT')
    }

    const isExactInput = type === 'EXACT_INPUT'

    // 处理路由配置（根据 configs 选择路由类型）
    // 支持的路由类型：CLASSIC, DUTCH_LIMIT, DUTCH_V2, DUTCH_V3, PRIORITY, BRIDGE, LIMIT_ORDER, WRAP, UNWRAP
    // 注意：DUTCH_LIMIT 对应前端的 URAQuoteType.DUTCH_V1
    const routingType: RoutingType = configs && configs.length > 0 ? (configs[0].routingType as RoutingType) : 'CLASSIC'

    // 记录路由配置信息（用于调试和未来扩展）
    if (configs && configs.length > 0) {
      logger.debug('quoteService', 'generateQuote', 'Routing configs received', {
        configsCount: configs.length,
        routingTypes: configs.map((c) => c.routingType),
        protocols: configs
          .map((c) => ('protocols' in c && c.protocols) || [])
          .flat(),
        enableUniversalRouter: configs.some((c) => 'enableUniversalRouter' in c && c.enableUniversalRouter),
        enableFeeOnTransferFeeFetching: configs.some(
          (c) => 'enableFeeOnTransferFeeFetching' in c && c.enableFeeOnTransferFeeFetching
        ),
      })
    }

    // 验证路由类型，如果不支持则回退到 CLASSIC
    let finalRoutingType: RoutingType = routingType
    if (!SUPPORTED_ROUTING_TYPES.includes(routingType)) {
      logger.warn('quoteService', 'generateQuote', 'Unsupported routing type, falling back to CLASSIC', {
        requestedType: routingType,
        supportedTypes: SUPPORTED_ROUTING_TYPES,
      })
      finalRoutingType = 'CLASSIC'
    }

    // DUTCH_LIMIT is the routing type used by frontend (URAQuoteType.DUTCH_V1 = 'DUTCH_LIMIT')

    // 检查 DUTCH_V3 是否启用（主要在 Arbitrum 上使用）
    // 如果请求 DUTCH_V3 但未启用，将在后面回退到 CLASSIC

    // 验证链 ID 是否相同（BRIDGE 路由允许跨链，其他路由类型需要同链）
    if (tokenInChainId !== tokenOutChainId && finalRoutingType !== 'BRIDGE') {
      logger.warn('quoteService', 'generateQuote', 'Cross-chain swaps are only supported for BRIDGE routing', {
        tokenInChainId,
        tokenOutChainId,
        routingType,
      })
      throw new Error(`Cross-chain swaps are only supported for BRIDGE routing. Current routing type: ${routingType}`)
    }

    // 获取 swapper 和 recipient 地址（提前定义供 BRIDGE 等多处复用）
    // ✅ 回退使用 UNCONNECTED_ADDRESS（与前端 useTrade 一致），0x0000 仅表示原生代币
    const getSwapperAndRecipient = () => {
      const config = request.configs?.[0]
      const swapper = (config && 'swapper' in config && config.swapper) ||
                      (config && 'recipient' in config && config.recipient) ||
                      UNCONNECTED_ADDRESS
      const recipient = (config && 'recipient' in config && config.recipient) || swapper
      return { swapper, recipient }
    }

    // 桥接 API 用 userAddress：swapper/recipient 优先，0x0000 与 UNCONNECTED_ADDRESS 视为未提供
    const getBridgeUserAddress = (): string | undefined => {
      const { swapper, recipient } = getSwapperAndRecipient()
      const lower = (addr: string) => addr?.toLowerCase()
      const isPlaceholder = (addr: string) =>
        lower(addr) === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase() ||
        lower(addr) === UNCONNECTED_ADDRESS.toLowerCase()
      if (swapper && !isPlaceholder(swapper)) return swapper
      if (recipient && !isPlaceholder(recipient)) return recipient
      return undefined
    }

    // ✅ 后端约定：tokenIn/tokenOut 为 NATIVE_ADDRESS_FOR_TRADING_API (0x0000...) 时，按请求的 chainId 视为该链原生币，池子查询时转为该链 WETH（与前端 Trading API 用法对齐，见 docs/TRADING_API_NATIVE_ADDRESS.md）
    // Currency → Token for pool lookup (native/DEFAULT_NATIVE_ADDRESS/0x0000 → WETH per chain); see currencyForPools.ts
    const { tokenInForPools, tokenOutForPools } = resolveCurrencyForPoolLookup(tokenInChainId, tokenIn, tokenOut)

    // ✅ 优化：并行获取所有需要的数据（tokenInfo、gasPrice、blockNumber、pools）
    // 这样可以减少总等待时间，提高性能
    const [
      tokenInInfo,
      tokenOutInfo,
      gasPriceWeiSettled,
      blockNumber,
      poolsData,
    ] = await Promise.allSettled([
      getTokenInfo(tokenIn, tokenInChainId),
      getTokenInfo(tokenOut, tokenOutChainId),
      getGasPrice(tokenInChainId),
      getCurrentBlockNumber(tokenInChainId),
      // 只有非 BRIDGE 路由才需要 pools；优先子图（QUOTE_USE_SUBGRAPH_FIRST=true 时用生产环境实时价格），否则本地数据
      routingType !== 'BRIDGE'
        ? getPoolsForQuote(tokenInChainId, tokenInForPools, tokenOutForPools)
        : Promise.resolve({ v3Pools: [], v2Pools: [] }),
    ])

    // ✅ 处理并行结果，确保所有必需的数据都成功获取
    if (tokenInInfo.status === 'rejected' || tokenOutInfo.status === 'rejected') {
      throw new Error('Failed to fetch token information')
    }
    if (gasPriceWeiSettled.status === 'rejected') {
      logger.warn('quoteService', 'generateQuote', 'Failed to fetch gas price, using fallback', {
        error: gasPriceWeiSettled.reason instanceof Error ? gasPriceWeiSettled.reason.message : String(gasPriceWeiSettled.reason),
      })
    }
    if (blockNumber.status === 'rejected') {
      logger.warn('quoteService', 'generateQuote', 'Failed to fetch block number, using fallback', {
        error: blockNumber.reason instanceof Error ? blockNumber.reason.message : String(blockNumber.reason),
      })
    }
    if (poolsData.status === 'rejected' && routingType !== 'BRIDGE') {
      logger.warn('quoteService', 'generateQuote', 'Failed to fetch pools, using empty pools', {
        error: poolsData.reason instanceof Error ? poolsData.reason.message : String(poolsData.reason),
      })
    }

    const tokenInInfoResult = tokenInInfo.status === 'fulfilled' ? tokenInInfo.value : { decimals: 18, symbol: UNKNOWN_TOKEN_SYMBOL, name: 'Unknown Token' }
    const tokenOutInfoResult = tokenOutInfo.status === 'fulfilled' ? tokenOutInfo.value : { decimals: 18, symbol: UNKNOWN_TOKEN_SYMBOL, name: 'Unknown Token' }
    const gasPriceWei = gasPriceWeiSettled.status === 'fulfilled' ? gasPriceWeiSettled.value : BigNumber.from('20000000000') // 20 gwei fallback
    const blockNumberResult = blockNumber.status === 'fulfilled' ? blockNumber.value : '0'
    const poolsRaw = poolsData.status === 'fulfilled' ? poolsData.value : { v3Pools: [], v2Pools: [] }
    // ✅ 无论池子来自子图还是本地，都从链上刷新当前池状态（sqrtPrice、liquidity/reserves），保证报价为真实价格
    if (routingType !== 'BRIDGE' && (poolsRaw.v3Pools.length > 0 || poolsRaw.v2Pools.length > 0)) {
      await refreshPoolsStateFromChain(tokenInChainId, poolsRaw)
    }
    const pools = mapPoolIdsToRequestCurrencies(poolsRaw, tokenIn, tokenOut, tokenInForPools, tokenOutForPools)

    const tokenInDecimals = tokenInInfoResult.decimals
    const tokenInSymbol = tokenInInfoResult.symbol
    const tokenOutDecimals = tokenOutInfoResult.decimals
    const tokenOutSymbol = tokenOutInfoResult.symbol

    // ✅ 从子图获取池子信息（BRIDGE 路由不需要池子，跳过此步骤）
    // 注意：pools 已经在上面并行获取了
    if (routingType !== 'BRIDGE') {
      if (pools.v3Pools.length === 0 && pools.v2Pools.length === 0) {
        // 没有找到池子，返回空路由
        logger.warn('quoteService', 'generateQuote', 'No pools found for token pair', {
          tokenIn,
          tokenOut,
          tokenInForPools,
          tokenOutForPools,
          tokenInChainId,
          routingType,
          ...(tokenInChainId === 137
            ? { hint: 'Polygon (137): add WMATIC/USDC (or native 0x1010) pools to server unifiedDataSource.json pools array for quotes' }
            : tokenInChainId === 8453
              ? { hint: 'Base (8453): unifiedDataSource.json has Base tokens but no Base pools; add WETH-USDC etc. to pools array for quotes' }
              : tokenInChainId === 196
                ? { hint: 'Unichain Sepolia (196): ensure unifiedDataSource/localPools has pools for this token pair; token addresses must match (native/wrapped variants are tried)' }
                : {}),
        })
        // ✅ 性能优化：使用已导入的 generateQuoteId，避免动态导入
        // Performance optimization: Use already imported generateQuoteId, avoid dynamic import
        const quoteIdForEmptyRoute = generateQuoteId(requestId)
        const config0 = request.configs?.[0]
        const swapperEmpty =
          (config0 && 'swapper' in config0 && config0.swapper) ||
          (config0 && 'recipient' in config0 && config0.recipient) ||
          UNCONNECTED_ADDRESS
        const gasPriceStrEmpty = gasPriceWei.toString()
        const slippageEmpty =
          config0 != null && 'slippageTolerance' in config0 && config0.slippageTolerance != null
            ? Number(config0.slippageTolerance)
            : undefined

        return {
          routing: 'CLASSIC',
          quote: {
            requestId,
            quoteId: quoteIdForEmptyRoute,
            blockNumber: blockNumberResult,
            amount,
            amountDecimals: tokenInDecimals.toString(),
            quote: '0',
            quoteDecimals: tokenOutDecimals.toString(),
            quoteGasAdjusted: '0',
            quoteGasAdjustedDecimals: tokenOutDecimals.toString(),
            route: [],
            routeString: '',
            gasUseEstimate: '0',
            gasUseEstimateUSD: '0',
            gasPriceWei: gasPriceStrEmpty,
            gasUseEstimateQuote: '0',
            gasUseEstimateQuoteDecimals: tokenOutDecimals.toString(),
            input: { token: tokenIn, amount },
            output: { token: tokenOut, amount: '0', recipient: swapperEmpty },
            swapper: swapperEmpty,
            chainId: tokenInChainId,
            slippage: slippageEmpty,
            tradeType: type,
            gasFee: '0',
            gasFeeUSD: '0',
            gasFeeQuote: '0',
            gasPrice: gasPriceStrEmpty,
            maxFeePerGas: gasPriceStrEmpty,
            maxPriorityFeePerGas: gasPriceStrEmpty,
            txFailureReasons: [],
            priceImpact: 0,
            aggregatedOutputs: [],
          },
          allQuotes: [],
        }
      }
    }

    // 构建路由并计算报价（BRIDGE 路由跳过此步骤）
    let route: Array<(V3PoolInRoute | V2PoolInRoute)[]> = []
    let quote = '0'
    let quoteDecimals = tokenOutDecimals.toString()
    /** BRIDGE 路由时缓存桥接报价结果，供后续 BRIDGE 块复用，避免重复调用 */
    let bridgeQuoteResponseCached: Awaited<ReturnType<typeof import('./bridgeService.js')['getBridgeQuoteWithFallback']>> | null = null

    if (routingType !== 'BRIDGE') {
      // ✅ 性能监控：追踪路由构建耗时
      const routeStartTime = getCurrentTimestamp()
      // buildRouteAndQuote：已刷新链上池状态，传 useLivePoolState 跳过路由缓存，保证报价用当前池数据
      const routeResult = await buildRouteAndQuote(
        pools,
        tokenIn,
        tokenInChainId,
        tokenInDecimals,
        tokenInSymbol,
        tokenOut,
        tokenOutChainId,
        tokenOutDecimals,
        tokenOutSymbol,
        amount,
        isExactInput,
        true
      )
      const routeDuration = getCurrentTimestamp() - routeStartTime
      if (routeDuration > 500) {
        logger.warn('quoteService', 'generateQuote', 'Slow route building detected', {
          routeDuration,
          tokenIn,
          tokenOut,
          tokenInChainId,
        })
      }

      // 如果找到了路径（直接或多跳），使用它
      if (routeResult.route.length > 0 && routeResult.quote !== '0') {
        route = routeResult.route
        quote = routeResult.quote
        quoteDecimals = routeResult.quoteDecimals

        logger.debug('quoteService', 'generateQuote', 'Route found', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          routeLength: routeResult.route.length,
          hops: routeResult.route[0]?.length || 0,
          quote: routeResult.quote,
        })
      } else {
        // 没有找到任何路径或报价为 0（预期情况：该交易对在本地数据中无池或无多跳路径时）
        route = routeResult.route
        quote = routeResult.quote
        quoteDecimals = routeResult.quoteDecimals

        logger.warn('quoteService', 'generateQuote', 'No route found or quote is zero (expected when pair has no pool or multi-hop path in local data)', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          tokenInSymbol,
          tokenOutSymbol,
          routeLength: routeResult.route.length,
          quote: routeResult.quote,
          hasRoute: routeResult.route.length > 0,
          hasQuote: routeResult.quote !== '0',
        })
      }
    } else {
      // BRIDGE 路由：从桥接服务获取报价（bridgeService.getBridgeQuoteWithFallback，含占位符回退）
      const { getBridgeQuoteWithFallback } = await import('./bridgeService.js')
      bridgeQuoteResponseCached = await getBridgeQuoteWithFallback(
        tokenIn,
        tokenInChainId,
        tokenOut,
        tokenOutChainId,
        amount,
        getBridgeUserAddress()
      )
      quote = bridgeQuoteResponseCached.outputAmount
      quoteDecimals = tokenOutDecimals.toString()
    }

    // 生成路由字符串（BRIDGE 路由为空）
    const routeString = routingType !== 'BRIDGE' ? generateRouteString(route) : ''

    // 计算 midPrice（中间价格）
    // midPrice = quoteAmount / inputAmount（考虑小数位数差异）
    // 使用 formatUnits 和 parseUnits 确保精度正确
    const amountBN = BigNumber.from(amount)
    const quoteBN = BigNumber.from(quote)

    // 计算价格比例（考虑小数位数）
    // price = (quote / 10^tokenOutDecimals) / (amount / 10^tokenInDecimals)
    //      = (quote * 10^tokenInDecimals) / (amount * 10^tokenOutDecimals)
    const priceNumerator = quoteBN.mul(BigNumber.from(10).pow(tokenInDecimals))
    const priceDenominator = amountBN.mul(BigNumber.from(10).pow(tokenOutDecimals))
    const midPrice = priceNumerator.div(priceDenominator)

    // 格式化价格用于日志（人类可读格式）；formatUnits 要求 decimals 非负，EXACT_OUTPUT 时可能为负（如 USDC→ETH 为 6-18=-12）
    const priceDecimals = tokenInDecimals - tokenOutDecimals
    const priceFormatted =
      priceDecimals >= 0
        ? formatUnits(midPrice, priceDecimals)
        : midPrice.toString()
    logger.debug('quoteService', 'generateQuote', 'Mid price calculated', {
      midPrice: midPrice.toString(),
      priceFormatted,
      tokenInSymbol,
      tokenOutSymbol,
    })

    // 估算 gas 使用量和价格（gasPriceWei 已在前面获取）
    const gasUseEstimate = estimateGasUsage(route, tokenInChainId)

    // ✅ 报价中的 USD 估价锚定 derivedETH（与 convert 一致）：优先池子 priceUSD，缺失时用 derivedETH 语义价格
    // 优先从 V3 池子获取；若无则回退到 currencyService.getPriceInUsdFromChainAndAddress（同 resolveDerivedETH 数据源）
    // 使用 getTokenPriceUSDFromV3Pool 做 pool.token0/token1 → tokenOut 的映射，不在此处直接写 token0/token1
    let tokenOutPriceUSD: string | undefined =
      pools.v3Pools.length > 0 ? getTokenPriceUSDFromV3Pool(pools.v3Pools[0], tokenOut) : undefined
    if (tokenOutPriceUSD === undefined && pools.v2Pools.length > 0) {
      logger.debug('quoteService', 'generateQuote', 'V2 pool found but priceUSD not available, will try derivedETH fallback', {
        tokenOut,
        poolId: pools.v2Pools[0].id,
      })
    }
    // 无池子 priceUSD 时回退到 blockchain 层的 derivedETH 锚定价格（与 convert 同源）
    if (tokenOutPriceUSD === undefined) {
      const priceFromBlockchain = await getTokenPriceUSDForQuote(tokenOutChainId, tokenOut)
      if (priceFromBlockchain != null) {
        tokenOutPriceUSD = String(priceFromBlockchain)
        logger.debug('quoteService', 'generateQuote', 'Using derivedETH-anchored price for tokenOut (quoteService.blockchain)', {
          tokenOut,
          tokenOutChainId,
        })
      }
    }

    // 原生币价由实际计算得到，不注入默认值
    const tokenOutChain = getChainFromChainId(tokenOutChainId)
    const nativeTokenPriceUSDPerETH = tokenOutChain != null ? await getPriceInUsdFromChainAndAddress(tokenOutChain) : undefined
    // 计算 gas 成本（以输出代币计价和 USD）
    const { gasUseEstimateQuote, gasUseEstimateUSD } = calculateGasCostInOutputToken(
      gasUseEstimate,
      gasPriceWei,
      tokenOutDecimals,
      tokenOutPriceUSD,
      nativeTokenPriceUSDPerETH ?? undefined
    )

    // 计算 quoteGasAdjusted = quote - gasUseEstimateQuote
    // 注意：quoteBN 已经在前面声明过了，这里直接使用
    const quoteGasAdjustedBN = quoteBN.sub(gasUseEstimateQuote)
    // 确保 quoteGasAdjusted 不为负数
    const quoteGasAdjusted = quoteGasAdjustedBN.gt(0) ? quoteGasAdjustedBN.toString() : '0'

    const duration = getCurrentTimestamp() - startTime

    // 使用 formatUnits 格式化金额用于日志（人类可读格式）
    const amountFormatted = formatUnits(amountBN, tokenInDecimals)
    const quoteFormatted = formatUnits(BigNumber.from(quote), tokenOutDecimals)
    const quoteGasAdjustedFormatted = formatUnits(BigNumber.from(quoteGasAdjusted), tokenOutDecimals)
    const gasCostFormatted = formatUnits(gasUseEstimateQuote, tokenOutDecimals)

    // ✅ 性能优化：使用已导入的 generateQuoteId，避免动态导入
    // Performance optimization: Use already imported generateQuoteId, avoid dynamic import
    const quoteId = generateQuoteId(requestId)

    logger.info('quoteService', 'generateQuote', 'Quote generated', {
      requestId,
      quoteId,
      duration,
      durationFormatted: formatInterval(duration), // 格式化持续时间（例如 "1秒"、"500毫秒"）
      routeLength: route.length,
      quote: quote, // 原始格式（wei）
      quoteFormatted, // 人类可读格式（用于日志）
      quoteGasAdjusted, // 原始格式（wei）
      quoteGasAdjustedFormatted, // 人类可读格式（用于日志）
      gasUseEstimate: gasUseEstimate.toString(),
      gasUseEstimateQuote: gasUseEstimateQuote.toString(),
      gasCostFormatted, // gas 成本（人类可读格式）
      gasUseEstimateUSD: formatUnits(gasUseEstimateUSD, 2), // USD 成本（以分为单位，转换为美元）
      amountFormatted, // 人类可读格式（用于日志）
      tokenInSymbol,
      tokenOutSymbol,
      routingType, // 使用 configs 中提取的路由类型
      configsCount: configs?.length || 0, // 使用 configs 变量
    })

    // 获取配置值的辅助函数（从配置中提取值，如果不存在则使用默认值）
    // 注意：此函数当前未使用，但保留以备将来扩展
    // 如果需要使用，应该根据具体的配置类型进行类型守卫，而不是使用 any
    // const getConfigValue = <T>(key: string, defaultValue: T): T => {
    //   const config = request.configs?.[0]
    //   if (config && key in config) {
    //     // 使用类型守卫而不是 any
    //     const value = (config as Record<string, unknown>)[key]
    //     if (value !== undefined && value !== null) {
    //       return value as T
    //     }
    //   }
    //   return defaultValue
    // }

    // ✅ 性能优化：buildClassicQuoteData 不需要异步，移除 async
    // Performance optimization: buildClassicQuoteData doesn't need to be async, remove async
    const midPriceFormatted = computeMidPriceFormatted(amount, quote, tokenInDecimals, tokenOutDecimals)
    const gasPriceStr = gasPriceWei.toString()
    const buildClassicQuoteData = (): ClassicQuoteData => {
      const blockNumber = blockNumberResult
      const { swapper } = getSwapperAndRecipient()
      const config = request.configs?.[0]
      const slippageNum =
        config != null && 'slippageTolerance' in config && config.slippageTolerance != null
          ? Number(config.slippageTolerance)
          : undefined
      return {
        requestId,
        quoteId,
        blockNumber,
        amount,
        amountDecimals: tokenInDecimals.toString(),
        quote,
        quoteDecimals,
        quoteGasAdjusted,
        quoteGasAdjustedDecimals: quoteDecimals,
        gasUseEstimate: gasUseEstimate.toString(),
        gasUseEstimateUSD: formatUnits(gasUseEstimateUSD, 2),
        gasPriceWei: gasPriceStr,
        gasUseEstimateQuote: gasUseEstimateQuote.toString(),
        gasUseEstimateQuoteDecimals: tokenOutDecimals.toString(),
        route,
        routeString,
        ...(midPriceFormatted != null ? { midPriceFormatted } : {}),
        input: { token: tokenIn, amount },
        output: { token: tokenOut, amount: quote, recipient: swapper },
        swapper,
        chainId: tokenInChainId,
        slippage: slippageNum,
        tradeType: type,
        gasFee: gasUseEstimate.toString(),
        gasFeeUSD: formatUnits(gasUseEstimateUSD, 2),
        gasFeeQuote: gasUseEstimateQuote.toString(),
        gasPrice: gasPriceStr,
        maxFeePerGas: gasPriceStr,
        maxPriorityFeePerGas: gasPriceStr,
        txFailureReasons: [],
        priceImpact: 0,
        aggregatedOutputs: [{ token: tokenOut, amount: quote }],
      }
    }

    // 根据路由类型生成不同的响应
    // DUTCH_LIMIT is the routing type used by frontend (URAQuoteType.DUTCH_V1 = 'DUTCH_LIMIT')
    if (finalRoutingType === 'DUTCH_LIMIT') {
      // 生成 DUTCH_LIMIT 荷兰式拍卖订单（对应前端的 URAQuoteType.DUTCH_V1）
      const { swapper, recipient } = getSwapperAndRecipient()

      // 获取链地址配置（用于日志和验证）
      const chainAddresses = await getChainAddresses(tokenInChainId)

      // ✅ 性能优化：buildClassicQuoteData 不再是异步函数
      // Performance optimization: buildClassicQuoteData is no longer async
      const classicQuoteData = buildClassicQuoteData()

      // 生成 DUTCH_LIMIT 订单报价
      const dutchQuote = await generateDutchV1Quote(request, classicQuoteData, swapper, recipient)

      logger.info('quoteService', 'generateQuote', 'DUTCH_LIMIT quote generated', {
        requestId,
        quoteId: dutchQuote.quoteId,
        duration,
        durationFormatted: formatInterval(duration),
        orderHash: dutchQuote.orderHash,
        auctionPeriodSecs: dutchQuote.auctionPeriodSecs,
        slippageTolerance: dutchQuote.slippageTolerance,
        permit2Address: chainAddresses.permit2Address,
        reactorAddress: chainAddresses.reactor,
        tokenInSymbol,
        tokenOutSymbol,
      })

      return {
        routing: 'DUTCH_LIMIT', // 前端期望 DUTCH_LIMIT (URAQuoteType.DUTCH_V1 = 'DUTCH_LIMIT')
        quote: dutchQuote,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            allQuotes: [],
          },
        ],
      }
    }

    // 根据路由类型生成不同的响应
    if (finalRoutingType === 'DUTCH_V2') {
      // 生成 DUTCH_V2 荷兰式拍卖订单
      const { swapper, recipient } = getSwapperAndRecipient()

      // 获取链地址配置（用于日志和验证）
      const chainAddressesV2 = await getChainAddressesV2(tokenInChainId)

      // ✅ 性能优化：buildClassicQuoteData 不再是异步函数
      // Performance optimization: buildClassicQuoteData is no longer async
      const classicQuoteData = buildClassicQuoteData()

      // 生成 DUTCH_V2 订单报价
      const dutchV2Quote = await generateDutchV2Quote(request, classicQuoteData, swapper, recipient)

      logger.info('quoteService', 'generateQuote', 'DUTCH_V2 quote generated', {
        requestId,
        quoteId: dutchV2Quote.quoteId,
        duration,
        durationFormatted: formatInterval(duration),
        orderHash: dutchV2Quote.orderHash,
        deadlineBufferSecs: dutchV2Quote.deadlineBufferSecs,
        slippageTolerance: dutchV2Quote.slippageTolerance,
        permit2Address: chainAddressesV2.permit2Address,
        reactorAddress: chainAddressesV2.reactor,
        cosignerAddress: chainAddressesV2.cosigner,
        tokenInSymbol,
        tokenOutSymbol,
      })

      return {
        routing: 'DUTCH_V2',
        quote: dutchV2Quote,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            allQuotes: [],
          },
        ],
      }
    }

    // 根据路由类型生成不同的响应
    if (finalRoutingType === 'DUTCH_V3') {
      // 检查 DUTCH_V3 是否启用（主要在 Arbitrum 上使用）
      // 如果请求了 DUTCH_V3，则认为已启用（由前端控制）
      const isV3Enabled = isDutchV3Enabled(tokenInChainId, true)
      if (!isV3Enabled) {
        logger.warn('quoteService', 'generateQuote', 'DUTCH_V3 not enabled for this chain, falling back to CLASSIC', {
          chainId: tokenInChainId,
        })
        // 回退到 CLASSIC，继续执行下面的代码
      } else {
        // 生成 DUTCH_V3 荷兰式拍卖订单
        const { swapper, recipient } = getSwapperAndRecipient()

        // 获取链地址配置（用于日志和验证）
        const chainAddressesV3 = await getChainAddressesV3(tokenInChainId)

        // 构建 ClassicQuoteData 作为基础（用于计算）
        const classicQuoteData = buildClassicQuoteData()

        // 生成 DUTCH_V3 订单报价（需要 gasPriceWei 用于 startingBaseFee）
        const dutchV3Quote = await generateDutchV3Quote(
          request,
          classicQuoteData,
          swapper,
          recipient,
          gasPriceWei
        )

        logger.info('quoteService', 'generateQuote', 'DUTCH_V3 quote generated', {
          requestId,
          quoteId: dutchV3Quote.quoteId,
          duration,
          durationFormatted: formatInterval(duration),
          orderHash: dutchV3Quote.orderHash,
          deadlineBufferSecs: dutchV3Quote.deadlineBufferSecs,
          slippageTolerance: dutchV3Quote.slippageTolerance,
          startingBaseFee: dutchV3Quote.orderInfo.startingBaseFee,
          permit2Address: chainAddressesV3.permit2Address,
          reactorAddress: chainAddressesV3.reactor,
          tokenInSymbol,
          tokenOutSymbol,
        })

        return {
          routing: 'DUTCH_V3',
          quote: dutchV3Quote,
          allQuotes: [
            {
              routing: 'CLASSIC',
              quote: classicQuoteData,
              allQuotes: [],
            },
          ],
        }
      }
    }

    // 根据路由类型生成不同的响应
    if (finalRoutingType === 'PRIORITY') {
      // 生成 PRIORITY 优先订单
      const { swapper, recipient } = getSwapperAndRecipient()

      // 获取链地址配置（用于日志和验证）
      const chainAddresses = await getChainAddresses(tokenInChainId)

      // ✅ 性能优化：buildClassicQuoteData 不再是异步函数
      // Performance optimization: buildClassicQuoteData is no longer async
      const classicQuoteData = buildClassicQuoteData()

      // ✅ 使用已缓存的 blockNumber，避免重复查询
      const currentBlockNumber = safeToNumber(blockNumberResult, 0)

      // 生成 PRIORITY 订单报价
      const priorityQuote = await generatePriorityQuote(
        request,
        classicQuoteData,
        swapper,
        recipient,
        gasPriceWei,
        currentBlockNumber
      )

      logger.info('quoteService', 'generateQuote', 'PRIORITY quote generated', {
        requestId,
        quoteId: priorityQuote.quoteId,
        duration,
        durationFormatted: formatInterval(duration),
        orderHash: priorityQuote.orderHash,
        deadlineBufferSecs: priorityQuote.deadlineBufferSecs,
        slippageTolerance: priorityQuote.slippageTolerance,
        baselinePriorityFeeWei: priorityQuote.orderInfo.baselinePriorityFeeWei,
        auctionStartBlock: priorityQuote.orderInfo.auctionStartBlock,
        amountInMpsPerPriorityFeeWei: priorityQuote.amountInMpsPerPriorityFeeWei,
        amountOutMpsPerPriorityFeeWei: priorityQuote.amountOutMpsPerPriorityFeeWei,
        permit2Address: chainAddresses.permit2Address,
        reactorAddress: chainAddresses.reactor,
        tokenInSymbol,
        tokenOutSymbol,
      })

      return {
        routing: 'PRIORITY',
        quote: priorityQuote,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            allQuotes: [],
          },
        ],
      }
    }

    // Handle BRIDGE routing (cross-chain)
    if (finalRoutingType === 'BRIDGE') {
      // ✅ 性能优化：使用已导入的 generateQuoteId，避免动态导入
      // Performance optimization: Use already imported generateQuoteId, avoid dynamic import
      const bridgeQuoteId = generateQuoteId(requestId)

      const { swapper } = getSwapperAndRecipient()

      // ✅ 性能优化：使用已获取的 tokenInfo，避免重复查询
      // Performance optimization: Use already fetched tokenInfo, avoid duplicate queries
      // 注意：如果 tokenInChainId === tokenOutChainId，则使用之前获取的结果
      // Note: If tokenInChainId === tokenOutChainId, use previously fetched results
      let tokenInInfoBridge = tokenInInfoResult
      let tokenOutInfoBridge = tokenOutInfoResult

      // 只有在跨链情况下才需要重新获取（因为之前可能只获取了 tokenInChainId 的 tokenInfo）
      // Only need to re-fetch in cross-chain cases (because we may have only fetched tokenInChainId's tokenInfo before)
      if (tokenInChainId !== tokenOutChainId) {
        // 如果 tokenOut 的 chainId 不同，需要重新获取 tokenOutInfo
        // If tokenOut's chainId is different, need to re-fetch tokenOutInfo
        if (tokenOutChainId !== tokenInChainId) {
          try {
            tokenOutInfoBridge = await getTokenInfo(tokenOut, tokenOutChainId)
          } catch (error) {
            logger.warn('quoteService', 'generateQuote', 'Failed to fetch tokenOut info for bridge, using cached result', {
              error: error instanceof Error ? error.message : String(error),
              tokenOut,
              tokenOutChainId,
            })
            // 使用已获取的结果作为回退
            tokenOutInfoBridge = tokenOutInfoResult
          }
        }
      }

      // ✅ 复用已获取的桥接报价（避免重复调用 getBridgeQuoteWithFallback）
      const bridgeQuoteResponse = bridgeQuoteResponseCached ?? (await (async () => {
        const { getBridgeQuoteWithFallback } = await import('./bridgeService.js')
        return getBridgeQuoteWithFallback(tokenIn, tokenInChainId, tokenOut, tokenOutChainId, amount, getBridgeUserAddress())
      })())

      // ✅ 记录桥接报价来源（用于调试和监控）
      // Log bridge quote source (for debugging and monitoring)
      logger.debug('quoteService', 'generateQuote', 'Bridge quote response received', {
        requestId,
        quoteId: bridgeQuoteId,
        provider: bridgeQuoteResponse.provider,
        outputAmount: bridgeQuoteResponse.outputAmount,
        bridgeFee: bridgeQuoteResponse.bridgeFee,
        estimatedFillTimeMs: bridgeQuoteResponse.estimatedFillTimeMs,
        isLocalData: bridgeQuoteResponse.provider === 'local_data',
      })

      // ✅ 使用已缓存的 blockNumber，避免重复查询
      const blockNumber = blockNumberResult

      // ✅ 使用实际计算的 gas 使用量（配置 bridgeGasUsage + 链系数），非硬编码
      const bridgeGasUseEstimate = getBridgeGasEstimate(tokenInChainId)

      // ✅ 获取输出代币 USD 价格（derivedETH 锚定；quote 数据仅用 chainified list，无本地 market，直接用 getTokenPriceUSDForQuote）
      const tokenOutChain = getChainFromChainId(tokenOutChainId)
      let tokenOutPriceUSDForBridge: string | undefined
      try {
        if (tokenOutChain) {
          const priceFromBlockchain = await getTokenPriceUSDForQuote(tokenOutChainId, tokenOut)
          if (priceFromBlockchain != null) tokenOutPriceUSDForBridge = String(priceFromBlockchain)
        }
      } catch (_) {
        // 忽略
      }

      // 原生币价由实际计算得到（与 classic 一致），不注入默认值
      const nativeTokenPriceUSDPerETHBridge = tokenOutChain != null ? await getPriceInUsdFromChainAndAddress(tokenOutChain) : undefined
      const { gasUseEstimateQuote, gasUseEstimateUSD } = calculateGasCostInOutputToken(
        bridgeGasUseEstimate,
        gasPriceWei,
        tokenOutInfoBridge.decimals,
        tokenOutPriceUSDForBridge,
        nativeTokenPriceUSDPerETHBridge ?? undefined
      )

      // ✅ 从桥接服务获取的真实报价（考虑桥接费用和汇率）
      const quoteAmount = bridgeQuoteResponse.outputAmount

      // quoteGasAdjusted: 考虑桥接费用后的报价
      // 如果桥接服务返回了 bridgeFee，需要将其从输入代币计价转换为输出代币计价
      // 转换方法：使用桥接服务返回的汇率（outputAmount / inputAmount）
      // bridgeFeeInOutputToken = bridgeFee * (outputAmount / inputAmount)
      let quoteGasAdjustedAmount = quoteAmount

      if (bridgeQuoteResponse.bridgeFee) {
        const inputAmountBN = BigNumber.from(amount)
        const outputAmountBN = BigNumber.from(quoteAmount)
        const bridgeFeeBN = BigNumber.from(bridgeQuoteResponse.bridgeFee)

        // 边界检查：确保 bridgeFee 不超过 inputAmount
        if (bridgeFeeBN.gt(inputAmountBN)) {
          logger.warn('quoteService', 'generateQuote', 'Bridge fee exceeds input amount', {
            requestId,
            quoteId: bridgeQuoteId,
            inputAmount: amount,
            bridgeFee: bridgeQuoteResponse.bridgeFee,
          })
          // 如果桥接费用超过输入金额，使用完整的输出金额（不扣除费用）
          quoteGasAdjustedAmount = quoteAmount
        } else if (inputAmountBN.isZero()) {
          // 边界检查：避免除以零
          logger.warn('quoteService', 'generateQuote', 'Input amount is zero, cannot calculate exchange rate', {
            requestId,
            quoteId: bridgeQuoteId,
          })
          quoteGasAdjustedAmount = quoteAmount
        } else {
          // 计算汇率：outputAmount / inputAmount
          // 使用高精度计算，避免精度损失
          // 汇率 = (outputAmount * 10^18) / inputAmount，然后乘以 bridgeFee，再除以 10^18
          const PRECISION = BigNumber.from(10).pow(18)
          const exchangeRate = outputAmountBN.mul(PRECISION).div(inputAmountBN)

          // 将 bridgeFee 从输入代币转换为输出代币
          // bridgeFeeInOutputToken = (bridgeFee * exchangeRate) / PRECISION
          const bridgeFeeInOutputToken = bridgeFeeBN.mul(exchangeRate).div(PRECISION)

          // quoteGasAdjusted = outputAmount - bridgeFeeInOutputToken
          // 确保结果不为负数
          const quoteGasAdjustedBN = outputAmountBN.sub(bridgeFeeInOutputToken)
          quoteGasAdjustedAmount = quoteGasAdjustedBN.gt(0) ? quoteGasAdjustedBN.toString() : '0'

          logger.debug('quoteService', 'generateQuote', 'Bridge fee converted from input to output token', {
            requestId,
            quoteId: bridgeQuoteId,
            inputAmount: amount,
            outputAmount: quoteAmount,
            bridgeFeeInputToken: bridgeQuoteResponse.bridgeFee,
            exchangeRate: exchangeRate.toString(),
            bridgeFeeOutputToken: bridgeFeeInOutputToken.toString(),
            quoteGasAdjusted: quoteGasAdjustedAmount,
          })
        }
      } else {
        logger.debug('quoteService', 'generateQuote', 'No bridge fee provided, using full output amount', {
          requestId,
          quoteId: bridgeQuoteId,
          outputAmount: quoteAmount,
        })
      }


      const gasPriceStrBridge = gasPriceWei.toString()
      const configBridge = request.configs?.[0]
      const slippageBridge =
        configBridge != null && 'slippageTolerance' in configBridge && configBridge.slippageTolerance != null
          ? Number(configBridge.slippageTolerance)
          : undefined
      const classicQuoteData: ClassicQuoteData = {
        requestId,
        quoteId: bridgeQuoteId,
        blockNumber,
        amount,
        amountDecimals: tokenInInfoBridge.decimals.toString(),
        quote: quoteAmount,
        quoteDecimals: tokenOutInfoBridge.decimals.toString(),
        quoteGasAdjusted: quoteGasAdjustedAmount,
        quoteGasAdjustedDecimals: tokenOutInfoBridge.decimals.toString(),
        gasUseEstimate: bridgeGasUseEstimate.toString(),
        gasUseEstimateUSD: formatUnits(gasUseEstimateUSD, 2),
        gasPriceWei: gasPriceStrBridge,
        gasUseEstimateQuote: gasUseEstimateQuote.toString(),
        gasUseEstimateQuoteDecimals: tokenOutInfoBridge.decimals.toString(),
        route: [],
        routeString: '',
        input: { token: tokenIn, amount },
        output: { token: tokenOut, amount: quoteAmount, recipient: swapper },
        swapper,
        chainId: tokenInChainId,
        slippage: slippageBridge,
        tradeType: type,
        gasFee: bridgeGasUseEstimate.toString(),
        gasFeeUSD: formatUnits(gasUseEstimateUSD, 2),
        gasFeeQuote: gasUseEstimateQuote.toString(),
        gasPrice: gasPriceStrBridge,
        maxFeePerGas: gasPriceStrBridge,
        maxPriorityFeePerGas: gasPriceStrBridge,
        txFailureReasons: [],
        priceImpact: 0,
        aggregatedOutputs: [{ token: tokenOut, amount: quoteAmount }],
      }
      const bridgeQuote: BridgeQuoteData = await generateBridgeQuote(
        request,
        classicQuoteData,
        swapper,
        bridgeQuoteResponse.estimatedFillTimeMs
      )

      logger.info('quoteService', 'generateQuote', 'BRIDGE quote generated', {
        requestId,
        quoteId: bridgeQuote.quoteId,
        tokenInChainId,
        tokenOutChainId,
        estimatedFillTimeMs: bridgeQuote.estimatedFillTimeMs,
        provider: bridgeQuoteResponse.provider,
        isLocalData: bridgeQuoteResponse.provider === 'local_data',
        outputAmount: bridgeQuoteResponse.outputAmount,
        bridgeFee: bridgeQuoteResponse.bridgeFee,
      })

      const response: URAQuoteResponse = {
        routing: 'BRIDGE',
        quote: bridgeQuote,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            allQuotes: [],
          },
        ],
      }
      return response
    }

    // Handle WRAP/UNWRAP routing
    if (finalRoutingType === 'WRAP' || finalRoutingType === 'UNWRAP') {
      const isWrap = finalRoutingType === 'WRAP'

      // Get wrapped native currency address for the chain
      const wrappedAddress = await getWrappedNativeAddress(tokenInChainId)
      const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../graphql/utils/currencyResolver.js')

      // Validate that this is a wrap/unwrap operation
      // ✅ 先解析为 Currency，再按 isNativeCurrency 精准分支（与 getLogoUrlForToken、convert 一致）
      const currencyIn = currencyFromChainIdAndAddress(tokenInChainId, tokenIn)
      const currencyOut = currencyFromChainIdAndAddress(tokenInChainId, tokenOut)
      const isTokenInNative = currencyIn !== null && isNativeCurrency(currencyIn)
      const isTokenOutNative = currencyOut !== null && isNativeCurrency(currencyOut)
      const isValidWrap = isWrap &&
        isTokenInNative &&
        tokenOut.toLowerCase() === (wrappedAddress?.toLowerCase() ?? '')

      const isValidUnwrap = !isWrap &&
        tokenIn.toLowerCase() === (wrappedAddress?.toLowerCase() ?? '') &&
        isTokenOutNative

      if (!isValidWrap && !isValidUnwrap) {
        logger.warn('quoteService', 'generateQuote', 'Invalid WRAP/UNWRAP operation, falling back to CLASSIC', {
          routingType,
          tokenIn,
          tokenOut,
          isWrap,
        })
        // Fall through to CLASSIC
      } else {
        // For wrap/unwrap, the quote is 1:1 (no slippage, no pools needed)
        // 注意：gasPriceWei 已经在前面获取过了，这里不需要重新获取
        const { swapper } = getSwapperAndRecipient()
        const classicQuoteData = buildClassicQuoteData()
        const wrapUnwrapQuote: WrapUnwrapQuoteData = await generateWrapUnwrapQuote(request, classicQuoteData, swapper, isWrap)

        logger.info('quoteService', 'generateQuote', `${routingType} quote generated`, {
          requestId,
          quoteId: wrapUnwrapQuote.quoteId,
          isWrap,
          tokenIn,
          tokenOut,
          amount,
        })

        const response: URAQuoteResponse = {
          routing: routingType as RoutingType,
          quote: wrapUnwrapQuote,
          allQuotes: [],
        }
        return response
      }
    }

    // Handle LIMIT_ORDER routing
    if (finalRoutingType === 'LIMIT_ORDER') {
      const { swapper } = getSwapperAndRecipient()
      const classicQuoteData = await buildClassicQuoteData()

      // Calculate limit price from classic quote (output/input ratio)
      const amountBN = BigNumber.from(amount)
      const quoteBN = BigNumber.from(classicQuoteData.quote)
      // limitPrice = quote / amount (adjusted for decimals)
      const decimalsDiff = tokenOutDecimals - tokenInDecimals
      let limitPrice: BigNumber
      if (decimalsDiff >= 0) {
        limitPrice = quoteBN.mul(BigNumber.from(10).pow(decimalsDiff)).div(amountBN)
      } else {
        limitPrice = quoteBN.div(amountBN.mul(BigNumber.from(10).pow(-decimalsDiff)))
      }

      const limitOrderQuote: LimitOrderQuoteData = await generateLimitOrderQuote(request, classicQuoteData, swapper, limitPrice.toString())

      logger.info('quoteService', 'generateQuote', 'LIMIT_ORDER quote generated', {
        requestId,
        quoteId: limitOrderQuote.quoteId,
        limitPrice: limitPrice.toString(),
        tokenInChainId,
        tokenOutChainId,
      })

      const response: URAQuoteResponse = {
        routing: 'LIMIT_ORDER',
        quote: limitOrderQuote,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            allQuotes: [],
          },
        ],
      }
      return response
    }

    // ✅ 构建 CLASSIC 响应
    // Build CLASSIC response
    // ✅ 性能优化：buildClassicQuoteData 是同步函数，不需要 await
    // Performance optimization: buildClassicQuoteData is synchronous, no need for await
    const quoteData = buildClassicQuoteData()

    // 当 configs 中 enableUniversalRouter 为 true 时，编码 Universal Router 的 commands/inputs
    const config0 = request.configs?.[0]
    if (config0 && 'enableUniversalRouter' in config0 && config0.enableUniversalRouter && quoteData.route.length > 0 && quoteData.quote !== '0') {
      try {
        const universalEncoded = await encodeUniversalRouterFromClassicQuote(quoteData, {
          recipient: quoteData.output?.recipient ?? quoteData.swapper,
          slippageTolerance: quoteData.slippage,
          deadline: typeof (config0 as { deadline?: number }).deadline === 'number' ? (config0 as { deadline?: number }).deadline : undefined,
        })
        if (universalEncoded) {
          quoteData.universalRouter = universalEncoded
        }
      } catch (err) {
        logger.warn('quoteService', 'generateQuote', 'Universal Router encode failed (non-blocking)', {
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }
    // SwapRouter02 calldata（V3/V2 单路径时填充 methodParameters，供前端直接调 SwapRouter02）
    // 优先使用 AlphaRouter.routeWithTrade 统一得到 block/gas/quoteGasAdjusted/methodParameters；失败时回退到仅编码 methodParameters
    if (quoteData.route.length > 0 && quoteData.quote !== '0') {
      const swapOptions = {
        recipient: quoteData.output?.recipient ?? quoteData.swapper,
        slippageTolerance: quoteData.slippage,
        deadline: typeof config0 === 'object' && config0 != null && 'deadline' in config0 && typeof (config0 as { deadline?: number }).deadline === 'number' ? (config0 as { deadline?: number }).deadline : undefined,
      }
      try {
        const swapRoute = await getSwapRouteFromClassicQuote(quoteData, swapOptions)
        if (swapRoute?.methodParameters) {
          const mapped = mapSwapRouteToClassicQuoteFields(swapRoute)
          quoteData.blockNumber = mapped.blockNumber
          quoteData.gasPriceWei = mapped.gasPriceWei
          quoteData.gasUseEstimate = mapped.gasUseEstimate
          quoteData.quoteGasAdjusted = mapped.quoteGasAdjusted
          quoteData.gasUseEstimateQuote = mapped.gasUseEstimateQuote
          quoteData.gasUseEstimateQuoteDecimals = mapped.gasUseEstimateQuoteDecimals
          quoteData.methodParameters = mapped.methodParameters
        } else {
          const methodParams = await encodeSwapRouter02FromClassicQuote(quoteData, swapOptions)
          if (methodParams) {
            quoteData.methodParameters = methodParams
          }
        }
      } catch (err) {
        logger.warn('quoteService', 'generateQuote', 'SwapRouter02/AlphaRouter failed (fallback to encode only)', {
          error: err instanceof Error ? err.message : String(err),
        })
        try {
          const methodParams = await encodeSwapRouter02FromClassicQuote(quoteData, swapOptions)
          if (methodParams) {
            quoteData.methodParameters = methodParams
          }
        } catch (encodeErr) {
          logger.warn('quoteService', 'generateQuote', 'SwapRouter02 encode failed (non-blocking)', {
            error: encodeErr instanceof Error ? encodeErr.message : String(encodeErr),
          })
        }
      }
    }

    // ✅ 验证报价是否有效
    // Validate if quote is valid
    const hasValidQuote = quoteData.quote !== '0' && quoteData.route.length > 0

    if (!hasValidQuote) {
      logger.warn('quoteService', 'generateQuote', 'No valid route found or quote is zero; frontend will show NOT_FOUND', {
        requestId,
        quoteId: quoteData.quoteId,
        tokenIn,
        tokenOut,
        tokenInChainId,
        quote: quoteData.quote,
        routeLength: quoteData.route.length,
        poolsV3Count: pools.v3Pools.length,
        poolsV2Count: pools.v2Pools.length,
      })
      // ✅ 仍然返回响应；前端会检查 quote === '0' 且 route.length === 0 并显示 QuoteState.NOT_FOUND
    }

    logger.info('quoteService', 'generateQuote', 'CLASSIC quote generated', {
      requestId,
      quoteId: quoteData.quoteId,
      routeLength: quoteData.route.length,
      quote: quoteData.quote,
      quoteGasAdjusted: quoteData.quoteGasAdjusted,
      hasRoute: quoteData.route.length > 0,
      hasQuote: quoteData.quote !== '0',
      isValid: hasValidQuote,
    })

    return {
      routing: 'CLASSIC',
      quote: quoteData,
      allQuotes: [],
    }
  } catch (error) {
    const duration = getCurrentTimestamp() - startTime
    logger.error('quoteService', 'generateQuote', 'Failed to generate quote', {
      error: error instanceof Error ? error.message : String(error),
      duration,
      durationFormatted: formatInterval(duration), // 格式化持续时间（例如 "1秒"、"500毫秒"）
    })
    throw error
  }
}

/**
 * 本地调试辅助函数
 * 直接构造一条 DUTCH_V3 路由的内部 generateQuote 调用
 *
 * 使用方式（示例）：
 *   await debugGenerateDutchV3Quote({
 *     tokenIn: DEFAULT_NATIVE_ADDRESS,  // 或 getNativeAddress(chain)
 *     tokenOut: '<USDC_ADDRESS>',
 *     chainId: 1,
 *     amount: '1000000000000000000', // 1 ETH
 *     tradeType: 'EXACT_INPUT',
 *     swapper: '<WALLET_ADDRESS>',
 *   })
 */
export async function debugGenerateDutchV3Quote(params: {
  tokenIn: string
  tokenOut: string
  chainId: number
  amount: string
  tradeType: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  swapper: string
}) {
  const { tokenIn, tokenOut, chainId, amount, tradeType, swapper } = params

  const v3Config: UniswapXv3Config = {
    routingType: 'DUTCH_V3',
    swapper,
  }

  const request: QuoteRequest = {
    tokenIn,
    tokenInChainId: chainId,
    tokenOut,
    tokenOutChainId: chainId,
    amount,
    type: tradeType,
    configs: [v3Config],
  } as QuoteRequest

  return generateQuote(request)
}
