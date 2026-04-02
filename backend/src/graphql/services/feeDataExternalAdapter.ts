/**
 * External FeeData fetch + response normalization.
 * 上游（Blockaid、自建 BFF 等）协议各异：通过 adapter URL + mode + 本文件 normalize 统一为 GraphQL FeeData。
 *
 * 自建 BFF 最小约定（proxy_json）：
 * - 接收 POST JSON：{ chain, chainId, address, token }；可选 blockaidChain 直传上游链名
 * - 返回其一即可被 normalize：根级 sellFeeBps/buyFeeBps；或 { feeData: {...} }；或 { data: { feeData } }；
 *   或根级 { fees: { buy, sell, transfer } } / { blockaidFees: { buy, sell } }（0–1 小数按费率×10000 转 bps）
 * - 本仓库参考实现：启用 FEEDATA_ADAPTER_REFERENCE_ENABLED + Blockaid 密钥时，按官方 POST v0/token/scan 调上游并归一化
 * - 在 BFF 内持有 Blockaid API Key（X-API-Key），勿把第三方密钥暴露给 GraphQL 浏览器客户端。
 */

import axios from 'axios'
import type { AxiosRequestConfig } from 'axios'
import { debuglog } from 'node:util'
import type { Chain } from '../../types/chain.js'
import { GraphQLTypename } from '../../types/graphql.js'
import type { FeeData } from '../../types/dataSource.types.js'
import { safeParseFloat } from '../utils/cleanup.js'
import { isSolanaChain } from './chainService.js'

export type FeeDataExternalFetchMode = 'generic_get' | 'proxy_json'

const EXTERNAL_API_TIMEOUT_DEFAULT = 5000
/** 使用 node:debuglog，避免单测加载 winston 导致 open handle / 依赖 --forceExit。调试：NODE_DEBUG=uniswap:fee-data-adapter */
const debug = debuglog('uniswap:fee-data-adapter')

function validateFeeBps(value: number | string | null | undefined): string | null | undefined {
  if (value === null || value === undefined) {
    return value === null ? null : undefined
  }
  const numValue = safeParseFloat(value)
  if (numValue === null) {
    return null
  }
  return String(numValue)
}

/**
 * 将 0–1 小数（费率）转为 bps 字符串；若已为 bps 量级（>1 且 ≤10000）则按整数 bps 处理。
 */
function toBpsStringFromNumber(n: number): string | null {
  if (!Number.isFinite(n) || n < 0) {
    return null
  }
  if (n <= 1) {
    return String(Math.round(n * 10000))
  }
  if (n <= 10000) {
    return String(Math.round(n))
  }
  return null
}

function toBpsFromUnknown(value: unknown): string | null | undefined {
  if (value === null) {
    return null
  }
  if (value === undefined) {
    return undefined
  }
  if (typeof value !== 'number' && typeof value !== 'string') {
    return null
  }
  const n = safeParseFloat(value)
  if (n === null) {
    return null
  }
  return toBpsStringFromNumber(n)
}

/**
 * 从任意 JSON 解析为 FeeData：支持根对象、data/result/feeData 包裹，以及 blockaidFees / fees 小数费率。
 */
export function normalizeExternalFeePayload(raw: unknown): FeeData | null {
  if (raw === null || raw === undefined) {
    return null
  }

  const tryMapFlat = (o: Record<string, unknown>): FeeData | null => {
    const sellFeeBps = validateFeeBps(
      (o.sellFeeBps ?? o.sell_fee_bps ?? o.sellBps) as number | string | null | undefined,
    )
    const buyFeeBps = validateFeeBps(
      (o.buyFeeBps ?? o.buy_fee_bps ?? o.buyBps) as number | string | null | undefined,
    )
    const feeTakenOnTransfer =
      (o.feeTakenOnTransfer ?? o.fee_taken_on_transfer) as boolean | null | undefined
    const externalTransferFailed =
      (o.externalTransferFailed ?? o.external_transfer_failed) as boolean | null | undefined
    const sellReverted = (o.sellReverted ?? o.sell_reverted) as boolean | null | undefined

    const feeData: FeeData = {
      sellFeeBps,
      buyFeeBps,
      feeTakenOnTransfer: feeTakenOnTransfer ?? null,
      externalTransferFailed: externalTransferFailed ?? null,
      sellReverted: sellReverted ?? null,
      __typename: GraphQLTypename.FeeData,
    }

    const empty =
      (feeData.sellFeeBps === undefined || feeData.sellFeeBps === null || feeData.sellFeeBps === '') &&
      (feeData.buyFeeBps === undefined || feeData.buyFeeBps === null || feeData.buyFeeBps === '') &&
      (feeData.feeTakenOnTransfer === null || feeData.feeTakenOnTransfer === undefined) &&
      (feeData.externalTransferFailed === null || feeData.externalTransferFailed === undefined) &&
      (feeData.sellReverted === null || feeData.sellReverted === undefined)

    return empty ? null : feeData
  }

  const tryMapFractionBlock = (inner: Record<string, unknown>): FeeData | null => {
    const buyRaw = inner.buy ?? inner.buyFee
    const sellRaw = inner.sell ?? inner.sellFee
    const transferRaw = inner.transfer

    const buyBps = toBpsFromUnknown(buyRaw)
    const sellBps = toBpsFromUnknown(sellRaw)
    const transferBps = transferRaw !== undefined && transferRaw !== null ? toBpsFromUnknown(transferRaw) : undefined

    const feeTakenOnTransfer =
      transferBps !== undefined && transferBps !== null ? parseFloat(transferBps) > 0 : null

    if (
      (buyBps === undefined || buyBps === null) &&
      (sellBps === undefined || sellBps === null) &&
      transferBps === undefined
    ) {
      return null
    }

    return {
      sellFeeBps: sellBps ?? undefined,
      buyFeeBps: buyBps ?? undefined,
      feeTakenOnTransfer: feeTakenOnTransfer ?? null,
      externalTransferFailed: null,
      sellReverted: null,
      __typename: GraphQLTypename.FeeData,
    }
  }

  if (typeof raw !== 'object') {
    return null
  }

  const root = raw as Record<string, unknown>
  const nestedCandidates: Record<string, unknown>[] = [root]
  for (const key of ['data', 'result', 'response'] as const) {
    const v = root[key]
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      nestedCandidates.push(v as Record<string, unknown>)
    }
  }

  for (const c of nestedCandidates) {
    if (!c || typeof c !== 'object') {
      continue
    }
    const flat = tryMapFlat(c)
    if (flat) {
      return flat
    }
    const feeDataObj = c.feeData as Record<string, unknown> | undefined
    if (feeDataObj && typeof feeDataObj === 'object') {
      const innerFlat = tryMapFlat(feeDataObj)
      if (innerFlat) {
        return innerFlat
      }
    }
    const blockaid = c.blockaidFees as Record<string, unknown> | undefined
    if (blockaid && typeof blockaid === 'object') {
      const fr = tryMapFractionBlock(blockaid)
      if (fr) {
        return fr
      }
    }
    const fees = c.fees as Record<string, unknown> | undefined
    if (fees && typeof fees === 'object') {
      const fr = tryMapFractionBlock(fees)
      if (fr) {
        return fr
      }
    }
  }

  return null
}

function feeDataHasMeaningfulFields(feeData: FeeData): boolean {
  return !(
    (feeData.sellFeeBps === undefined || feeData.sellFeeBps === null || feeData.sellFeeBps === '') &&
    (feeData.buyFeeBps === undefined || feeData.buyFeeBps === null || feeData.buyFeeBps === '') &&
    (feeData.feeTakenOnTransfer === null || feeData.feeTakenOnTransfer === undefined) &&
    (feeData.externalTransferFailed === null || feeData.externalTransferFailed === undefined) &&
    (feeData.sellReverted === null || feeData.sellReverted === undefined)
  )
}

function buildAuthHeaders(apiKey: string | undefined): Record<string, string> {
  if (!apiKey) {
    return {}
  }
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  }
}

export interface ExternalFeeFetchConfig {
  enabled: boolean
  /** 直连上游或自托管适配器（二选一由 resolveEffectiveUrl 决定） */
  externalApiUrl: string
  /** 若设置，优先于此 URL 发请求（自建 BFF：内部调 Blockaid 再返回统一 JSON） */
  adapterUrl: string
  /** 直连 FEEDATA_EXTERNAL_API_URL（generic_get）时的 Bearer */
  apiKey: string | undefined
  /** 请求 FEEDATA_ADAPTER_URL 时优先使用（可与直连 key 分离） */
  adapterApiKey: string | undefined
  mode: FeeDataExternalFetchMode
  timeoutMs: number
}

/** EVM 小写；Solana Base58 保留大小写 */
export function canonicalTokenAddressForFeeRequest(chain: Chain, tokenAddress: string): string {
  const t = tokenAddress.trim()
  if (isSolanaChain(chain)) {
    return t
  }
  return t.toLowerCase()
}

export function resolveFeeDataExternalMode(
  explicitMode: string | undefined,
  adapterUrlTrimmed: string,
): FeeDataExternalFetchMode {
  const m = (explicitMode ?? '').trim().toLowerCase()
  if (m === 'proxy_json' || m === 'post_json' || m === 'adapter') {
    return 'proxy_json'
  }
  if (m === 'generic_get' || m === 'get') {
    return 'generic_get'
  }
  // 配置了专用适配器基址时，默认 POST JSON（常见 BFF 形态）
  if (adapterUrlTrimmed.length > 0) {
    return 'proxy_json'
  }
  return 'generic_get'
}

export function resolveEffectiveFeeDataUrl(externalApiUrl: string, adapterUrl: string): string {
  const a = (adapterUrl ?? '').trim()
  if (a.length > 0) {
    return a
  }
  return (externalApiUrl ?? '').trim()
}

/**
 * 对外唯一入口：按 mode 请求 + normalize。
 */
export async function fetchFeeDataViaExternalAdapter(
  chain: Chain,
  tokenAddress: string,
  chainId: number,
  cfg: ExternalFeeFetchConfig,
): Promise<FeeData | null> {
  if (!cfg.enabled) {
    debug('disabled, skipping %s:%s', chain, tokenAddress)
    return null
  }

  const url = resolveEffectiveFeeDataUrl(cfg.externalApiUrl, cfg.adapterUrl)
  if (!url) {
    debug('no URL (set FEEDATA_EXTERNAL_API_URL and/or FEEDATA_ADAPTER_URL)')
    return null
  }

  const adapterTrim = (cfg.adapterUrl ?? '').trim()
  const authKey =
    adapterTrim.length > 0 && url === adapterTrim ? cfg.adapterApiKey || cfg.apiKey : cfg.apiKey
  const headers = buildAuthHeaders(authKey)
  const timeout = cfg.timeoutMs > 0 ? cfg.timeoutMs : EXTERNAL_API_TIMEOUT_DEFAULT
  const addressParam = canonicalTokenAddressForFeeRequest(chain, tokenAddress)

  try {
    let raw: unknown

    if (cfg.mode === 'proxy_json') {
      debug('proxy_json POST %s chainId=%s address=%s', url, String(chainId), addressParam)
      const body = {
        chain,
        chainId,
        address: addressParam,
        token: addressParam,
      }
      const res = await axios.post(url, body, {
        headers,
        timeout,
        validateStatus: (status) => status >= 200 && status < 500,
      } as AxiosRequestConfig)
      if (res.status !== 200) {
        debug('POST status %s for %s:%s', String(res.status), chain, addressParam)
        return null
      }
      raw = res.data
    } else {
      debug('generic_get %s chainId=%s token=%s', url, String(chainId), addressParam)
      const res = await axios.get(url, {
        params: { chain: chainId, token: addressParam },
        headers,
        timeout,
        validateStatus: (status) => status >= 200 && status < 500,
      })
      if (res.status !== 200) {
        debug('GET status %s for %s:%s', String(res.status), chain, addressParam)
        return null
      }
      raw = res.data
    }

    const feeData = normalizeExternalFeePayload(raw)
    if (!feeData || !feeDataHasMeaningfulFields(feeData)) {
      debug('normalize produced empty fee data for %s:%s', chain, addressParam)
      return null
    }

    debug('normalized fee data for %s:%s sellFeeBps=%s buyFeeBps=%s', chain, addressParam, feeData.sellFeeBps, feeData.buyFeeBps)

    return feeData
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    debug('request failed for %s:%s %s', chain, tokenAddress, msg)
    return null
  }
}
