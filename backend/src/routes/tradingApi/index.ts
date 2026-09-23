/**
 * Trading API Endpoints
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file contains endpoint handlers generated from the Trading API OpenAPI schema.
 *
 * To regenerate, run:
 *   yarn generate:trading-api-endpoints
 *
 * Or after updating Trading API schema:
 *   cd packages/uniswap && yarn tradingapi:generate
 *   cd ../../backend && yarn generate:trading-api-endpoints
 */

import { Router, type Request, type Response } from 'express';
import { randomBytes } from 'crypto';
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  CSRF_ROUTE_PATH,
} from 'utilities/src/csrf/names.js';
import {
  isNodeDevelopmentEnv,
  isNodeProductionEnv,
  isNodeTestEnv,
  isTruthyProcessEnvFlag,
  readProcessEnvVar,
} from 'utilities/src/environment/nodeProcessEnv.js';
import { parseSafe } from '../../types/scalars.js';
import { getLogger } from '../../utils/logger.js';
import {
  validateAndLogResponse,
  validateSwappableTokensResponseOrdering,
} from '../../utils/validateTradingApiResponse.js';
import { parseTradingApiPostBody, toValidationErrorResponse } from './parseTradingApiRequest.js';
// Import LocalTokenDataSource to ensure type consistency with dataSource.types.ts
import type {
  ApprovalRequest,
  CheckApprovalLPRequest,
  ClaimLPFeesRequest,
  ClaimLPRewardsRequest,
  CreateLPPositionRequest,
  CreateSendRequest,
  CreateSwap5792Request,
  CreateSwap5792Response,
  CreateSwap7702Request,
  CreateSwap7702Response,
  CreateSwapRequest,
  ClassicQuote,
  DecreaseLPPositionRequest,
  DutchOrderInfo,
  DutchOrderInfoV3,
  DutchQuote,
  DutchQuoteV3,
  IncreaseLPPositionRequest,
  IndicativeQuoteRequest,
  IndicativeQuoteResponse,
  IndicativeQuoteToken,
  LimitOrderQuoteRequest,
  LimitOrderQuoteResponse,
  MigrateLPPositionRequest,
  OrderRequest,
  PriorityQuote,
  Quote,
  QuoteRequest,
  QuoteResponse,
  WalletCheckDelegationRequestBody,
  WalletEncode7702RequestBody,
} from '../../types/tradingApi.js';
import { ChainId, Routing, TradeType } from '../../types/tradingApi.js';
import {
  getWrappedNativeAddressByChainId,
  getNativeAddress,
  NATIVE_ADDRESS_FOR_TRADING_API,
  UNCONNECTED_ADDRESS,
  getStablecoinSymbolByChain,
  getWrappedNativeAddressByChain,
  getChainAddressInfo,
  getChainFromChainId,
  SUPPORTED_CHAINS_FOR_LOCAL_DATA,
  UNISWAP_DELEGATION_ADDRESS,
} from '../../constants/chainAddresses.js';
import { STABLECOIN_DECIMALS_BY_KEY } from '../../constants/tokenKeys.js';
import { generateUnifiedRoutingQuote } from '../../services/generateUnifiedRoutingQuote.js';
import { tryOfficialTradingApiQuotePassthrough } from '../../services/tryOfficialTradingApiQuotePassthrough.js';
import { getTokenInfo } from '../../services/quoteService.blockchain.js';
import { getWrappedNativeAddress, NATIVE_TOKEN_ADDRESS, getChainAddresses } from '../../services/quoteService.addresses.js';
import type {
  ClassicQuoteData,
  DutchOrderQuoteData,
  DutchOrderV2QuoteData,
  DutchOrderV3QuoteData,
  LocalFirstShortcutsMeta,
  PriorityOrderQuoteData,
  URAQuoteResponse,
} from '../../services/quoteService.types.js';
import type { UnsignedPriorityOrderInfoJSON, UnsignedV3DutchOrderInfoJSON } from '../../services/quoteService.types.js';
import { generateLimitOrderQuote, generateOrderHash } from '../../services/quoteService.orderUtils.js';
import { DutchOrder } from '@laotl5342/uniswapx-sdk';
import { BigNumber } from '@ethersproject/bignumber';
import { parseUnits, formatUnits } from '@ethersproject/units';
// ✅ Trading API 直接使用后端 chainId，无需转换
// Trading API uses backend chainId directly, no conversion needed
import { AddressValidator } from '../../graphql/utils/validation.js';
import { currencyFromChainIdAndAddress, isNativeCurrency } from '../../graphql/utils/currencyResolver.js';
import { isNativeAssetSymbol } from '../../types/tradingApi.js';
import { Chain } from '../../types/chain.js';
import type { Chain as GraphQLChain } from '../../types/chain.js';
import { getBridgingChainsFromLocalMappings } from './config/swappableTokensConfig.js';
import { MAX_TX_HASHES_PER_REQUEST } from './config/swapsConfig.js';
import { checkApprovalService, checkApprovalLPService } from './services/approvalService.js';
// @trading-api-generator-preserve:imports-begin
import { createSwapService, getGasEstimatesForClassicQuote } from './services/swapService.js';
import { buildSwap5792Calls } from './services/swap5792Service.js';
import { buildClassicPermitDataForQuote } from './services/classicPermitDataService.js';
import { DEFAULT_GAS_STRATEGY, type GasStrategy } from './services/gasEstimates.js';
import {
  analyzeClassicQuoteInterfaceAlignment,
  narrowToClassicQuoteWithRoute,
} from './quoteClassicInterfaceAlignment.js';
import { toTradingApiClassicQuote } from './mapClassicQuoteDataToTradingApi.js';
import {
  applyProductionDefaultQuoteSlippage,
  buildUnifiedQuoteServiceRequest,
  resolveTradingApiQuoteSlippage,
} from '@uniswap/trading-api-route-types';
import {
  sendTradingApiQuoteGenerationError,
} from './handleTradingApiQuoteError.js';
import {
  emitTradingApiE2eTrace,
  emitTradingApiHandlerOutcomeE2e,
} from './tradingApiE2eTrace.js';
// @trading-api-generator-preserve:imports-end
import {
  createLPPositionService,
  increaseLPPositionService,
  decreaseLPPositionService,
  claimLPFeesService,
  claimLPRewardsService,
  migrateLPPositionService,
  LPNotImplementedError,
} from './services/lpService.js';
import { encode7702Service, Encode7702NotImplementedError, Encode7702ValidationError } from './services/walletEncode7702Service.js';
import { walletCheckDelegationService, CheckDelegationNotImplementedError } from './services/walletCheckDelegationService.js';
import { getSwapHistoryService } from './services/swapHistoryService.js';
import { getTokenInfoOnChain } from './services/onChainAnalysis.js';
import {
  extractIndicativeOutputAmount,
  resolveIndicativeQuoteRoutingType,
} from './services/indicativeQuoteHelpers.js';
import {
  isCrossChainQuote,
  resolveTradingApiQuoteRoutingType,
} from '../../services/resolveCrossChainQuoteRouting.js';
import { createOrderService } from './services/orderService.js';
import { settleLocalDutchV2AfterTradingApiOrder } from '../../services/uniswapxLocalSettlement.js';
import { createSendService } from './services/sendService.js';
import { getSwappableTokensService } from './services/swappableTokensService.js';
import { getCurrentTimestamp, generateTimestamp, deadlineFromNowUnixSec } from '../../services/time-helpers/index.js'
import { validateSlippageTolerance, validateDeadline } from './utils/validateTransactionParams.js'
import { parseAndValidateChainId, parseTxHashesQueryParam } from './utils/parseQueryParams.js'
import { generateRequestId } from '../../services/hash-helpers.js';
import { shouldAttachGasEstimatesOnQuoteResponse, getQuoteRequestDeadlineMs, getRemainingQuoteHandlerBudgetMs, getUniswapXQuoteAttemptBudgetMs } from '../../services/config/quoteDataSourceConfig.js';
import { withServiceDeadline } from '../../utils/rpcOperationTimeout.js';
import { generateNonceNumber, generateEncodedOrder } from '../../services/quoteService.orderUtils.js';
import {
  getAllSupportedChainsInfo,
  findSupportedChainInfoFromTradingApiList,
} from '../../services/chainInfoService.js';

const router = Router();

/**
 * 统一解包 body：若请求体被代理/中间件包装为 { body: string | object }，则解包到 req.body。
 * 所有带 body 的 POST 路由都会先经过此中间件，无需在各 handler 内重复解包。
 * 若 body 为 string 且 JSON.parse 失败，返回 400。
 */
router.use((req, res, next) => {
  if (req.body && typeof req.body === 'object' && 'body' in req.body) {
    const bodyValue = (req.body as { body: string | object }).body;
    if (typeof bodyValue === 'string') {
      const parsed = parseSafe(bodyValue);
      if (parsed === null) {
        res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Invalid JSON in request body',
        });
        return;
      }
      req.body = parsed;
    } else {
      req.body = bodyValue;
    }
  }
  next();
});

// 子图健康检查

/** 将 ChainId 枚举或 number 转为 number，供内部使用 */
function toChainIdNumber(value: ChainId | number): number {
  return typeof value === 'number' ? value : Number(value);
}

/**
 * 解析 api.json 中定义的可选 header x-universal-router-version（/quote、/swap、/swap_5792、/swap_7702）。
 * 合法值 '1.2' | '2.0' | '2.2.0'，默认 '2.0'。2.2.0 用于 permissioned v4 pool 路由（上游 Trading API 对齐）。
 */
function getUniversalRouterVersion(req: Request): '1.2' | '2.0' | '2.2.0' {
  const raw = req.get('x-universal-router-version')?.trim();
  if (raw === '1.2' || raw === '2.0' || raw === '2.2.0') {return raw;}
  return '2.0';
}

/** 从 URA quote 联合类型中安全取出 requestId */
function getRequestIdFromQuote(quote: URAQuoteResponse['quote']): string | undefined {
  return 'requestId' in quote ? quote.requestId : undefined;
}

/** 从 URA quote 联合类型中安全取出 permitData，返回 Trading API 的 NullablePermit 类型 */
function getPermitDataFromQuote(quote: URAQuoteResponse['quote']): QuoteResponse['permitData'] {
  if (!('permitData' in quote)) {return null;}
  const p = quote.permitData ?? null;
  return p as QuoteResponse['permitData'];
}

/**
 * Development / VALIDATE_RESPONSES=true → run OpenAPI response validation.
 * Uses Node helpers from utilities (not platform `isDevEnv` — that can stub-throw on backend).
 */
function shouldValidateTradingApiResponses(): boolean {
  return isNodeDevelopmentEnv() || readProcessEnvVar('VALIDATE_RESPONSES') === 'true'
}

/**
 * 是否在 HTTP JSON 中附带 `localFirstShortcuts`（dev/test 默认可抓包确认本地优先路径；生产需显式 QUOTE_EXPOSE_LOCAL_FIRST_SHORTCUTS）。
 */
function shouldExposeLocalFirstShortcutsOnQuoteResponse(): boolean {
  if (isNodeDevelopmentEnv() || isNodeTestEnv()) {return true;}
  if (readProcessEnvVar('VALIDATE_RESPONSES') === 'true') {return true;}
  return isTruthyProcessEnvFlag('QUOTE_EXPOSE_LOCAL_FIRST_SHORTCUTS')
}

type CanonicalMarketPrice = {
  baseToken: { chainId: number; address: string; decimals: number }
  quoteToken: { chainId: number; address: string; decimals: number }
  /** quote raw amount for 1 base token unit (10^baseDecimals). */
  pricePerBaseUnitRaw: string
}

/**
 * 将内部 UnsignedV3DutchOrderInfoJSON 映射为 Trading API 的 DutchOrderInfoV3。
 * 内部类型缺少 chainId 且 input 无 token，此处补全以与 API 定义一致。
 * chainId 使用请求体已校验的 OpenAPI `ChainId`（QuoteRequest.tokenInChainId），无需 number→enum 双断言。
 */
function mapV3OrderInfoToDutchOrderInfoV3(
  orderInfo: UnsignedV3DutchOrderInfoJSON,
  chainId: DutchOrderInfoV3['chainId'],
  inputToken: string
): DutchOrderInfoV3 {
  return {
    chainId,
    nonce: orderInfo.nonce,
    reactor: orderInfo.reactor,
    swapper: orderInfo.swapper,
    deadline: orderInfo.deadline,
    additionalValidationContract: orderInfo.additionalValidationContract,
    additionalValidationData: orderInfo.additionalValidationData,
    input: {
      ...orderInfo.input,
      token: inputToken,
    },
    outputs: orderInfo.outputs.map((o) => ({
      ...o,
      minAmount: o.minAmount,
    })),
    startingBaseFee: orderInfo.startingBaseFee,
  };
}

// GraphQL 查询：获取代币列表
// GET_TOKENS_QUERY has been moved to backend/src/graphql/queries/tokenQueries.ts
// Import it from there to ensure consistency

/**
 * Check if token approval is required
 *  * Allows the requestor to check if the `walletAddress` has the required approval to transact the `token` up to the `amount` specified. If the `walletAddress` does not have the required approval, the response will include a transaction to approve the token spend. If the `walletAddress` has the required approval, the response will return the approval with a `null` value. If the parameter `includeGasInfo` is set to `true` and an approval is needed, then the response will include both the transaction and the gas fee for the approval transaction.
 *
 * Certain tokens may require that approval be reset before approving a new spend amount. If this condition is detected for the `walletAddress` and `token`, the response will include the necessary approval cancellation in the `cancel` paragraph. When `cancel` is not applicable, the paragraph will have a `null` value.
 *
 * @route POST /v1/check_approval
 * @operationId check_approval
 * @tags Approval
 */
router.post('/v1/check_approval', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp()
  try {
    const parsed = parseTradingApiPostBody<ApprovalRequest>(req, 'ApprovalRequest')
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!)
    }
    const requestBody = parsed.data

    // Call service layer
    const response = await checkApprovalService(requestBody)

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'ApprovalResponse', 'check_approval')
    }

    const duration = getCurrentTimestamp() - startTime
    const needsApproval = response.approval != null
    getLogger().info(`check_approval endpoint completed in ${duration}ms`, {
      chainId: requestBody.chainId,
      token: requestBody.token,
      walletAddress: requestBody.walletAddress,
      amount: requestBody.amount,
      requestId: response.requestId,
      needsApproval,
      needsRevoke: response.cancel != null,
      durationMs: duration,
    })

    try {
      emitTradingApiE2eTrace({
        req,
        url: '/api/trading/v1/check_approval',
        status: 200,
        durationMs: duration,
        code: needsApproval ? 'CHECK_APPROVAL_NEEDS_APPROVAL' : 'CHECK_APPROVAL_NOT_NEEDED',
        message: needsApproval
          ? 'check_approval returned ERC-20 approval calldata'
          : 'check_approval returned approval:null',
        requestId: response.requestId,
        severity: 'warn',
        spanName: 'Check approval',
        spanOp: 'check_approval',
        context: {
          chainId: requestBody.chainId,
          token: requestBody.token,
          walletAddress: requestBody.walletAddress,
          amount: requestBody.amount,
          needsApproval,
          needsRevoke: response.cancel != null,
          durationMs: duration,
        },
      })
    } catch {
      // Best-effort E2E trace only.
    }

    return res.status(200).json(response)
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime
    getLogger().error(`Error in check_approval endpoint (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      body: req.body,
    })

    try {
      emitTradingApiE2eTrace({
        req,
        url: '/api/trading/v1/check_approval',
        status: 500,
        durationMs: duration,
        code: 'CHECK_APPROVAL_FAILED',
        message: error instanceof Error ? error.message : 'check_approval failed',
        requestId: `check_approval_error_${startTime}`,
        severity: 'error',
        spanName: 'Check approval',
        spanOp: 'check_approval',
        context: {
          durationMs: duration,
        },
      })
    } catch {
      // Best-effort E2E trace only.
    }

    if (error instanceof Error) {
      // Map specific error messages to appropriate error codes
      if (error.message.includes('Missing required fields')) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: error.message,
        })
      }
      if (error.message.includes('Invalid address format')) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: error.message,
        })
      }
      if (error.message.includes('Failed to fetch token decimals')) {
        return res.status(400).json({
          errorCode: 'TokenError',
          detail: error.message,
        })
      }
      if (error.message.includes('Failed to check token allowance')) {
        return res.status(500).json({
          errorCode: 'BlockchainError',
          detail: error.message,
        })
      }
      if (error.message.includes('RPC provider not configured')) {
        return res.status(500).json({
          errorCode: 'BlockchainError',
          detail: error.message,
        })
      }
      if (error.message.includes('request deadline exceeded') || error.message.includes('timeout')) {
        return res.status(504).json({
          errorCode: 'RequestDurationLimitReached',
          detail: error.message,
        })
      }

      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      })
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    })
  }
})


/**
 * Get a quote
 *  * Requests a quote according to the specified swap parameters. This endpoint may be used to get a quote for a swap, a bridge, or a wrap/unwrap. The resulting response includes a quote for the swap and the proposed route by which the quote was achieved. The response will also include estimated gas fees for the proposed quote route. If the proposed route is via a Uniswap Protocol pool, the response may include a permit2 message for the swapper to sign prior to making a /swap request. The proposed route will also be simulated. If the simulation fails, the response will include an error message or `txFailureReason`.
 *
 * Certain routing options may be whitelisted by the requestor through the use of the `protocols` field. Further, the requestor may ask for the best price route or for the fastest price route through the 'routingPreference' field. Note that the fastest price route refers to the speed with which a quote is returned, not the number of transactions that may be required to get from the input token and chain to the output token and chain. Further note that all `routingPreference` values except for `FASTEST` and `BEST_PRICE` are deprecated. For more information on the `protocols` and `routingPreference` fields, see the [Token Trading Workflow](https://uniswap-docs.readme.io/reference/trading-flow#swap-routing) explanation of Swap Routing.
 *
 * API integrators using this API for the benefit of customer end users may request a service fee be taken from the output token and deposited to a fee collection address. To request this, please reach out to your Uniswap Labs contact. This optional fee is associated to the API key and is always taken from the output token. Note if there is a fee and the `type` is `EXACT_INPUT`, the output amount quoted will **not** include the fee subtraction. If there is a fee and the `type` is `EXACT_OUTPUT`, the input amount quoted will **not** include the fee addition. Instead, in both cases, the fee will be recorded in the `portionBips` and `portionAmount` fields.
 *
 * @route POST /v1/quote
 * @operationId aggregator_quote
 * @tags Quote
 */
router.post('/v1/quote', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  const requestId = generateRequestId('quote');
  const timings: { validationMs?: number; chainAddressesMs?: number; generateQuoteMs?: number; gasEstimatesMs?: number; responseBuildMs?: number } = {};
  getLogger().info('POST /v1/quote start', {
    requestId,
    tokenInChainId: req.body?.tokenInChainId,
    tokenOutChainId: req.body?.tokenOutChainId,
    routingPreference: req.body?.routingPreference,
    type: req.body?.type,
    isUSDQuote: (req.body as { isUSDQuote?: boolean } | undefined)?.isUSDQuote,
  });
  try {
    const universalRouterVersion = getUniversalRouterVersion(req);
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('x-universal-router-version', { universalRouterVersion });
    }
    const parsed = parseTradingApiPostBody<QuoteRequest>(req, 'QuoteRequest');
    if (!parsed.success) {
      getLogger().warn('POST /v1/quote validation failed', { requestId, detail: parsed.error });
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const officialPassthrough = await tryOfficialTradingApiQuotePassthrough('quote', req, requestBody);
    if (officialPassthrough?.handled) {
      return res.status(officialPassthrough.status).json(officialPassthrough.body);
    }

    // 金额下界：必须 > 0（schema 仅校验为非负整数串）
    if (!requestBody.amount || requestBody.amount === '0') {
      getLogger().warn('POST /v1/quote invalid amount', { requestId, amount: requestBody.amount });
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'amount must be a positive integer string',
      });
    }

    // 校验滑点（与前端 constants/transactions.ts 界限一致）
    if (requestBody.slippageTolerance != null) {
      const slippageResult = validateSlippageTolerance(requestBody.slippageTolerance)
      if (!slippageResult.valid) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: slippageResult.error,
        })
      }
    }

    // Convert Trading API QuoteRequest to quoteService QuoteRequest
    // Determine routing type from request
    let routingType: 'CLASSIC' | 'DUTCH_LIMIT' | 'DUTCH_V2' | 'DUTCH_V3' | 'PRIORITY' | 'BRIDGE' | 'LIMIT_ORDER' | 'WRAP' | 'UNWRAP' = 'CLASSIC'

    // Check if this is a wrap/unwrap operation (native token <-> wrapped native)
    const wrappedAddress = await getWrappedNativeAddress(toChainIdNumber(requestBody.tokenInChainId))
    const nativeAddress = NATIVE_TOKEN_ADDRESS

    // ✅ Use AddressValidator.validateChainFromChainId to validate chainId from external request
    // This ensures chainId is valid and converts it to a validated Chain enum value
    const chainId = toChainIdNumber(requestBody.tokenInChainId)
    let chain: GraphQLChain
    try {
      chain = AddressValidator.validateChainFromChainId(chainId, 'tokenInChainId')
    } catch (error) {
      if (error instanceof AddressValidator.ValidationError) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: error.message,
        })
      }
      throw error
    }

    // ✅ tokenOutChainId：与 tokenIn 同级的 GraphQL / 后端链校验（跨链 quote 时两端 chainId 都必须合法）
    const tokenOutChainIdNum = toChainIdNumber(requestBody.tokenOutChainId)
    try {
      AddressValidator.validateChainFromChainId(tokenOutChainIdNum, 'tokenOutChainId')
    } catch (error) {
      if (error instanceof AddressValidator.ValidationError) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: error.message,
        })
      }
      throw error
    }

    // ✅ Swap quote only for chains with Uniswap pools (excludes e.g. Solana)
    if (!SUPPORTED_CHAINS_FOR_LOCAL_DATA.includes(chain)) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: `Swap quote is not supported for chain "${chain}". This chain has no Uniswap pools. Use supported EVM chains only.`,
      })
    }

    // ✅ Use AddressValidator.normalizeToken for accurate token address/symbol mapping
    // This handles NATIVE placeholder, native asset symbols (ETH, MATIC, BNB, AVAX, MON), stablecoin symbols (USDC, USDT, etc.), and regular addresses
    // normalizeToken now automatically supports native asset symbols (Uniswap Routing API format)
    const mappedTokenIn = AddressValidator.normalizeToken(chain, requestBody.tokenIn) || AddressValidator.normalizeNative(chain, requestBody.tokenIn) || requestBody.tokenIn
    const mappedTokenOut = AddressValidator.normalizeToken(chain, requestBody.tokenOut) || AddressValidator.normalizeNative(chain, requestBody.tokenOut) || requestBody.tokenOut
    const chainNativeAddress = AddressValidator.getNativeAddress(chain) || nativeAddress
    // Fix: Remove invalid usage of NATIVE_CHAIN_ID ("NATIVE" is not a valid Chain type argument)
    // If you need to reference the native address for this chain, use chainNativeAddress
    // If you need to check if a token is the native one for this chain, compare token to chainNativeAddress below
    // Example utility for later use:
    // const isNative = (token: string) => token === chainNativeAddress

    // ✅ Check if input is a native asset symbol (ETH, MATIC, BNB, AVAX, MON) for better logging
    const isTokenInNativeAssetSymbol = isNativeAssetSymbol(requestBody.tokenIn)
    const isTokenOutNativeAssetSymbol = isNativeAssetSymbol(requestBody.tokenOut)

    // ✅ Use AddressValidator.isStablecoin and AddressValidator.getStablecoin to detect and identify stablecoins for better logging
    const isTokenInStablecoin = mappedTokenIn ? AddressValidator.isStablecoin(mappedTokenIn, chain) : false
    const isTokenOutStablecoin = mappedTokenOut ? AddressValidator.isStablecoin(mappedTokenOut, chain) : false

    // ✅ 仅 VERBOSE_LOGS 时记录 native/stablecoin 检测，合并为一次 debug，减少重复与噪音
    if (process.env.VERBOSE_LOGS === 'true' && (isTokenInNativeAssetSymbol || isTokenOutNativeAssetSymbol || isTokenInStablecoin || isTokenOutStablecoin)) {
      const stablecoinInfo: { tokenIn?: string; tokenOut?: string } = {}
      if (isTokenInStablecoin && mappedTokenIn) {stablecoinInfo.tokenIn = getStablecoinSymbolByChain(chain, mappedTokenIn)}
      if (isTokenOutStablecoin && mappedTokenOut) {stablecoinInfo.tokenOut = getStablecoinSymbolByChain(chain, mappedTokenOut)}
      getLogger().debug('Quote request token detection', {
        chainId,
        chain,
        tokenIn: requestBody.tokenIn,
        tokenOut: requestBody.tokenOut,
        mappedTokenIn,
        mappedTokenOut,
        isTokenInNativeAssetSymbol,
        isTokenOutNativeAssetSymbol,
        isTokenInStablecoin,
        isTokenOutStablecoin,
        ...stablecoinInfo,
      })
    }

    timings.validationMs = getCurrentTimestamp() - startTime
    // ✅ Use getChainAddresses to get chain-specific addresses (Permit2, Reactor) for quote processing
    const tBeforeChainAddresses = getCurrentTimestamp()
    const tokenAddress = mappedTokenIn || mappedTokenOut || undefined
    const chainAddresses = await getChainAddresses(chainId, tokenAddress)
    timings.chainAddressesMs = getCurrentTimestamp() - tBeforeChainAddresses
    getLogger().debug('Quote request chain addresses', {
      chainId,
      permit2Address: chainAddresses.permit2Address,
      reactor: chainAddresses.reactor,
    })

    // ✅ Native detection: 先解析为 Currency，再按 isNativeCurrency 精准分支（与 getLogoUrlForToken、quote、convert 一致）
    const nativePlaceholderLower = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
    const isTokenInNativePlaceholder = requestBody.tokenIn?.toLowerCase() === nativePlaceholderLower
    const isTokenOutNativePlaceholder = requestBody.tokenOut?.toLowerCase() === nativePlaceholderLower
    const wrappedNativeIn = (await getWrappedNativeAddressByChainId(toChainIdNumber(requestBody.tokenInChainId))).toLowerCase()
    const wrappedNativeOut = (await getWrappedNativeAddressByChainId(toChainIdNumber(requestBody.tokenOutChainId))).toLowerCase()
    const isTokenInWrappedNative = requestBody.tokenIn?.toLowerCase() === wrappedNativeIn
    const isTokenOutWrappedNative = requestBody.tokenOut?.toLowerCase() === wrappedNativeOut
    const currencyIn = currencyFromChainIdAndAddress(toChainIdNumber(requestBody.tokenInChainId), mappedTokenIn ?? undefined)
    const currencyOut = currencyFromChainIdAndAddress(toChainIdNumber(requestBody.tokenOutChainId), mappedTokenOut ?? undefined)
    const isTokenInNative = (currencyIn !== null && isNativeCurrency(currencyIn)) ||
                            mappedTokenIn === chainNativeAddress ||
                            mappedTokenIn === nativeAddress ||
                            AddressValidator.isNativePlaceholder(requestBody.tokenIn) ||
                            isTokenInNativeAssetSymbol ||
                            isTokenInNativePlaceholder ||
                            isTokenInWrappedNative
    const isTokenOutNative = (currencyOut !== null && isNativeCurrency(currencyOut)) ||
                             mappedTokenOut === chainNativeAddress ||
                             mappedTokenOut === nativeAddress ||
                             AddressValidator.isNativePlaceholder(requestBody.tokenOut) ||
                             isTokenOutNativeAssetSymbol ||
                             isTokenOutNativePlaceholder ||
                             isTokenOutWrappedNative

    const isWrap = isTokenInNative && (mappedTokenOut?.toLowerCase() ?? '') === (wrappedAddress?.toLowerCase() ?? '')
    const isUnwrap = (mappedTokenIn?.toLowerCase() ?? '') === (wrappedAddress?.toLowerCase() ?? '') && isTokenOutNative

    // Shared production rule: WRAP/UNWRAP → cross-chain BRIDGE → same-chain preference (FASTEST/UNISWAPX/CLASSIC)
    routingType = resolveTradingApiQuoteRoutingType({
      tokenInChainId: chainId,
      tokenOutChainId: tokenOutChainIdNum,
      isWrap,
      isUnwrap,
      routingPreference: requestBody.routingPreference,
      protocols: requestBody.protocols,
    })

    // ✅ 语义约定（与 token-list-bridge-utils verify.ts / types 一致）：
    //    NATIVE_ADDRESS_FOR_TRADING_API (0x0000) + tokenInChainId=1 = L1 ETH（主网 1 原生），跨桥起点。
    //    请求中保留 0x0000，不替换为符号，以便 bridge/swappable 用 bridgeInfo[destChainId].tokenAddress 解析 L2。
    // protocols: user-selected quote types (V2, V3, V4, UniswapX) from frontend TradeRoutingPreferenceScreen,
    // filtered by chain in useProtocolsForChain; used to request those quote types from quoteService.
    const resolvedSlippage = applyProductionDefaultQuoteSlippage(
      resolveTradingApiQuoteSlippage(requestBody),
      { isUsdSpotQuote: requestBody.isUSDQuote === true },
    )
    const quoteServiceRequest = buildUnifiedQuoteServiceRequest({
      tokenIn: requestBody.tokenIn,
      tokenInChainId: chainId,
      tokenOut: requestBody.tokenOut,
      tokenOutChainId: tokenOutChainIdNum,
      amount: requestBody.amount,
      type: requestBody.type,
      routingType,
      protocols: requestBody.protocols,
      recipient: requestBody.swapper,
      isUSDQuote: requestBody.isUSDQuote === true,
      resolvedSlippage,
    })

    // Generate quote via unified routing provider (alpha-router | local), same as POST /api/quote
    // FASTEST (DUTCH_V2) / UNISWAPX (DUTCH_V3): fall back to CLASSIC when UniswapX path fails
    // (chain not supported, etc.) so clients always get a quote when possible.
    // Hard ceiling under frontend Trading API axios timeout (see getQuoteRequestDeadlineMs).
    const tBeforeGenerateQuote = getCurrentTimestamp()
    const quoteRequestDeadlineMs = getQuoteRequestDeadlineMs()
    const handlerDeadlineAt = performance.now() + quoteRequestDeadlineMs
    let quoteServiceResponse: URAQuoteResponse
    // DUTCH_V2 may come from routingPreference FASTEST or from protocols UNISWAPX_V2 (web default).
    const shouldFallbackUniswapXToClassic =
      routingType === 'DUTCH_V2' ||
      (requestBody.routingPreference === 'UNISWAPX' && routingType === 'DUTCH_V3')
    if (shouldFallbackUniswapXToClassic) {
      const uniswapXBudgetMs = getUniswapXQuoteAttemptBudgetMs(handlerDeadlineAt)
      try {
        quoteServiceResponse = await withServiceDeadline(
          () =>
            generateUnifiedRoutingQuote(quoteServiceRequest, {
              universalRouterVersion,
              deadlineAt: handlerDeadlineAt,
            }),
          uniswapXBudgetMs,
          'quote',
        )
      } catch (uniswapXError) {
        // Official FASTEST: UniswapX miss/timeout still returns a CLASSIC quote when one exists.
        // Share one handler SLA — do not burn a second full QUOTE_REQUEST_DEADLINE_MS on CLASSIC.
        getLogger().info(`${requestBody.routingPreference}: ${routingType} failed, falling back to CLASSIC`, {
          error: uniswapXError instanceof Error ? uniswapXError.message : String(uniswapXError),
        })
        const classicQuoteServiceRequest = buildUnifiedQuoteServiceRequest({
          tokenIn: requestBody.tokenIn,
          tokenInChainId: chainId,
          tokenOut: requestBody.tokenOut,
          tokenOutChainId: tokenOutChainIdNum,
          amount: requestBody.amount,
          type: requestBody.type,
          routingType: 'CLASSIC',
          protocols: requestBody.protocols,
          recipient: requestBody.swapper,
          isUSDQuote: requestBody.isUSDQuote === true,
          resolvedSlippage,
        })
        const remainingMs = getRemainingQuoteHandlerBudgetMs(handlerDeadlineAt)
        quoteServiceResponse = await withServiceDeadline(
          () =>
            generateUnifiedRoutingQuote(classicQuoteServiceRequest, {
              universalRouterVersion,
              deadlineAt: handlerDeadlineAt,
            }),
          remainingMs,
          'quote',
        )
      }
    } else {
      const remainingMs = getRemainingQuoteHandlerBudgetMs(handlerDeadlineAt)
      quoteServiceResponse = await withServiceDeadline(
        () =>
          generateUnifiedRoutingQuote(quoteServiceRequest, {
            universalRouterVersion,
            deadlineAt: handlerDeadlineAt,
          }),
        remainingMs,
        'quote',
      )
    }
    timings.generateQuoteMs = getCurrentTimestamp() - tBeforeGenerateQuote
    const tBeforeResponseBuild = getCurrentTimestamp()

    // Convert quoteService routing type to Trading API Routing enum
    // Note: Backend only returns 'DUTCH_LIMIT' (not 'DUTCH_V1') to match frontend expectations
    const convertRoutingType = (routing: string): Routing => {
      const routingMap: Record<string, Routing> = {
        'CLASSIC': Routing.CLASSIC,
        'DUTCH_LIMIT': Routing.DUTCH_LIMIT,
        'DUTCH_V2': Routing.DUTCH_V2,
        'DUTCH_V3': Routing.DUTCH_V3,
        'PRIORITY': Routing.PRIORITY,
        'BRIDGE': Routing.BRIDGE,
        'LIMIT_ORDER': Routing.LIMIT_ORDER,
        'WRAP': Routing.WRAP,
        'UNWRAP': Routing.UNWRAP,
      };
      return routingMap[routing] || Routing.CLASSIC;
    };

    // Convert quoteService response to Trading API QuoteResponse
    const routingEnum = convertRoutingType(quoteServiceResponse.routing);

    let quoteForResponse: Quote | DutchQuoteV3 | PriorityQuote;

    if (routingEnum === Routing.DUTCH_V3) {
      // 专门处理 DUTCH_V3，将内部 DutchOrderV3QuoteData 映射到 Trading API DutchQuoteV3
      const v3Internal = quoteServiceResponse.quote as DutchOrderV3QuoteData;
      const v3Order = v3Internal.orderInfo;
      if (!v3Order.outputs?.length) {
        getLogger().error('POST /v1/quote DUTCH_V3 response has no outputs', { requestId, routing: quoteServiceResponse.routing });
        return res.status(500).json({
          errorCode: 'QuoteGenerationError',
          detail: 'Quote response has no outputs (DUTCH_V3). Please retry or use a different route.',
        });
      }
      const v3FirstOutput = v3Order.outputs[0];

      const v3OrderInfoForApi = mapV3OrderInfoToDutchOrderInfoV3(
        v3Internal.orderInfo,
        requestBody.tokenInChainId,
        // Prefer resolved wrapped-native inputToken from quote builder (not request 0x000…0).
        v3Internal.inputToken || requestBody.tokenIn
      );
      const v3ForTradingApi: DutchQuoteV3 = {
        encodedOrder: v3Internal.encodedOrder,
        orderId: (v3Internal.orderHash || v3Internal.quoteId) as DutchQuoteV3['orderId'],
        orderInfo: v3OrderInfoForApi,
        portionBips: v3Internal.portionBips,
        portionAmount: v3Internal.portionAmount,
        portionRecipient: v3Internal.portionRecipient,
        quoteId: v3Internal.quoteId as DutchQuoteV3['quoteId'],
        slippageTolerance: Number(v3Internal.slippageTolerance) as DutchQuoteV3['slippageTolerance'],
        deadlineBufferSecs: v3Internal.deadlineBufferSecs,
        expectedAmountIn: v3Order.input.startAmount,
        expectedAmountOut: v3FirstOutput?.startAmount,
        aggregatedOutputs: v3Order.outputs.map((o) => ({
          token: o.token,
          amount: o.startAmount,
          recipient: o.recipient,
          ...(o.minAmount != null && { minAmount: o.minAmount }),
        })),
        ...(v3Internal.classicGasUseEstimateUSD != null && { classicGasUseEstimateUSD: v3Internal.classicGasUseEstimateUSD }),
      };

      quoteForResponse = v3ForTradingApi;
    } else if (routingEnum === Routing.PRIORITY) {
      // 专门处理 PRIORITY，将内部 PriorityOrderQuoteData 映射到 Trading API PriorityQuote
      const pInternal = quoteServiceResponse.quote as PriorityOrderQuoteData;

      // Trading API PriorityOrderInfo 需要 cosigner 和 chainId，内部 UnsignedPriorityOrderInfoJSON 无此二字段，在此补全
      type PriorityOrderInfoWithOptionalMeta = UnsignedPriorityOrderInfoJSON & { cosigner?: string; chainId?: number };
      const orderInfoBase = pInternal.orderInfo as PriorityOrderInfoWithOptionalMeta;
      const defaultCosigner = NATIVE_ADDRESS_FOR_TRADING_API;
      const chainIdForOrder = toChainIdNumber(requestBody.tokenInChainId);
      const orderInfoWithCosigner: PriorityQuote['orderInfo'] = {
        ...pInternal.orderInfo,
        cosigner: orderInfoBase.cosigner ?? defaultCosigner,
        chainId: orderInfoBase.chainId ?? chainIdForOrder,
      };

      const pOrder = pInternal.orderInfo;
      if (!pOrder.outputs?.length) {
        getLogger().error('POST /v1/quote PRIORITY response has no outputs', { requestId, routing: quoteServiceResponse.routing });
        return res.status(500).json({
          errorCode: 'QuoteGenerationError',
          detail: 'Quote response has no outputs (PRIORITY). Please retry or use a different route.',
        });
      }
      const pFirstOutput = pOrder.outputs[0];

      const pForTradingApi: PriorityQuote = {
        encodedOrder: pInternal.encodedOrder,
        orderId: (pInternal.orderHash || pInternal.quoteId) as PriorityQuote['orderId'],
        orderInfo: orderInfoWithCosigner,
        portionBips: pInternal.portionBips,
        portionAmount: pInternal.portionAmount,
        portionRecipient: pInternal.portionRecipient,
        quoteId: pInternal.quoteId as PriorityQuote['quoteId'],
        slippageTolerance: Number(pInternal.slippageTolerance) as PriorityQuote['slippageTolerance'],
        deadlineBufferSecs: pInternal.deadlineBufferSecs,
        expectedAmountIn: pOrder.input.amount,
        expectedAmountOut: pFirstOutput?.amount,
        aggregatedOutputs: pOrder.outputs.map((o) => ({
          token: o.token,
          amount: o.amount,
          recipient: o.recipient,
        })),
        ...(pInternal.classicGasUseEstimateUSD != null && { classicGasUseEstimateUSD: pInternal.classicGasUseEstimateUSD }),
      };

      quoteForResponse = pForTradingApi;
    } else if (routingEnum === Routing.DUTCH_V2) {
      // DUTCH_V2：补全 Trading API 要求的 orderId，并统一 slippageTolerance 为 number
      const v2Internal = quoteServiceResponse.quote as DutchOrderV2QuoteData;
      quoteForResponse = {
        ...v2Internal,
        orderId: (v2Internal.orderHash ?? v2Internal.quoteId) as string,
        slippageTolerance: Number(v2Internal.slippageTolerance),
      } as Quote;
    } else if (routingEnum === Routing.DUTCH_LIMIT) {
      // DUTCH_LIMIT (V1)：orderId 必须是密码学 orderHash，供 web orderHashes 轮询
      const v1Internal = quoteServiceResponse.quote as DutchOrderQuoteData;
      quoteForResponse = {
        ...v1Internal,
        orderId: (v1Internal.orderHash || v1Internal.quoteId) as string,
        ...(v1Internal.slippageTolerance != null && {
          slippageTolerance: Number(v1Internal.slippageTolerance),
        }),
      } as Quote;
    } else {
      // 其他路由类型保持简化映射（CLASSIC、BRIDGE、WRAP/UNWRAP 等）
      const quote = quoteServiceResponse.quote;

      let classicForResponse: ClassicQuote | undefined;
      if (routingEnum === Routing.CLASSIC) {
        classicForResponse = toTradingApiClassicQuote(quote as ClassicQuoteData, {
          tokenIn: requestBody.tokenIn,
          tokenOut: requestBody.tokenOut,
          chainId: toChainIdNumber(requestBody.tokenInChainId),
        });
      }

      // Attach gasEstimates to ClassicQuote when request sends gasStrategies (same shape as Swap/Send).
      // Anvil E2E skips attachment by default (see shouldAttachGasEstimatesOnQuoteResponse) — swap still estimates gas.
      if (routingEnum === Routing.CLASSIC && classicForResponse) {
        const attachGasEstimatesByEnv = shouldAttachGasEstimatesOnQuoteResponse()
        const quoteRequestWithGas = requestBody as QuoteRequest & { gasStrategies?: GasStrategy[] };
        const rawGasStrategies = (req.body as { gasStrategies?: unknown })?.gasStrategies
        const requestExplicitlyAsksGasEstimates =
          (Array.isArray(rawGasStrategies) && rawGasStrategies.length > 0) ||
          (!!quoteRequestWithGas.gasStrategies && quoteRequestWithGas.gasStrategies.length > 0)
        const shouldAttachGasEstimates = attachGasEstimatesByEnv && requestExplicitlyAsksGasEstimates
        const gasStrategies: GasStrategy[] =
          requestExplicitlyAsksGasEstimates
            ? (quoteRequestWithGas.gasStrategies ?? [DEFAULT_GAS_STRATEGY])
            : [DEFAULT_GAS_STRATEGY];
        const sender =
          classicForResponse.swapper ??
          (requestBody as QuoteRequest & { swapper?: string }).swapper ??
          UNCONNECTED_ADDRESS;
        const chainIdNum = toChainIdNumber(requestBody.tokenInChainId);
        const tBeforeGasEstimates = getCurrentTimestamp()
        if (shouldAttachGasEstimates) {
          try {
            const gasEstimates = await getGasEstimatesForClassicQuote(
              classicForResponse,
              sender,
              chainIdNum,
              gasStrategies,
              requestBody.isUSDQuote === true ? { isUsdSpotQuote: true } : undefined
            );
            if (gasEstimates.length > 0) {
              classicForResponse = { ...classicForResponse, gasEstimates };
            }
          } catch (gasErr) {
            getLogger().warn('POST /v1/quote', 'Failed to attach gasEstimates to ClassicQuote', {
              requestId,
              error: gasErr instanceof Error ? gasErr.message : String(gasErr),
            });
          } finally {
            timings.gasEstimatesMs = getCurrentTimestamp() - tBeforeGasEstimates
          }
        } else {
          getLogger().debug('POST /v1/quote', 'skip gasEstimates (local-first)', {
            requestId,
            useLocalOnly: process.env.USE_LOCAL_ONLY,
            quoteAttachGasEstimates: process.env.QUOTE_ATTACH_GAS_ESTIMATES,
          })
          timings.gasEstimatesMs = getCurrentTimestamp() - tBeforeGasEstimates
        }
      }

      quoteForResponse = (classicForResponse ?? quote) as Quote;
    }

    // Frontend uses response.routing as the API discriminant: getClassicQuoteFromResponse uses
    // response.routing === Routing.CLASSIC; computeRoutes only processes when routing === CLASSIC.
    // For limit order UI: provide market price for 1 base unit (human-readable scale) so frontend
    // can show "1 ETH = X USDC" without quoting 1 wei (which rounds wrong).
    let marketPricePerBaseUnitQuoteRaw: string | undefined
    let marketPrice: CanonicalMarketPrice | undefined
    if (routingEnum === Routing.CLASSIC) {
      const c = quoteForResponse as ClassicQuoteData
      // Prefer canonical value produced by quoteService to keep a single source of truth.
      if (c.marketPrice?.pricePerBaseUnitRaw) {
        marketPricePerBaseUnitQuoteRaw = c.marketPrice.pricePerBaseUnitRaw
        marketPrice = {
          baseToken: {
            chainId: c.marketPrice.baseToken.chainId,
            address: c.marketPrice.baseToken.address,
            decimals: c.marketPrice.baseToken.decimals,
          },
          quoteToken: {
            chainId: c.marketPrice.quoteToken.chainId,
            address: c.marketPrice.quoteToken.address,
            decimals: c.marketPrice.quoteToken.decimals,
          },
          pricePerBaseUnitRaw: marketPricePerBaseUnitQuoteRaw,
        }
      } else {
        const route = c.route
        const amountStr = c.amount
        const quoteStr = c.quote
        if (
          route?.[0]?.[0]?.tokenIn?.decimals != null &&
          amountStr &&
          quoteStr &&
          BigInt(amountStr) > 0n
        ) {
          const baseDecimals = Number(route[0][0].tokenIn.decimals)
          const lastHop = route[route.length - 1]
          const quoteDecimals = Number(lastHop[lastHop.length - 1].tokenOut.decimals)
          const oneBaseRaw = 10n ** BigInt(baseDecimals)
          const amount = BigInt(amountStr)
          const quote = BigInt(quoteStr)
          marketPricePerBaseUnitQuoteRaw = ((oneBaseRaw * quote) / amount).toString()
          marketPrice = {
            baseToken: {
              chainId: Number(requestBody.tokenInChainId),
              address: String(requestBody.tokenIn),
              decimals: baseDecimals,
            },
            quoteToken: {
              chainId: Number(requestBody.tokenOutChainId),
              address: String(requestBody.tokenOut),
              decimals: quoteDecimals,
            },
            pricePerBaseUnitRaw: marketPricePerBaseUnitQuoteRaw,
          }
        }
      }
    }

    let permitDataForResponse = getPermitDataFromQuote(quoteServiceResponse.quote);
    let permitSignatureForResponse: string | undefined;
    if (!permitDataForResponse && routingEnum === Routing.CLASSIC) {
      try {
        const built = await buildClassicPermitDataForQuote({
          requestBody,
          classicQuote: quoteForResponse as ClassicQuote,
          universalRouterVersion,
        });
        if (built) {
          permitDataForResponse = built.permitData;
          permitSignatureForResponse = built.permitSignature;
        }
      } catch (permitErr) {
        getLogger().warn('POST /v1/quote', 'Failed to build CLASSIC permitData', {
          requestId,
          error: permitErr instanceof Error ? permitErr.message : String(permitErr),
        });
      }
    }

    const response: QuoteResponse & {
      marketPricePerBaseUnitQuoteRaw?: string;
      marketPrice?: CanonicalMarketPrice;
      localFirstShortcuts?: LocalFirstShortcutsMeta;
      /** Local fork: connect-flow signature reusable for PERMIT2_PERMIT without a second wallet sign. */
      permitSignature?: string;
    } = {
      requestId:
        getRequestIdFromQuote(quoteServiceResponse.quote) ??
        `req_${generateTimestamp('iso')}_${Math.random().toString(36).slice(2, 11)}`,
      quote: quoteForResponse,
      routing: routingEnum,
      permitData: permitDataForResponse,
      ...(permitSignatureForResponse ? { permitSignature: permitSignatureForResponse } : {}),
      ...(marketPricePerBaseUnitQuoteRaw != null && { marketPricePerBaseUnitQuoteRaw }),
      ...(marketPrice != null && { marketPrice }),
      ...(shouldExposeLocalFirstShortcutsOnQuoteResponse() && quoteServiceResponse.localFirstShortcuts
        ? { localFirstShortcuts: quoteServiceResponse.localFirstShortcuts }
        : {}),
    };

    timings.responseBuildMs = getCurrentTimestamp() - tBeforeResponseBuild

    // Dev / CI: compare classic route endpoints to request tokenIn/tokenOut (frontend validateTrade parity).
    // Optimism canonical USDC: `quoteService` already drops USDC.e-only pools when the request uses interface USDC (see filterPoolsPreferOptimismCanonicalUsdc).
    // Set QUOTE_INTERFACE_ALIGNMENT_CHECK=true — logs only here; does not rewrite the quote (unsafe without rebuilding calldata).
    if (process.env.QUOTE_INTERFACE_ALIGNMENT_CHECK === 'true') {
      const classicWithRoute = narrowToClassicQuoteWithRoute(quoteForResponse, routingEnum)
      if (classicWithRoute) {
        const alignment = analyzeClassicQuoteInterfaceAlignment({
          tokenInChainId: toChainIdNumber(requestBody.tokenInChainId),
          tokenOutChainId: toChainIdNumber(requestBody.tokenOutChainId),
          tokenIn: String(requestBody.tokenIn),
          tokenOut: String(requestBody.tokenOut),
          route: classicWithRoute.route,
        })
        if (!alignment.ok) {
          getLogger().warn('POST /v1/quote', 'interface_alignment', 'Classic route vs request token mismatch', {
            requestId,
            issues: alignment.issues,
          })
        }
      }
    }

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'QuoteResponse', 'aggregator_quote');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`aggregator_quote completed in ${duration}ms`, {
      requestId,
      routing: quoteServiceResponse.routing,
      durationMs: duration,
      timing: timings,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/quote',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? requestId,
      spanName: 'Trading quote',
      spanOp: 'trading.quote',
      kind: 'quote',
      success: true,
      context: { routing: quoteServiceResponse.routing },
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().error(`Error in aggregator_quote (${duration}ms)`, {
      requestId,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/quote',
      status: 500,
      durationMs: duration,
      requestId,
      spanName: 'Trading quote',
      spanOp: 'trading.quote',
      kind: 'quote',
      success: false,
      message: errorMessage,
    });

    sendTradingApiQuoteGenerationError(res, error, 'InternalServerError');
    return res;
  }
});


/**
 * Create a gasless order
 *  * The order endpoint is used to submit a UniswapX intent. If the `routing` field in the response to a quote is any of `DUTCH_V2`, `DUTCH_V3`, or `PRIORITYQUOTE` this endpoint is used to submit your order to the UniswapX protocol to be filled by the filler network. These orders are gasless because the filler will pay the gas to complete the transaction.
 *
 * The order will be validated and, if valid, will be submitted to the filler network. The network will try to fill the order at the quoted `startAmount`. If the order is not filled at the `startAmount` by the `deadline`, the amount will start decaying until the `endAmount` is reached. The order will remain `open` until it is either filled, canceled, or has expired by remaining unfilled beyond the `decayEndTime`.
 *
 * For simplicity, the order request is identical to the quote response except for the addition of the signed permit.
 *
 * @route POST /v1/order
 * @operationId post_order
 * @tags Order
 */
router.post('/v1/order', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    const parsed = parseTradingApiPostBody<OrderRequest>(req, 'OrderRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    // Create order using order service
    const response = await createOrderService(requestBody);

    // Production web posts DUTCH_V2 via Trading API `/v1/order` (saga `submitOrder`).
    // Local stacks cosign + Anvil-fill the same way gateway `/rfq` does.
    if (response.orderId) {
      await settleLocalDutchV2AfterTradingApiOrder(response.orderId)
    }

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'OrderResponse', 'post_order');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`post_order completed in ${duration}ms`);

    return res.status(201).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in post_order (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Get gasless orders
 *  * Retrieve one or more gasless orders filtered, optionally filered by query param(s). The request must at minimum include one of the following parameters: `orderId`, `orderIds`, `orderStatus`, `swapper`, or `filler`.
 *
 * @route GET /v1/orders
 * @operationId get_order
 * @tags Order
 */
router.get('/v1/orders', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {
    const orderType: string | undefined = (req.query.orderType) as string | undefined;
    const orderId: string | undefined = (req.query.orderId) as string | undefined;
    // 与前端一致：前端 fetchOrders 传 query.orderIds = orderIds.join(',')；若客户端传数组则归一为逗号字符串
    const orderIdsRaw = req.query.orderIds;
    const orderIds: string | undefined =
      orderIdsRaw === undefined || orderIdsRaw === ''
        ? undefined
        : Array.isArray(orderIdsRaw)
          ? (orderIdsRaw as string[]).map((s) => String(s).trim()).filter(Boolean).join(',')
          : String(orderIdsRaw).trim() || undefined;
    const limit: number | undefined = req.query.limit ? parseInt(req.query.limit as string) : undefined;
    const orderStatus: string | undefined = (req.query.orderStatus) as string | undefined;
    const swapper: string | undefined = (req.query.swapper) as string | undefined;
    const sortKey: string | undefined = (req.query.sortKey) as string | undefined;
    const sort: string | undefined = (req.query.sort) as string | undefined;
    const filler: string | undefined = (req.query.filler) as string | undefined;
    const cursor: string | undefined = (req.query.cursor) as string | undefined;


    // Get orders using order service
    const { getOrdersService } = await import('./services/orderService.js');
    const response = getOrdersService({
      orderId,
      orderIds,
      orderStatus,
      orderType,
      swapper,
      filler,
      limit,
      cursor,
      sortKey,
      sort,
    });

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'GetOrdersResponse', 'get_order');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`get_order completed in ${duration}ms`);

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in get_order (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Create swap calldata
 *  * Create the calldata for a swap transaction (including wrap/unwrap) against the Uniswap Protocols. If the `quote` parameter includes the fee parameters, then the calldata will include the fee disbursement. The gas estimates will be **more precise** when the the response calldata would be valid if submitted on-chain.
 *
 * @route POST /v1/swap
 * @operationId create_swap_transaction
 * @tags Swap
 */
router.post('/v1/swap', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {
    const universalRouterVersion = getUniversalRouterVersion(req);
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('x-universal-router-version', { universalRouterVersion });
    }
    const parsed = parseTradingApiPostBody<CreateSwapRequest>(req, 'CreateSwapRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    // 校验截止时间（与 server/constants/transactions 一致，请求体 deadline 为 unix 秒）
    if (requestBody.deadline != null) {
      const deadlineResult = validateDeadline(requestBody.deadline)
      if (!deadlineResult.valid) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: deadlineResult.error,
        })
      }
    }

    // Create swap transaction using swap service
    const response = await createSwapService(requestBody, { universalRouterVersion });

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'CreateSwapResponse', 'create_swap_transaction');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`create_swap_transaction completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/swap',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `swap_${startTime}`,
      spanName: 'Trading swap',
      spanOp: 'trading.swap',
      kind: 'swap',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in create_swap_transaction (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/swap',
      status: 500,
      durationMs: duration,
      requestId: `swap_error_${startTime}`,
      spanName: 'Trading swap',
      spanOp: 'trading.swap',
      kind: 'swap',
      success: false,
      message: error instanceof Error ? error.message : 'create_swap_transaction failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * 从 query 解析 GET /v1/swaps 参数，与前端实际查询参数名称与类型一致。
 * 前端：fetchSwaps(params: { txHashes: TransactionHash[]; chainId: ChainId }) → query 仅含 txHashes、chainId。
 * OpenAPI：transactionHashesParam（form / explode:false）或重复 key 的 string[]。
 * @param source 请求 query（仅读取 txHashes、chainId）
 * @returns { txHashes: string[], chainId: string } 或 null（必填项缺失时）
 */
function parseSwapsParams(source: Record<string, unknown>): { txHashes: string[]; chainId: string } | null {
  const txHashesParam = source.txHashes
  const chainIdParam = source.chainId != null ? String(source.chainId).trim() : ''
  if (txHashesParam === undefined || txHashesParam === '' || !chainIdParam) {return null}
  const txHashesArray = parseTxHashesQueryParam(txHashesParam)
  if (txHashesArray.length === 0) {return null}
  return { txHashes: txHashesArray, chainId: chainIdParam }
}

/**
 * Get swaps status
 * Get the status of a swap or bridge transactions.
 * 与前端实际查询参数一致：仅 txHashes、chainId（TradingApiClient.fetchSwaps 同名字段与类型）。
 *
 * @route GET /v1/swaps
 * @operationId get_swaps
 * @tags Swap
 */
router.get('/v1/swaps', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {
    const params = parseSwapsParams(req.query as Record<string, unknown>)
    if (!params) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'txHashes and chainId are required (same as frontend fetchSwaps: { txHashes: TransactionHash[]; chainId: ChainId })',
      });
    }

    const { txHashes: txHashesArray, chainId: chainIdParam } = params

    if (txHashesArray.length > MAX_TX_HASHES_PER_REQUEST) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: `Too many transaction hashes. Maximum ${MAX_TX_HASHES_PER_REQUEST} per request.`,
      });
    }

    // ✅ 使用统一 helper 解析并校验 chainId（返回 OpenAPI Trading API ChainId）
    let validatedChainId: ChainId
    try {
      const { tradingApiChainId } = parseAndValidateChainId(chainIdParam, 'chainId')
      validatedChainId = tradingApiChainId
    } catch (error) {
      if (error instanceof AddressValidator.ValidationError) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: error.reason ?? error.message,
        })
      }
      throw error
    }

    // Get swap history using swap history service
    const response = await getSwapHistoryService(txHashesArray, validatedChainId);

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'GetSwapsResponse', 'get_swaps');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`get_swaps completed in ${duration}ms`);

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in get_swaps (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Get an indicative quote
 *  * Deprecated. Instead, use the /quote endpoint and specify the `routingPreference` parameter.  with value of `FASTEST`. See the Token Trading Workflow page for more details.
 *
 * This endpoint receives a fast indicative quote according to the provided details. The quote will not include any gas or fee information.
 *
 * @route POST /v1/indicative_quote
 * @operationId indicative_quote
 * @tags IndicativeQuote
 */
router.post('/v1/indicative_quote', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    const parsed = parseTradingApiPostBody<IndicativeQuoteRequest>(req, 'IndicativeQuoteRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const officialPassthrough = await tryOfficialTradingApiQuotePassthrough('indicative_quote', req, requestBody);
    if (officialPassthrough?.handled) {
      return res.status(officialPassthrough.status).json(officialPassthrough.body);
    }

    // 验证必需字段
    if (!requestBody.tokenIn || !requestBody.tokenOut || !requestBody.amount || !requestBody.type) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'Missing required fields: tokenIn, tokenOut, amount, type',
      });
    }
    if (requestBody.amount === '0') {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'amount must be a positive integer string',
      });
    }

    const requestId = generateRequestId('req');

    const tokenInChainId = requestBody.tokenInChainId || 1;
    const tokenOutChainId = requestBody.tokenOutChainId || 1;
    // 与 POST /v1/quote 生产路径一致：跨链 → BRIDGE（Across），同链 → CLASSIC
    const indicativeRoutingType = resolveIndicativeQuoteRoutingType(tokenInChainId, tokenOutChainId);

    // 使用 generateUnifiedRoutingQuote（与 POST /api/quote 同 provider：alpha-router | local）
    const quoteServiceRequest = {
      tokenIn: requestBody.tokenIn,
      tokenInChainId,
      tokenOut: requestBody.tokenOut,
      tokenOutChainId,
      amount: requestBody.amount,
      type: requestBody.type,
      configs: [
        {
          routingType: indicativeRoutingType,
          protocols: [],
          recipient: UNCONNECTED_ADDRESS,
          enableFeeOnTransferFeeFetching: true,
        },
      ],
    };

    try {
      const indicativeDeadlineMs = getQuoteRequestDeadlineMs()
      const deadlineAt = performance.now() + indicativeDeadlineMs
      const quoteServiceResponse = await withServiceDeadline(
        () =>
          generateUnifiedRoutingQuote(quoteServiceRequest, {
            universalRouterVersion: getUniversalRouterVersion(req),
            deadlineAt,
            // Indicative only needs amounts — do not escalate mixed V4 locals to SOR for calldata
            // (that path often burns the full ~8.5s SLA → 500).
            requireExecutableCalldata: false,
          }),
        indicativeDeadlineMs,
        'indicative_quote',
      );

      // 提取报价信息（CLASSIC quote 或 BRIDGE output.amount）
      const inputAmount = requestBody.amount;
      const outputAmount = extractIndicativeOutputAmount(quoteServiceResponse);

      // 获取代币信息（简化版本，仅返回基本信息）
      const tokenInInfo = await getTokenInfoOnChain(requestBody.tokenIn, requestBody.tokenInChainId || 1);
      const tokenOutInfo = await getTokenInfoOnChain(requestBody.tokenOut, requestBody.tokenOutChainId || 1);

      const response: IndicativeQuoteResponse = {
        requestId,
        input: {
          token: requestBody.tokenIn,
          amount: inputAmount,
          decimals: tokenInInfo?.decimals || 18,
          symbol: tokenInInfo?.symbol || '',
        } as IndicativeQuoteToken,
        output: {
          token: requestBody.tokenOut,
          amount: outputAmount,
          decimals: tokenOutInfo?.decimals || 18,
          symbol: tokenOutInfo?.symbol || '',
        } as IndicativeQuoteToken,
        type: requestBody.type as TradeType,
      };

      // Validate response in development or when VALIDATE_RESPONSES=true
      if (shouldValidateTradingApiResponses()) {
        validateAndLogResponse(response, 'IndicativeQuoteResponse', 'indicative_quote');
      }

      const duration = getCurrentTimestamp() - startTime;
      getLogger().info(`indicative_quote completed in ${duration}ms`);

      return res.status(200).json(response);
    } catch (quoteError) {
      getLogger().error('Failed to generate indicative quote:', {
        error: quoteError instanceof Error ? quoteError.message : String(quoteError),
        stack: quoteError instanceof Error ? quoteError.stack : undefined,
      });
      sendTradingApiQuoteGenerationError(res, quoteError, 'QuoteGenerationError');
      return res;
    }
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in indicative_quote (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    sendTradingApiQuoteGenerationError(res, error, 'InternalServerError');
    return res;
  }
});


/**
 * Create send calldata
 *  * This endpoint will generate a calldata for a send transaction based on the inputs. The calldata may be signed by the `sender` to cause the specified `amount` of the `token` to be transfered from the `sender` to the `recipient`. The successful response always includes estimated gas for the transaction.
 *
 * @route POST /v1/send
 * @operationId create_send
 * @tags Send
 */
router.post('/v1/send', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    const parsed = parseTradingApiPostBody<CreateSendRequest>(req, 'CreateSendRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    // 验证必需字段（chainId 必填，与前端 CreateSendRequest 一致，无后端默认值）
    if (!requestBody.token || !requestBody.amount || !requestBody.sender || !requestBody.recipient) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'Missing required fields: token, amount, sender, recipient',
      });
    }
    if (requestBody.chainId === undefined || requestBody.chainId === null) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'chainId is required (same as frontend CreateSendRequest)',
      });
    }

    // Validate address format
    if (!AddressValidator.isValid(requestBody.token) || !AddressValidator.isValid(requestBody.sender) || !AddressValidator.isValid(requestBody.recipient)) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'Invalid address format',
      });
    }

    // Call service layer
    const response = await createSendService(requestBody);

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'CreateSendResponse', 'create_send');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`create_send completed in ${duration}ms`);

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in create_send (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});




/**
 * GET /v1/bridging/chains
 * Returns only the chains that have local_mappings in token-list-bridge-utils (packages/token-list-bridge-utils/src/local_mappings/*.json).
 * Frontend uses this list for "select chain", then calls swappable_tokens with targetChainId to get tokens for the selected chain.
 */
router.get('/v1/bridging/chains', (_req: Request, res: Response) => {
  const chains = getBridgingChainsFromLocalMappings()
  const payload = {
    requestId: generateRequestId(),
    chains,
  }
  if (shouldValidateTradingApiResponses()) {
    validateAndLogResponse(payload, 'BridgingChainsResponse', 'get_bridging_chains')
  }
  res.status(200).json(payload)
})

/**
 * 解析 swappable_tokens 请求参数，与前端严格一致，不得使用本地或自定义参数名。
 * 前端约定（packages/uniswap）：
 *   - useTradingApiSwappableTokensQuery.ts: SwappableTokensParams = { tokenIn: Address; tokenInChainId: ChainId }
 *   - TradingApiClient.fetchSwappableTokens: GET query 仅 tokenIn、tokenInChainId（无 token_in、chainId 等其它名）
 * 后端仅从 source 读取 source.tokenIn、source.tokenInChainId，与前端参数名完全一致。
 * React Query key: [TradingApi, path, { tokenIn, tokenInChainId }]；后端缓存键与之语义一致。
 * @param source GET 时为 req.query，POST 时为 req.body
 * @returns { tokenIn, tokenInChainId, targetChainId? } 或 null（必填项缺失）
 */
function parseSwappableTokensParams(source: Record<string, unknown>): { tokenIn: string; tokenInChainId: string; targetChainId?: number } | null {
  const tokenInRaw = source.tokenIn as string | number | undefined
  const chainIdRaw = source.tokenInChainId
  const tokenIn = tokenInRaw != null ? String(tokenInRaw).trim() : ''
  const tokenInChainId = chainIdRaw != null ? String(chainIdRaw).trim() : ''
  if (!tokenIn || !tokenInChainId) {return null}
  const targetRaw = source.targetChainId
  let targetChainId: number | undefined
  if (targetRaw != null) {
    const n = typeof targetRaw === 'number' ? targetRaw : parseInt(String(targetRaw).trim(), 10)
    if (!Number.isNaN(n) && n > 0) {targetChainId = n}
  }
  return { tokenIn, tokenInChainId, targetChainId }
}

/**
 * Get swappable / bridgable tokens
 * 请求参数与前端 SwappableTokensParams 完全一致：tokenIn（Address）、tokenInChainId（ChainId）。
 *
 * @route GET /v1/swappable_tokens
 * @operationId get_swappable_tokens
 * @tags SwappableTokens
 */
router.get('/v1/swappable_tokens', async (req: Request, res: Response) => {
  const params = parseSwappableTokensParams(req.query as Record<string, unknown>)
  if (!params) {
    return res.status(400).json({
      errorCode: 'RequestValidationError',
      detail: 'tokenIn and tokenInChainId are required',
    })
  }
  return handleSwappableTokensRequest(req, res, params)
})

/**
 * POST /v1/swappable_tokens：请求体字段与前端 SwappableTokensParams 一致（tokenIn, tokenInChainId）。
 */
router.post('/v1/swappable_tokens', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>
  const params = parseSwappableTokensParams(body)
  if (!params) {
    return res.status(400).json({
      errorCode: 'RequestValidationError',
      detail: 'tokenIn and tokenInChainId are required in body',
    })
  }
  return handleSwappableTokensRequest(req, res, params)
})

/**
 * swappable_tokens 请求处理：参数名与前端 SwappableTokensParams 一致（仅 tokenIn、tokenInChainId）。
 * 数据流：GET/POST → parseSwappableTokensParams(source) 仅读 tokenIn、tokenInChainId → 校验链与地址 → getSwappableTokensService → GetSwappableTokensResponse。
 * 供 GET 与 POST /v1/swappable_tokens 共用。
 */
async function handleSwappableTokensRequest(
  _req: Request,
  res: Response,
  params: { tokenIn: string; tokenInChainId: string; targetChainId?: number }
): Promise<void> {
  const { tokenIn: tokenInRaw, tokenInChainId: chainIdParam, targetChainId } = params
  const startTime = getCurrentTimestamp();
  try {
    // ✅ 1. tokenInChainId 必填（已由 parseSwappableTokensParams 保证）
    let finalChain: Chain
    let backendChainId: number
    let frontendChainId: number
    try {
      const parsed = parseAndValidateChainId(chainIdParam, 'tokenInChainId')
      finalChain = parsed.chain
      backendChainId = parsed.backendChainId
      frontendChainId = backendChainId
    } catch (error) {
      if (error instanceof AddressValidator.ValidationError) {
        res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: error.reason ?? error.message,
        })
        return
      }
      throw error
    }

    // ✅ 2. tokenIn 必填（已由 parseSwappableTokensParams 保证）

    const chainAddressInfo = getChainAddressInfo(finalChain)
    const defaultNativeAddress = chainAddressInfo?.nativeAddress ?? getNativeAddress(finalChain)
    const tokenInRawLower = tokenInRaw.toLowerCase()

    // ✅ 3. 先解析为 Currency，再按 isNativeCurrency 精准分支（与 getLogoUrlForToken、quote、convert 一致）
    // 与前端 bridging 一致：packages/uniswap/src/features/bridging/hooks/chains.ts 请求 swappable_tokens 时固定传 tokenIn: NATIVE_ADDRESS_FOR_TRADING_API
    const nativeForTradingApiLower = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
    const isNativeAssetSymbolResult = isNativeAssetSymbol(tokenInRaw)
    const wrappedNativeForChain = await getWrappedNativeAddressByChainId(backendChainId)
    const wrappedNativeLower = wrappedNativeForChain.toLowerCase()
    const wrappedNativeUpper = wrappedNativeForChain.toUpperCase()
    const currencyInRaw = currencyFromChainIdAndAddress(backendChainId, tokenInRawLower)
    const isNativeTokenBeforeNormalize =
      tokenInRawLower === nativeForTradingApiLower ||
      (currencyInRaw !== null && isNativeCurrency(currencyInRaw)) ||
      AddressValidator.isNativePlaceholder(tokenInRawLower) ||
      isNativeAssetSymbolResult ||
      tokenInRawLower === wrappedNativeLower ||
      tokenInRawLower === wrappedNativeUpper ||
      tokenInRawLower === defaultNativeAddress.toLowerCase()

    // ✅ 4. 规范化 tokenIn 地址（支持原生符号、稳定币符号、占位符、常规地址）
    let tokenIn: string | null =
      AddressValidator.normalizeToken(finalChain, tokenInRawLower) ||
      AddressValidator.normalizeNative(finalChain, tokenInRawLower) ||
      null

    // ✅ 如果输入是原生资产符号，记录日志以便调试
    if (isNativeAssetSymbolResult) {
      getLogger().debug('Swappable tokens request with native asset symbol', {
        tokenInRaw,
        nativeAssetSymbol: tokenInRaw,
        chain: finalChain,
        normalizedAddress: tokenIn,
      })
    }

    // ✅ 6. 再次检查规范化后的地址是否是原生代币（先解析为 Currency，再按 isNativeCurrency 精准分支）
    const currencyNorm = tokenIn ? currencyFromChainIdAndAddress(backendChainId, tokenIn) : null
    const isNativeTokenAfterNormalize = currencyNorm !== null && isNativeCurrency(currencyNorm)

    // ✅ 7. 确定最终是否是原生代币（规范化前后任一为 true 即可）
    let isNativeToken = isNativeTokenBeforeNormalize || isNativeTokenAfterNormalize

    // ✅ 7b. 包装原生视为原生：若 tokenIn 为当前链的包装原生地址（WETH/WMATIC/WBNB 等），按原生处理并统一为该链原生地址
    if (!isNativeToken && tokenIn) {
      const wrappedNativeAddress = chainAddressInfo?.wrappedAddress ?? getWrappedNativeAddressByChain(finalChain)
      if (wrappedNativeAddress && tokenIn.toLowerCase() === wrappedNativeAddress.toLowerCase()) {
        isNativeToken = true
        tokenIn = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
        getLogger().debug('Swappable tokens: treating wrapped native as native', {
          tokenInRaw: tokenInRaw || '',
          chain: finalChain,
          wrappedAddress: wrappedNativeAddress,
        })
      }
    }

    // ✅ 8. 如果是原生代币，统一使用 Trading API 约定：NATIVE_ADDRESS_FOR_TRADING_API (0x0000...)，与 NATIVE_ADDR 一致，便于缓存与响应一致
    if (isNativeToken && tokenIn) {
      tokenIn = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
    }

    // ✅ 9. 验证 tokenIn 地址格式（如果是非原生代币地址）
    // 原生代币地址已经通过 AddressValidator 处理，不需要额外验证
    if (!isNativeToken && tokenIn && !AddressValidator.isValid(tokenIn, finalChain)) {
      res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: `Invalid tokenIn address format: ${tokenInRaw || 'empty'}. Expected a valid token address or native token placeholder.`,
        tokenInRaw: tokenInRaw || null,
        normalizedTokenIn: tokenIn || null,
        chain: finalChain,
      })
      return
    }

    // ✅ 10. 如果规范化失败且不是原生代币，返回错误
    if (!tokenIn && !isNativeToken) {
      res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: `Failed to normalize tokenIn address: ${tokenInRaw || 'empty'}. Please provide a valid token address.`,
        tokenInRaw: tokenInRaw || null,
        chain: finalChain,
      })
      return
    }

    // ✅ 11. 使用 AddressValidator.isStablecoin 和 getStablecoinSymbolByChain 检测和识别稳定币
    // ✅ 统一使用 constants/chainAddresses.ts 中的 getStablecoinSymbolByChain 函数
    // Unified use of getStablecoinSymbolByChain from constants/chainAddresses.ts
    const isStablecoin = tokenIn ? AddressValidator.isStablecoin(tokenIn, finalChain) : false
    let stablecoinSymbol: string | undefined = undefined
    if (isStablecoin && tokenIn) {
      // ✅ 使用统一的函数根据地址和链获取稳定币符号
      // Use unified function to get stablecoin symbol by address and chain
      stablecoinSymbol = getStablecoinSymbolByChain(finalChain, tokenIn)
    }

    // ✅ 12. 记录请求信息（包括原生代币和稳定币检测结果）；稳定币时在同一条日志中体现，避免重复 debug
    getLogger().debug('Swappable tokens request', {
      chainName: finalChain,
      chainId: backendChainId,
      frontendChainId,
      tokenInRaw: tokenInRaw || 'NATIVE_ADDRESS_FOR_TRADING_API',
      normalizedTokenIn: tokenIn,
      isNativeToken,
      isStablecoin,
      stablecoinSymbol,
      defaultNativeAddress,
    })

    // ✅ 13. 调用服务层（使用规范化后的 tokenIn、tokenInChainId；可选 targetChainId 时仅返回该链代币，对应 local_mappings 链）
    const finalTokenIn = isNativeToken || !tokenIn
      ? NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
      : tokenIn
    const response = await getSwappableTokensService({
      tokenIn: finalTokenIn,
      tokenInChainId: backendChainId,
      targetChainId,
    })

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'GetSwappableTokensResponse', 'get_swappable_tokens')
      // Ordering validation for native tokenIn (mainnet uses official cross-network display order)
      if (isNativeToken) {
        const ordering = validateSwappableTokensResponseOrdering(response, {
          isNativeToken: true,
          tokenInChainId: backendChainId,
        })
        if (!ordering.valid) {
          getLogger().warn('Swappable tokens ordering validation failed', { errors: ordering.errors })
        }
      }
    }

    const duration = getCurrentTimestamp() - startTime
    getLogger().info(`swappable_tokens endpoint completed in ${duration}ms`, {
      chainName: finalChain,
      chainId: backendChainId,
      tokenInRaw: tokenInRaw || 'empty (defaulted to native)',
      normalizedTokenIn: tokenIn,
      isNativeToken,
      isStablecoin,
      stablecoinSymbol,
      tokenCount: response.tokens.length,
    })

    res.status(200).json(response)
    return
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().error(`Error in get_swappable_tokens (${duration}ms):`, {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
    });

    // Contract hardening: invalid token/chain combinations should be deterministic client errors, not 500.
    if (error instanceof AddressValidator.ValidationError) {
      res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: error.reason ?? error.message,
      })
      return
    }
    if (errorMessage.startsWith('Token not found on-chain:')) {
      res.status(404).json({
        errorCode: 'ResourceNotFound',
        detail: errorMessage,
      })
      return
    }
    if (errorMessage.startsWith('Invalid tokenInChainId:') || errorMessage.startsWith('Invalid tokenIn address format:')) {
      res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: errorMessage,
      })
      return
    }

    res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    })
    return
  }
}


/**
 * Get a limit order quote.
 * Get a quote for a limit order according to the provided configuration.
 *
 * @route POST /v1/limit_order_quote
 * @operationId get_limit_order_quote
 * @tags LimitOrderQuote
 */
router.post('/v1/limit_order_quote', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    const parsed = parseTradingApiPostBody<LimitOrderQuoteRequest>(req, 'LimitOrderQuoteRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    // 验证必需字段
    if (!requestBody.tokenIn || !requestBody.tokenOut || !requestBody.amount || !requestBody.type || !requestBody.swapper) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'Missing required fields: tokenIn, tokenOut, amount, type, swapper',
      });
    }
    if (requestBody.amount === '0') {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'amount must be a positive integer string',
      });
    }

    const requestId = `req_${generateTimestamp('iso')}_${Math.random().toString(36).slice(2, 11)}`;

    if (isCrossChainQuote(requestBody.tokenInChainId, requestBody.tokenOutChainId)) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'Limit orders are same-chain only. Use POST /v1/quote with routingPreference BEST_PRICE for cross-chain (BRIDGE).',
        tokenInChainId: requestBody.tokenInChainId,
        tokenOutChainId: requestBody.tokenOutChainId,
      });
    }

    // 先获取经典报价作为基础
    const quoteServiceRequest = {
      tokenIn: requestBody.tokenIn,
      tokenInChainId: requestBody.tokenInChainId,
      tokenOut: requestBody.tokenOut,
      tokenOutChainId: requestBody.tokenOutChainId,
      amount: requestBody.amount,
      type: requestBody.type,
      configs: [
        {
          routingType: 'CLASSIC' as const,
          protocols: [],
          recipient: requestBody.swapper,
          enableFeeOnTransferFeeFetching: true,
        },
      ],
    };

    try {
      const limitOrderDeadlineMs = getQuoteRequestDeadlineMs()
      const deadlineAt = performance.now() + limitOrderDeadlineMs
      const classicQuoteResponse = await withServiceDeadline(
        () =>
          generateUnifiedRoutingQuote(quoteServiceRequest, {
            universalRouterVersion: getUniversalRouterVersion(req),
            deadlineAt,
          }),
        limitOrderDeadlineMs,
        'limit_order_quote',
      );

      if (classicQuoteResponse.routing !== 'CLASSIC' || !('route' in classicQuoteResponse.quote)) {
        return res.status(500).json({
          errorCode: 'QuoteGenerationError',
          detail: 'Failed to generate classic quote for limit order',
        });
      }

      const classicQuote = classicQuoteResponse.quote as ClassicQuoteData;

      // 获取代币 decimals：与 quote 流程一致，使用 getTokenInfo（缓存 → RPC 文件 → 链上 → token list → chainAddresses 等）
      const [tokenInInfo, tokenOutInfo] = await Promise.all([
        getTokenInfo(requestBody.tokenIn, requestBody.tokenInChainId),
        getTokenInfo(requestBody.tokenOut, requestBody.tokenOutChainId),
      ]);
      let tokenInDecimals = tokenInInfo.decimals;
      let tokenOutDecimals = tokenOutInfo.decimals;
      // 稳定币 decimals 修正（与 quoteService 一致）：已知稳定币强制使用 STABLECOIN_DECIMALS_BY_KEY，避免 USDC 等被误报为 18 导致限价/展示错误
      const chainIn = getChainFromChainId(requestBody.tokenInChainId);
      const chainOut = getChainFromChainId(requestBody.tokenOutChainId);
      if (chainIn) {
        const keyIn = getStablecoinSymbolByChain(chainIn, requestBody.tokenIn);
        if (keyIn && keyIn in STABLECOIN_DECIMALS_BY_KEY) {
          tokenInDecimals = STABLECOIN_DECIMALS_BY_KEY[keyIn];
        }
      }
      if (chainOut) {
        const keyOut = getStablecoinSymbolByChain(chainOut, requestBody.tokenOut);
        if (keyOut && keyOut in STABLECOIN_DECIMALS_BY_KEY) {
          tokenOutDecimals = STABLECOIN_DECIMALS_BY_KEY[keyOut];
        }
      }

      // 计算限价（如果未提供）
      let limitPrice = requestBody.limitPrice;
      if (!limitPrice) {
        // ✅ Use parseUnits to correctly parse amount string (e.g., "1000") to wei format
        // requestBody.amount is a string representing token amount (e.g., "1000"), not wei
        const amountBN = parseUnits(requestBody.amount, tokenInDecimals);
        // classicQuote.quote is already in wei format (string), so use BigNumber.from directly
        const quoteBN = BigNumber.from(classicQuote.quote);

        // ✅ Calculate limitPrice in human-readable format: output token per input token
        // limitPrice should be: (quoteWei / 10^tokenOutDecimals) / (amountWei / 10^tokenInDecimals)
        // Simplified: (quoteBN * 10^tokenInDecimals) / (amountBN * 10^tokenOutDecimals)
        // This gives us the price in output token per input token (e.g., "2000" means 2000 USDC per ETH)
        const limitPriceBN = quoteBN
          .mul(BigNumber.from(10).pow(tokenInDecimals))
          .div(amountBN.mul(BigNumber.from(10).pow(tokenOutDecimals)));
        limitPrice = limitPriceBN.toString();

        // ✅ Use formatUnits to format wei values for better logging readability
        // classicQuote.quote is in wei format, format it for human-readable logging
        const quoteFormatted = formatUnits(BigNumber.from(classicQuote.quote), tokenOutDecimals);
        getLogger().debug('limit_order_quote', 'Calculated limitPrice from classic quote', {
          amount: requestBody.amount,
          quoteWei: classicQuote.quote,
          quoteFormatted: `${quoteFormatted} (tokenOut)`,
          tokenInDecimals,
          tokenOutDecimals,
          limitPrice, // limitPrice is already in human-readable format (output token per input token)
        });
      }

      // 生成限价单报价
      const limitOrderQuote = await generateLimitOrderQuote(
        {
          tokenIn: requestBody.tokenIn,
          tokenInChainId: requestBody.tokenInChainId,
          tokenOut: requestBody.tokenOut,
          tokenOutChainId: requestBody.tokenOutChainId,
          amount: requestBody.amount,
          type: requestBody.type,
          configs: [
            {
              routingType: 'LIMIT_ORDER' as const,
              protocols: [],
              recipient: requestBody.swapper,
            },
          ],
        },
        classicQuote,
        requestBody.swapper,
        limitPrice
      );

      // 验证限价单报价数据完整性
      if (!limitOrderQuote.input || !limitOrderQuote.output) {
        return res.status(500).json({
          errorCode: 'QuoteGenerationError',
          detail: 'Failed to generate limit order quote: missing input or output data',
        });
      }

      // 转换为 Trading API 格式：LimitOrderQuoteResponse.quote 为 DutchQuote，构造完整 DutchOrderInfo 并生成 encodedOrder
      // 与前端约定一致：优先使用请求体中的 orderDeadline（Unix 秒），无效或未传时使用默认 60 分钟
      let deadline: number;
      if (requestBody.orderDeadline != null) {
        const deadlineValidation = validateDeadline(requestBody.orderDeadline);
        if (!deadlineValidation.valid) {
          return res.status(400).json({
            errorCode: 'RequestValidationError',
            detail: deadlineValidation.error ?? 'Invalid orderDeadline',
          });
        }
        deadline = requestBody.orderDeadline;
      } else {
        deadline = deadlineFromNowUnixSec(60);
      }
      const chainIdNum = toChainIdNumber(requestBody.tokenInChainId);
      const nonce = generateNonceNumber().toString();
      const swapper = limitOrderQuote.swapper ?? UNCONNECTED_ADDRESS;
      const { reactor, permit2Address } = await getChainAddresses(requestBody.tokenInChainId, requestBody.tokenIn);
      const ZERO_ADDRESS = NATIVE_ADDRESS_FOR_TRADING_API;

      const orderInfo: DutchOrderInfo = {
        chainId: chainIdNum,
        nonce,
        reactor,
        swapper,
        deadline,
        exclusiveFiller: ZERO_ADDRESS,
        exclusivityOverrideBps: '0',
        input: {
          token: limitOrderQuote.input.token,
          startAmount: limitOrderQuote.input.amount,
          endAmount: limitOrderQuote.input.amount,
        },
        outputs: [
          {
            token: limitOrderQuote.output.token,
            startAmount: limitOrderQuote.output.amount,
            endAmount: limitOrderQuote.output.amount,
            recipient: requestBody.swapper,
          },
        ],
      };

      // 构建 DutchOrderInfoJSON 用于生成 encodedOrder（V1 Dutch 编码）
      const orderInfoForEncoding = {
        chainId: chainIdNum,
        permit2Address,
        reactor,
        swapper,
        nonce,
        deadline,
        additionalValidationContract: ZERO_ADDRESS,
        additionalValidationData: '0x' as const,
        decayStartTime: deadline,
        decayEndTime: deadline,
        exclusiveFiller: ZERO_ADDRESS,
        exclusivityOverrideBps: '0',
        input: {
          token: limitOrderQuote.input.token,
          startAmount: limitOrderQuote.input.amount,
          endAmount: limitOrderQuote.input.amount,
        },
        outputs: [
          {
            token: limitOrderQuote.output.token,
            startAmount: limitOrderQuote.output.amount,
            endAmount: limitOrderQuote.output.amount,
            recipient: requestBody.swapper,
          },
        ],
      };
      const encodedOrder = generateEncodedOrder(orderInfoForEncoding);
      // Production Trading API: orderId is the ExclusiveDutchOrder hash (not requestId).
      let limitOrderHash: string
      try {
        limitOrderHash = DutchOrder.parse(encodedOrder, chainIdNum).hash()
      } catch {
        limitOrderHash = generateOrderHash(orderInfoForEncoding)
      }

      const quote: DutchQuote = {
        encodedOrder,
        orderId: limitOrderHash,
        orderInfo,
        quoteId: limitOrderQuote.requestId || requestId,
      };
      const response: LimitOrderQuoteResponse = {
        requestId: limitOrderQuote.requestId || requestId,
        quote,
        routing: 'LIMIT_ORDER' as LimitOrderQuoteResponse['routing'],
        permitData: null,
      };

      // Validate response in development or when VALIDATE_RESPONSES=true
      if (shouldValidateTradingApiResponses()) {
        validateAndLogResponse(response, 'LimitOrderQuoteResponse', 'get_limit_order_quote');
      }

      const duration = getCurrentTimestamp() - startTime;
      getLogger().info(`get_limit_order_quote completed in ${duration}ms`);

      return res.status(200).json(response);
    } catch (quoteError) {
      const detailMessage = quoteError instanceof Error ? quoteError.message : String(quoteError);
      getLogger().error('Failed to generate limit order quote:', {
        error: detailMessage,
        stack: quoteError instanceof Error ? quoteError.stack : undefined,
      });
      return res.status(500).json({
        errorCode: 'QuoteGenerationError',
        detail: detailMessage,
      });
    }
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in get_limit_order_quote (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Check if tokens and permits need to be approved to add liquidity
 *  * Checks if the wallet address has the required approvals. If the wallet address does not have the required approval, then the response will include the transactions to approve the tokens. If the wallet address has the required approval, then the response will be empty for the corresponding tokens. If the parameter `simulateTransaction` is set to `true`, then the response will include the gas fees for the approval transactions.
 *
 * Note that approval is required for both creating and removing positions in V2 pools. Approval is only required for creating positions in V3 and V4 pools.
 *
 * @route POST /v1/lp/approve
 * @operationId check_approval_lp
 * @tags Liquidity
 */
router.post('/v1/lp/approve', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    // Extract and validate request body
    const parsed = parseTradingApiPostBody<CheckApprovalLPRequest>(req, 'CheckApprovalLPRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const response = await checkApprovalLPService(requestBody);

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'CheckApprovalLPResponse', 'check_approval_lp');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`check_approval_lp completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/approve',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `lp_approve_${startTime}`,
      spanName: 'Trading LP approve',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in check_approval_lp (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/approve',
      status: 500,
      durationMs: duration,
      requestId: `lp_approve_error_${startTime}`,
      spanName: 'Trading LP approve',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: false,
      message: error instanceof Error ? error.message : 'check_approval_lp failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Create pool and position calldata
 *  * This request allows the caller to create a position in a pool or, if the pool does not yet exist, to create a new pool. If a new pool must be created, a transaction is returned for the pool creation. In either case, a transaction is returned to create the new position in the pool. If the parameter `simulateTransaction` is set to true, then the response will include the gas fee for the creation transaction(s).
 *
 * Different fields are required depending on the pool version (V2, V3, or V4) into which a new position will be created, in addition to the fields which are always required. When creating a position in a V2 pool, the `position` object must contain token0 and token1 addresses. When creating a position in a V3 pool, the `position` object must contain all fields except for `hooks` which are not supported in V3 pools. When creating a position in a V4 pool, all fields within the `position` object are required except for `hooks` which is optional. Note that both V3 and V4 pools require the population of `tickLower` and `tickUpper` fields. Furthermore, `poolLiquidity`, `currentTick`, and `sqrtRatioX96` are always required when creating a position in a V3 or V4 pool. All pool versions require the population of `amount0` and `amount1`, which specify the quantity of tokens being entered into the pool.
 *
 * When creating a pool, additional fields are required depending on the pool version being created, in addition to the fields which are always required. When creating a V3 or V4 pool, either `initialPrice` or `poolLiquidity`, `currentTick`, and `sqrtRatioX96` are required. When creating a V2 pool, only `initialPrice` is required. V3 and V4 pools require `amount0` and `amount1` fields to be populated, as the creation of the pool must include seeding of liquidity. V2 pools may optionally have `amount0` and `amount1` populated; V2 pools do not require liquidity to be seeded when creating the pool.
 *
 * @route POST /v1/lp/create
 * @operationId create_lp_position
 * @tags Liquidity
 */
router.post('/v1/lp/create', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    // Extract and validate request body
    const parsed = parseTradingApiPostBody<CreateLPPositionRequest>(req, 'CreateLPPositionRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const response = await createLPPositionService(requestBody);

    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'CreateLPPositionResponse', 'create_lp_position');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`create_lp_position completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/create',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `lp_create_${startTime}`,
      spanName: 'Trading LP create',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    if (error instanceof LPNotImplementedError) {
      emitTradingApiHandlerOutcomeE2e({
        req,
        url: '/api/trading/v1/lp/create',
        status: 501,
        durationMs: duration,
        requestId: `lp_create_error_${startTime}`,
        spanName: 'Trading LP create',
        spanOp: 'trading.lp',
        kind: 'lp',
        success: false,
        message: error.message,
      });
      return res.status(501).json({
        errorCode: error.code,
        detail: error.message,
      });
    }
    getLogger().error(`Error in create_lp_position (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/create',
      status: 500,
      durationMs: duration,
      requestId: `lp_create_error_${startTime}`,
      spanName: 'Trading LP create',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: false,
      message: error instanceof Error ? error.message : 'create_lp_position failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Increase LP position calldata
 *  * The response will also have the transaction to increase the position for the corresponding pool. If the parameter `simulateTransaction` is set to `true`, then the response will include the gas fees for the increase transaction.
 *
 * @route POST /v1/lp/increase
 * @operationId increase_lp_position
 * @tags Liquidity
 */
router.post('/v1/lp/increase', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    // Extract and validate request body
    const parsed = parseTradingApiPostBody<IncreaseLPPositionRequest>(req, 'IncreaseLPPositionRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const response = await increaseLPPositionService(requestBody);

    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'IncreaseLPPositionResponse', 'increase_lp_position');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`increase_lp_position completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/increase',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `lp_increase_${startTime}`,
      spanName: 'Trading LP increase',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    if (error instanceof LPNotImplementedError) {
      emitTradingApiHandlerOutcomeE2e({
        req,
        url: '/api/trading/v1/lp/increase',
        status: 501,
        durationMs: duration,
        requestId: `lp_increase_error_${startTime}`,
        spanName: 'Trading LP increase',
        spanOp: 'trading.lp',
        kind: 'lp',
        success: false,
        message: error.message,
      });
      return res.status(501).json({ errorCode: error.code, detail: error.message });
    }
    getLogger().error(`Error in increase_lp_position (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/increase',
      status: 500,
      durationMs: duration,
      requestId: `lp_increase_error_${startTime}`,
      spanName: 'Trading LP increase',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: false,
      message: error instanceof Error ? error.message : 'increase_lp_position failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Decrease LP position calldata
 *  * The response will also have the transaction to decrease the position for the corresponding pool. If the parameter `simulateTransaction` is set to `true`, then the response will include the gas fees for the decrease transaction.
 *
 * @route POST /v1/lp/decrease
 * @operationId decrease_lp_position
 * @tags Liquidity
 */
router.post('/v1/lp/decrease', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    // Extract and validate request body
    const parsed = parseTradingApiPostBody<DecreaseLPPositionRequest>(req, 'DecreaseLPPositionRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const response = await decreaseLPPositionService(requestBody);

    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'DecreaseLPPositionResponse', 'decrease_lp_position');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`decrease_lp_position completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/decrease',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `lp_decrease_${startTime}`,
      spanName: 'Trading LP decrease',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    if (error instanceof LPNotImplementedError) {
      emitTradingApiHandlerOutcomeE2e({
        req,
        url: '/api/trading/v1/lp/decrease',
        status: 501,
        durationMs: duration,
        requestId: `lp_decrease_error_${startTime}`,
        spanName: 'Trading LP decrease',
        spanOp: 'trading.lp',
        kind: 'lp',
        success: false,
        message: error.message,
      });
      return res.status(501).json({ errorCode: error.code, detail: error.message });
    }
    getLogger().error(`Error in decrease_lp_position (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/decrease',
      status: 500,
      durationMs: duration,
      requestId: `lp_decrease_error_${startTime}`,
      spanName: 'Trading LP decrease',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: false,
      message: error instanceof Error ? error.message : 'decrease_lp_position failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Claim LP fees calldata
 *  * The response will also have the transaction to claim the fees for an LP position for the corresponding pool. If the parameter `simulateTransaction` is set to `true`, then the response will include the gas fees for the claim transaction.
 *
 * @route POST /v1/lp/claim
 * @operationId claim_lp_fees
 * @tags Liquidity
 */
router.post('/v1/lp/claim', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    // Extract and validate request body
    const parsed = parseTradingApiPostBody<ClaimLPFeesRequest>(req, 'ClaimLPFeesRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const response = await claimLPFeesService(requestBody);

    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'ClaimLPFeesResponse', 'claim_lp_fees');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`claim_lp_fees completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/claim',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `lp_claim_${startTime}`,
      spanName: 'Trading LP claim',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    if (error instanceof LPNotImplementedError) {
      emitTradingApiHandlerOutcomeE2e({
        req,
        url: '/api/trading/v1/lp/claim',
        status: 501,
        durationMs: duration,
        requestId: `lp_claim_error_${startTime}`,
        spanName: 'Trading LP claim',
        spanOp: 'trading.lp',
        kind: 'lp',
        success: false,
        message: error.message,
      });
      return res.status(501).json({ errorCode: error.code, detail: error.message });
    }
    getLogger().error(`Error in claim_lp_fees (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/claim',
      status: 500,
      durationMs: duration,
      requestId: `lp_claim_error_${startTime}`,
      spanName: 'Trading LP claim',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: false,
      message: error instanceof Error ? error.message : 'claim_lp_fees failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Migrate LP position calldata
 *  * The response will also have the transaction to migrate the position for the corresponding pool. If the parameter `simulateTransaction` is set to `true`, then the response will include the gas fees for the migrate transaction.
 *
 * @route POST /v1/lp/migrate
 * @operationId migrate_lp_position
 * @tags Liquidity
 */
router.post('/v1/lp/migrate', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    // Extract and validate request body
    const parsed = parseTradingApiPostBody<MigrateLPPositionRequest>(req, 'MigrateLPPositionRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const response = await migrateLPPositionService(requestBody);

    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'MigrateLPPositionResponse', 'migrate_lp_position');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`migrate_lp_position completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/migrate',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `lp_migrate_${startTime}`,
      spanName: 'Trading LP migrate',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    if (error instanceof LPNotImplementedError) {
      emitTradingApiHandlerOutcomeE2e({
        req,
        url: '/api/trading/v1/lp/migrate',
        status: 501,
        durationMs: duration,
        requestId: `lp_migrate_error_${startTime}`,
        spanName: 'Trading LP migrate',
        spanOp: 'trading.lp',
        kind: 'lp',
        success: false,
        message: error.message,
      });
      return res.status(501).json({ errorCode: error.code, detail: error.message });
    }
    getLogger().error(`Error in migrate_lp_position (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/migrate',
      status: 500,
      durationMs: duration,
      requestId: `lp_migrate_error_${startTime}`,
      spanName: 'Trading LP migrate',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: false,
      message: error instanceof Error ? error.message : 'migrate_lp_position failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Claim LP rewards calldata
 *  * The response will have the transaction to claim the rewards. If the parameter `simulateTransaction` is set to `true`, then the response will include the gas fees for the claim transaction.
 *
 * @route POST /v1/lp/claim_rewards
 * @operationId claim_lp_rewards
 * @tags Liquidity
 */
router.post('/v1/lp/claim_rewards', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    // Extract and validate request body
    const parsed = parseTradingApiPostBody<ClaimLPRewardsRequest>(req, 'ClaimLPRewardsRequest');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const response = await claimLPRewardsService(requestBody);

    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'ClaimLPRewardsResponse', 'claim_lp_rewards');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`claim_lp_rewards completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/claim_rewards',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `lp_claim_rewards_${startTime}`,
      spanName: 'Trading LP claim rewards',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    if (error instanceof LPNotImplementedError) {
      emitTradingApiHandlerOutcomeE2e({
        req,
        url: '/api/trading/v1/lp/claim_rewards',
        status: 501,
        durationMs: duration,
        requestId: `lp_claim_rewards_error_${startTime}`,
        spanName: 'Trading LP claim rewards',
        spanOp: 'trading.lp',
        kind: 'lp',
        success: false,
        message: error.message,
      });
      return res.status(501).json({ errorCode: error.code, detail: error.message });
    }
    getLogger().error(`Error in claim_lp_rewards (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/lp/claim_rewards',
      status: 500,
      durationMs: duration,
      requestId: `lp_claim_rewards_error_${startTime}`,
      spanName: 'Trading LP claim rewards',
      spanOp: 'trading.lp',
      kind: 'lp',
      success: false,
      message: error instanceof Error ? error.message : 'claim_lp_rewards failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Encode wallet transactions
 *  * Encodes a list of transactions into a single transaction for smart contract wallet execution. All transactions must have the same chainId.
 *
 * @route POST /v1/wallet/encode_7702
 * @operationId wallet_encode_7702
 * @tags WalletEncode7702
 */
router.post('/v1/wallet/encode_7702', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    // Extract and validate request body
    const parsed = parseTradingApiPostBody<WalletEncode7702RequestBody>(req, 'WalletEncode7702RequestBody');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const response = await encode7702Service(requestBody);

    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'Encode7702ResponseBody', 'wallet_encode_7702');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`wallet_encode_7702 completed in ${duration}ms`);

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    if (error instanceof Encode7702ValidationError) {
      return res.status(400).json({ errorCode: 'RequestValidationError', detail: error.message });
    }
    if (error instanceof Encode7702NotImplementedError) {
      return res.status(501).json({ errorCode: error.code, detail: error.message });
    }
    getLogger().error(`Error in wallet_encode_7702 (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Check permissioned-token status for a wallet (allowlist / adapter metadata).
 *
 * @route GET /v1/permissions
 * @route POST /v1/permissions
 */
async function handleCheckPermissions(req: Request, res: Response): Promise<Response> {
  const startTime = getCurrentTimestamp();
  try {
    const { checkPermissions } = await import('./services/checkPermissionsService.js');
    const body = req.method === 'GET' ? req.query : req.body;
    const chainIdRaw = body?.chainId;
    const chainId =
      typeof chainIdRaw === 'string' ? Number(chainIdRaw) : typeof chainIdRaw === 'number' ? chainIdRaw : NaN;
    const walletAddress =
      typeof body?.walletAddress === 'string'
        ? body.walletAddress
        : typeof body?.swapper === 'string'
          ? body.swapper
          : undefined;
    const tokensRaw = body?.tokens;
    const tokens =
      typeof tokensRaw === 'string'
        ? tokensRaw.split(',').map((t: string) => t.trim()).filter(Boolean)
        : Array.isArray(tokensRaw)
          ? tokensRaw.filter((t): t is string => typeof t === 'string')
          : undefined;

    if (!Number.isFinite(chainId) || chainId <= 0 || !walletAddress) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'chainId and walletAddress are required',
      });
    }

    const response = await checkPermissions({ chainId, walletAddress, tokens });

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`check_permissions completed in ${duration}ms`);

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in check_permissions (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}

router.get('/v1/permissions', handleCheckPermissions);
router.post('/v1/permissions', handleCheckPermissions);

/**
 * Get wallet delegation info
 *  * Gets the current delegation status and message for a smart contract wallet across different chains. Returns delegation information for each chain ID in the request.
 *
 * @route POST /v1/wallet/check_delegation
 * @operationId wallet_check_delegation
 * @tags WalletCheckDelegation
 */
router.post('/v1/wallet/check_delegation', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {

    // Extract and validate request body
    const parsed = parseTradingApiPostBody<WalletCheckDelegationRequestBody>(req, 'WalletCheckDelegationRequestBody');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    const response = await walletCheckDelegationService(requestBody);

    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'WalletCheckDelegationResponseBody', 'wallet_check_delegation');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`wallet_check_delegation completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/wallet/check_delegation',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `check_delegation_${startTime}`,
      spanName: 'Trading check delegation',
      spanOp: 'trading.check_delegation',
      kind: 'check_delegation',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    if (error instanceof CheckDelegationNotImplementedError) {
      emitTradingApiHandlerOutcomeE2e({
        req,
        url: '/api/trading/v1/wallet/check_delegation',
        status: 501,
        durationMs: duration,
        requestId: `check_delegation_error_${startTime}`,
        spanName: 'Trading check delegation',
        spanOp: 'trading.check_delegation',
        kind: 'check_delegation',
        success: false,
        message: error.message,
      });
      return res.status(501).json({ errorCode: error.code, detail: error.message });
    }
    getLogger().error(`Error in wallet_check_delegation (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/wallet/check_delegation',
      status: 500,
      durationMs: duration,
      requestId: `check_delegation_error_${startTime}`,
      spanName: 'Trading check delegation',
      spanOp: 'trading.check_delegation',
      kind: 'check_delegation',
      success: false,
      message: error instanceof Error ? error.message : 'wallet_check_delegation failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Create swap EIP 5792 calldata
 *  * Create the EIP 5792 calldata for a swap transaction (including wrap/unwrap and bridging) against the Uniswap Protocols. If the `quote` parameter includes the fee parameters, then the calldata will include the fee disbursement. The gas estimates will be **more precise** when the response calldata would be valid if submitted on-chain.
 *
 * @route POST /v1/swap_5792
 * @operationId create_swap_5792_transaction
 * @tags Swap
 */
router.post('/v1/swap_5792', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {
    const universalRouterVersion = getUniversalRouterVersion(req);
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('x-universal-router-version', { universalRouterVersion });
    }
    const parsed = parseTradingApiPostBody<CreateSwap5792Request>(req, 'CreateSwap5792Request');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    // 校验截止时间（与 server/constants/transactions 一致，请求体 deadline 为 unix 秒）
    if (requestBody.deadline != null) {
      const deadlineResult = validateDeadline(requestBody.deadline)
      if (!deadlineResult.valid) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: deadlineResult.error,
        })
      }
    }

    // Production EIP-5792: ERC20 approve(s) → Permit2→UR approve → swap (buildSwap5792Calls)
    const assembled = await buildSwap5792Calls(requestBody, { universalRouterVersion });

    if (assembled.calls.length === 0) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: 'Swap 5792 assembled zero calls.',
      });
    }

    const response: CreateSwap5792Response = {
      requestId: assembled.requestId,
      from: assembled.from,
      chainId: assembled.chainId as CreateSwap5792Response['chainId'],
      calls: assembled.calls,
      ...(assembled.gasFee != null && { gasFee: assembled.gasFee }),
    };

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'CreateSwap5792Response', 'create_swap_5792_transaction');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`create_swap_5792_transaction completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/swap_5792',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `swap_5792_${startTime}`,
      spanName: 'Trading swap 5792',
      spanOp: 'trading.swap',
      kind: 'swap',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error(`Error in create_swap_5792_transaction (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/swap_5792',
      status: 500,
      durationMs: duration,
      requestId: `swap_5792_error_${startTime}`,
      spanName: 'Trading swap 5792',
      spanOp: 'trading.swap',
      kind: 'swap',
      success: false,
      message: error instanceof Error ? error.message : 'create_swap_5792_transaction failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});


/**
 * Create swap EIP 7702 calldata
 *  * Create the EIP 7702 calldata for a swap transaction (including wrap/unwrap and bridging) against the Uniswap Protocols. If the `quote` parameter includes the fee parameters, then the calldata will include the fee disbursement. The gas estimates will be **more precise** when the the response calldata would be valid if submitted on-chain.
 *
 * @route POST /v1/swap_7702
 * @operationId create_swap_7702_transaction
 * @tags Swap
 */
router.post('/v1/swap_7702', async (req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {
    const universalRouterVersion = getUniversalRouterVersion(req);
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('x-universal-router-version', { universalRouterVersion });
    }
    // Extract and validate request body
    const parsed = parseTradingApiPostBody<CreateSwap7702Request>(req, 'CreateSwap7702Request');
    if (!parsed.success) {
      return res.status(400).json(toValidationErrorResponse(parsed)!);
    }
    const requestBody = parsed.data;

    // 校验截止时间（与 server/constants/transactions 一致，请求体 deadline 为 unix 秒）
    if (requestBody.deadline != null) {
      const deadlineResult = validateDeadline(requestBody.deadline)
      if (!deadlineResult.valid) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: deadlineResult.error,
        })
      }
    }

    // Build CreateSwapRequest from CreateSwap7702Request (same quote shape as 5792)
    const swapRequest: CreateSwapRequest = {
      quote: requestBody.quote,
      ...(requestBody.permitData != null && { permitData: requestBody.permitData }),
      ...(requestBody.deadline != null && { deadline: requestBody.deadline }),
      ...(requestBody.urgency != null && { urgency: requestBody.urgency }),
    };

    const swapResponse = await createSwapService(swapRequest, { universalRouterVersion });
    const swap = swapResponse.swap;

    if (!swap?.to || !swap?.data || swap?.chainId == null) {
      getLogger().error('create_swap_7702_transaction: swap missing required fields', {
        hasTo: Boolean(swap?.to),
        hasData: Boolean(swap?.data),
        hasChainId: swap?.chainId != null,
      });
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: 'Swap transaction missing required fields (to, data, chainId).',
      });
    }

    const walletAddress =
      swap.from ??
      (requestBody.quote as { swapper?: string })?.swapper ??
      UNCONNECTED_ADDRESS;
    const isPlaceholderWallet =
      !walletAddress ||
      AddressValidator.isNative(walletAddress, undefined) ||
      walletAddress.toLowerCase() === UNCONNECTED_ADDRESS.toLowerCase();
    if (isPlaceholderWallet) {
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: 'Swap 7702 requires wallet address (quote.swapper or swap.from).',
      });
    }

    const smartContractDelegationAddress =
      requestBody.smartContractDelegationAddress ?? UNISWAP_DELEGATION_ADDRESS
    const encodeResult = await encode7702Service({
      calls: [
        {
          from: walletAddress,
          to: swap.to,
          value: swap.value ?? '0',
          data: swap.data,
          chainId: swap.chainId as number,
        },
      ],
      walletAddress,
      smartContractDelegationAddress,
    });

    const response: CreateSwap7702Response = {
      requestId: swapResponse.requestId,
      swap: encodeResult.encoded,
      ...(swapResponse.gasFee != null && { gasFee: swapResponse.gasFee }),
    };

    // Validate response in development or when VALIDATE_RESPONSES=true
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(response, 'CreateSwap7702Response', 'create_swap_7702_transaction');
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info(`create_swap_7702_transaction completed in ${duration}ms`);

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/swap_7702',
      status: 200,
      durationMs: duration,
      requestId: response.requestId ?? `swap_7702_${startTime}`,
      spanName: 'Trading swap 7702',
      spanOp: 'trading.swap',
      kind: 'swap',
      success: true,
    });

    return res.status(200).json(response);
  } catch (error: unknown) {
    const duration = getCurrentTimestamp() - startTime;
    if (error instanceof Encode7702ValidationError) {
      return res.status(400).json({ errorCode: 'RequestValidationError', detail: error.message });
    }
    if (error instanceof Encode7702NotImplementedError) {
      emitTradingApiHandlerOutcomeE2e({
        req,
        url: '/api/trading/v1/swap_7702',
        status: 501,
        durationMs: duration,
        requestId: `swap_7702_error_${startTime}`,
        spanName: 'Trading swap 7702',
        spanOp: 'trading.swap',
        kind: 'swap',
        success: false,
        message: error.message,
      });
      return res.status(501).json({ errorCode: error.code, detail: error.message });
    }
    getLogger().error(`Error in create_swap_7702_transaction (${duration}ms):`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    emitTradingApiHandlerOutcomeE2e({
      req,
      url: '/api/trading/v1/swap_7702',
      status: 500,
      durationMs: duration,
      requestId: `swap_7702_error_${startTime}`,
      spanName: 'Trading swap 7702',
      spanOp: 'trading.swap',
      kind: 'swap',
      success: false,
      message: error instanceof Error ? error.message : 'create_swap_7702_transaction failed',
    });

    if (error instanceof Error) {
      return res.status(500).json({
        errorCode: 'InternalServerError',
        detail: error.message,
      });
    }

    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Unknown error',
    });
  }
});

/**
 * Get CSRF Token
 *
 * Generates and returns a CSRF token for client-side requests.
 * This endpoint is used by the frontend to obtain a CSRF token for API security.
 *
 * @route GET /csrf-token
 */
router.get(CSRF_ROUTE_PATH, async (_req: Request, res: Response) => {
  try {
    // Generate a secure random token (32 bytes = 64 hex characters)
    const token = randomBytes(32).toString('hex');

    // Set CSRF token in response header (optional, for client convenience)
    res.setHeader(CSRF_HEADER_NAME, token);

    // Set CSRF token in cookie (accessible to JavaScript for frontend compatibility)
    const isSecure = isNodeProductionEnv();
    const sameSite = isSecure ? 'None' : 'Lax';
    const cookieOptions = [
      `${CSRF_COOKIE_NAME}=${token}`,
      'path=/',
      `SameSite=${sameSite}`,
      ...(isSecure ? ['Secure'] : []),
      // Note: Not using HttpOnly to allow frontend JavaScript access via document.cookie
    ].join('; ');
    res.setHeader('Set-Cookie', cookieOptions);

    // Return token in response body (for client-side JavaScript access)
    getLogger().debug('CSRF token generated and sent', {
      hasToken: !!token,
      tokenLength: token.length,
    });
    return res.json({ token });
  } catch (error: unknown) {
    getLogger().error('Error generating CSRF token:', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: 'Failed to generate CSRF token',
    });
  }
});

// POST /v1/screen（TRM）见 backend/src/routes/trm.ts；挂载于 /v1/screen 与 /api/v1/screen（backend/src/index.ts），不再在 Trading API 重复注册。

// ============================================================================
// Chain Info Endpoints
// ============================================================================
//
// 前端实际链配置以 packages/uniswap/src/features/chains/chainInfo.ts（UNIVERSE_CHAIN_INFO）为准；
// App 不通过 Trading API 拉链列表。本组为可选 HTTP 镜像，与「GET /v1/chains 的 chains 数组」严格同源：
// getAllSupportedChainsInfo()（主网 GQL 列表，与 chainInfoService 注释一致）。

router.get('/v1/chains', (_req: Request, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {
    const chains = getAllSupportedChainsInfo();
    const duration = getCurrentTimestamp() - startTime;
    getLogger().info('GET /v1/chains: Success', { chainCount: chains.length, duration: `${duration}ms` });
    const payload = { chains };
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(payload, 'ChainsListResponse', 'get_chains');
    }
    return res.status(200).json(payload);
  } catch (error) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error('GET /v1/chains: Error', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      duration: `${duration}ms`,
    });
    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.get('/v1/chains/:chainId', (req: Request & { params: { chainId: string } }, res: Response) => {
  const startTime = getCurrentTimestamp();
  try {
    const chainIdParam = req.params.chainId ?? '';
    const chainId = Number.parseInt(chainIdParam, 10);

    if (Number.isNaN(chainId) || chainId <= 0) {
      getLogger().warn('GET /v1/chains/:chainId: Invalid chainId parameter', { chainIdParam, chainId });
      return res.status(400).json({
        errorCode: 'RequestValidationError',
        detail: `Invalid chainId parameter: ${chainIdParam}. Must be a positive integer.`,
      });
    }

    const chain = findSupportedChainInfoFromTradingApiList(chainId);
    if (!chain) {
      getLogger().warn('GET /v1/chains/:chainId: Chain not in supported list (same as GET /v1/chains)', { chainId });
      return res.status(404).json({
        errorCode: 'NotFound',
        detail: `Chain with chainId ${chainId} not found in supported chains list.`,
      });
    }

    const duration = getCurrentTimestamp() - startTime;
    getLogger().info('GET /v1/chains/:chainId: Success', { chainId, duration: `${duration}ms` });
    const payload = { chain };
    if (shouldValidateTradingApiResponses()) {
      validateAndLogResponse(payload, 'ChainByIdResponse', 'get_chain_by_id');
    }
    return res.status(200).json(payload);
  } catch (error) {
    const duration = getCurrentTimestamp() - startTime;
    getLogger().error('GET /v1/chains/:chainId: Error', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      duration: `${duration}ms`,
      chainId: req.params.chainId,
    });
    return res.status(500).json({
      errorCode: 'InternalServerError',
      detail: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});


export default router;
