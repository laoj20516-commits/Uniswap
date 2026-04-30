/**
 * Classic GET /api/quote 校验：与 packages/routing-api/lib/handlers/quote/schema/quote-schema.ts（Joi）
 * 及 quote.ts（TOKEN_* / AMOUNT_INVALID）对齐，供 E2E quote.full.ts 使用。
 */
import { ChainId } from '@laotl5342/sdk-core'
import type { Request } from 'express'
import { getTokenInfoForQuote, resolveQuoteTokenRef } from '../services/quoteDataService.js'
import { resolveCurrencyForPoolLookup } from '../services/currencyForPools.js'

/** 与 packages/routing-api/lib/handlers/injector-sor.ts `SUPPORTED_CHAINS` 顺序、集合一致 */
export const ROUTING_API_QUOTE_SUPPORTED_CHAIN_IDS: readonly number[] = [
  ChainId.MAINNET,
  ChainId.OPTIMISM,
  ChainId.ARBITRUM_ONE,
  ChainId.POLYGON,
  ChainId.SEPOLIA,
  ChainId.CELO,
  ChainId.CELO_ALFAJORES,
  ChainId.BNB,
  ChainId.AVALANCHE,
  ChainId.BASE,
  ChainId.BLAST,
  ChainId.ZORA,
  ChainId.ZKSYNC,
  ChainId.WORLDCHAIN,
  ChainId.UNICHAIN_SEPOLIA,
  ChainId.MONAD_TESTNET,
  ChainId.MONAD,
  ChainId.BASE_SEPOLIA,
  ChainId.UNICHAIN,
  ChainId.SONEIUM,
  ChainId.XLAYER,
] as const

const ROUTING_API_SUPPORTED_SET = new Set<number>(ROUTING_API_QUOTE_SUPPORTED_CHAIN_IDS)

const MAX_AMOUNT_LEN = 77
const UINT256_MAX = BigInt('0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff')
const RECIPIENT_PATTERN = /^0x[a-fA-F0-9]{40}$/

function getScalarQuery(q: Request['query'], key: string): string | undefined {
  const v = q[key]
  if (v === undefined || v === null) {return undefined}
  if (Array.isArray(v)) {
    const first = v[0]
    return first === undefined || first === null ? undefined : String(first).trim()
  }
  const s = String(v).trim()
  return s === '' ? undefined : s
}

/** 与 quote.full.ts 中 Joi 报错 `"tokenInChainId" must be one of [${chainStr}]` 一致 */
export function routingApiUnsupportedChainDetail(): string {
  const chainStr = [...ROUTING_API_QUOTE_SUPPORTED_CHAIN_IDS].join(', ')
  return `"tokenInChainId" must be one of [${chainStr}]`
}

export type ClassicQuoteValidationError = {
  status: 400
  body: { errorCode: string; detail: string }
}

/**
 * 同步校验（Joi 等价）：必填、链白名单、amount 模式/长度/uint256、recipient 格式。
 * 校验顺序与 Joi 常见「首错」一致，便于 E2E 单字段用例。
 */
export function validateRoutingApiClassicGetQuoteSync(q: Request['query']): ClassicQuoteValidationError | null {
  const tokenInAddress = getScalarQuery(q, 'tokenInAddress')
  const tokenOutAddress = getScalarQuery(q, 'tokenOutAddress')
  const tokenInChainIdRaw = getScalarQuery(q, 'tokenInChainId')
  const tokenOutChainIdRaw = getScalarQuery(q, 'tokenOutChainId')
  const amount = getScalarQuery(q, 'amount')
  const typeRaw = getScalarQuery(q, 'type')
  const recipient = getScalarQuery(q, 'recipient')

  if (tokenInAddress === undefined) {
    return { status: 400, body: { errorCode: 'VALIDATION_ERROR', detail: '"tokenInAddress" is required' } }
  }
  if (tokenOutAddress === undefined) {
    return { status: 400, body: { errorCode: 'VALIDATION_ERROR', detail: '"tokenOutAddress" is required' } }
  }
  if (tokenInChainIdRaw === undefined) {
    return { status: 400, body: { errorCode: 'VALIDATION_ERROR', detail: '"tokenInChainId" is required' } }
  }
  if (tokenOutChainIdRaw === undefined) {
    return { status: 400, body: { errorCode: 'VALIDATION_ERROR', detail: '"tokenOutChainId" is required' } }
  }
  if (amount === undefined) {
    return { status: 400, body: { errorCode: 'VALIDATION_ERROR', detail: '"amount" is required' } }
  }
  if (typeRaw === undefined) {
    return { status: 400, body: { errorCode: 'VALIDATION_ERROR', detail: '"type" is required' } }
  }

  const tokenInChainId = Number(tokenInChainIdRaw)
  const tokenOutChainId = Number(tokenOutChainIdRaw)
  if (!Number.isInteger(tokenInChainId) || !ROUTING_API_SUPPORTED_SET.has(tokenInChainId)) {
    return { status: 400, body: { errorCode: 'VALIDATION_ERROR', detail: routingApiUnsupportedChainDetail() } }
  }
  if (!Number.isInteger(tokenOutChainId) || !ROUTING_API_SUPPORTED_SET.has(tokenOutChainId)) {
    return {
      status: 400,
      body: {
        errorCode: 'VALIDATION_ERROR',
        detail: `"tokenOutChainId" must be one of [${[...ROUTING_API_QUOTE_SUPPORTED_CHAIN_IDS].join(', ')}]`,
      },
    }
  }

  if (tokenInChainId !== tokenOutChainId) {
    return {
      status: 400,
      body: {
        errorCode: 'TOKEN_CHAINS_DIFFERENT',
        detail: 'Cannot request quotes for tokens on different chains',
      },
    }
  }

  const t = typeRaw.toLowerCase()
  if (t !== 'exactin' && t !== 'exactout') {
    return {
      status: 400,
      body: {
        errorCode: 'VALIDATION_ERROR',
        detail: '"type" must be one of [exactIn, exactOut]',
      },
    }
  }

  if (!/^[0-9]+$/.test(amount)) {
    return {
      status: 400,
      body: {
        errorCode: 'VALIDATION_ERROR',
        detail: `"amount" with value "${amount}" fails to match the required pattern: /^[0-9]+$/`,
      },
    }
  }

  if (amount.length > MAX_AMOUNT_LEN) {
    return {
      status: 400,
      body: {
        errorCode: 'VALIDATION_ERROR',
        detail: `"amount" length must be less than or equal to 77 characters long`,
      },
    }
  }

  try {
    const bi = BigInt(amount)
    if (bi < 0n || bi > UINT256_MAX) {
      return {
        status: 400,
        body: {
          errorCode: 'VALIDATION_ERROR',
          detail: `"amount" length must be less than or equal to 77 characters long`,
        },
      }
    }
  } catch {
    return {
      status: 400,
      body: {
        errorCode: 'VALIDATION_ERROR',
        detail: `"amount" with value "${amount}" fails to match the required pattern: /^[0-9]+$/`,
      },
    }
  }

  if (amount === '0') {
    return { status: 400, body: { errorCode: 'AMOUNT_INVALID', detail: 'Amount must be greater than 0' } }
  }

  if (recipient !== undefined && recipient !== '' && !RECIPIENT_PATTERN.test(recipient)) {
    return {
      status: 400,
      body: {
        errorCode: 'VALIDATION_ERROR',
        detail: `"recipient" with value "${recipient}" fails to match the required pattern: /^0x[a-fA-F0-9]{40}$/`,
      },
    }
  }

  return null
}

/**
 * 异步：tokenOut 不可解析（与 Lambda CurrencyLookup 语义接近）、tokenIn/out 经池子解析后等价（ETH=WETH）。
 */
export async function validateRoutingApiClassicGetQuoteAsync(
  tokenIn: string,
  tokenOut: string,
  chainId: number,
): Promise<ClassicQuoteValidationError | null> {
  const isHexAddr = (s: string) => /^0x[a-fA-F0-9]{40}$/i.test(s)

  const outFromList = await getTokenInfoForQuote(chainId, tokenOut)
  if (outFromList === null && !isHexAddr(tokenOut)) {
    return {
      status: 400,
      body: {
        errorCode: 'TOKEN_OUT_INVALID',
        detail: `Could not find token with address "${tokenOut}"`,
      },
    }
  }

  // 符号 + 地址 指向同一 ERC20 时，pool lookup 仍可能得到 'USDT' vs 0x… 字符串不等；须先规范到地址再比
  const rin = await resolveQuoteTokenRef(chainId, tokenIn)
  const rout = await resolveQuoteTokenRef(chainId, tokenOut)
  if (rin.type === 'native' && rout.type === 'native') {
    return {
      status: 400,
      body: { errorCode: 'TOKEN_IN_OUT_SAME', detail: 'tokenIn and tokenOut must be different' },
    }
  }
  if (rin.type === 'erc20' && rout.type === 'erc20') {
    if (rin.address.toLowerCase() === rout.address.toLowerCase()) {
      return {
        status: 400,
        body: { errorCode: 'TOKEN_IN_OUT_SAME', detail: 'tokenIn and tokenOut must be different' },
      }
    }
  }

  try {
    const { tokenInForPools, tokenOutForPools } = resolveCurrencyForPoolLookup(chainId, tokenIn, tokenOut)
    if (tokenInForPools.toLowerCase() === tokenOutForPools.toLowerCase()) {
      return {
        status: 400,
        body: { errorCode: 'TOKEN_IN_OUT_SAME', detail: 'tokenIn and tokenOut must be different' },
      }
    }
  } catch {
    /* resolveCurrencyForPoolLookup throws on bad chain — sync 已拦支持链 */
  }

  return null
}
