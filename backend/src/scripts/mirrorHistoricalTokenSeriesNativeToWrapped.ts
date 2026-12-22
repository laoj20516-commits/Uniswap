/**
 * 通用：historicalVolume.json / historicalTVL.json / historicalPrice.json 等同结构（chainId → tokenAddress → 时间序列点数组）
 * 将原生占位/规范地址下的序列再复制到该链 wrapped native（WETH/WPOL/…）键，与 GraphQL TokenMarket
 * 里 validateAndNormalizeAddress 把原生收成 wrapped 再查 local 一致。
 */
import {
  DEFAULT_NATIVE_ADDRESS,
  NATIVE_ADDRESS_FOR_TRADING_API,
  getChainFromChainId,
  getNativeAddress,
  getWrappedNativeTokenInfoForRoute,
} from '../constants/chainAddresses.js'

export type MirrorNativeSeriesResult = {
  chainsUpdated: number
  keysWritten: number
}

function normalizeEvmKey(addr: string): string {
  return addr.startsWith('0x') || addr.startsWith('0X') ? addr.toLowerCase() : addr
}

function isNonEmptySeries(v: unknown): v is unknown[] {
  return Array.isArray(v) && v.length > 0
}

export function mirrorNativeTokenTimeSeriesToWrappedInPlace(
  data: Record<string, Record<string, unknown[]>>,
): MirrorNativeSeriesResult {
  let chainsUpdated = 0
  let keysWritten = 0

  for (const chainIdStr of Object.keys(data)) {
    const chainId = Number(chainIdStr)
    if (!Number.isFinite(chainId)) {continue}

    const chain = getChainFromChainId(chainId)
    if (!chain) {continue}

    const chainData = data[chainIdStr]
    if (!chainData || typeof chainData !== 'object') {continue}

    const nativeAddr = getNativeAddress(chain)
    const candidates = [
      normalizeEvmKey(nativeAddr),
      DEFAULT_NATIVE_ADDRESS.toLowerCase(),
      NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase(),
    ]
    const uniqueCandidates = [...new Set(candidates)]

    const keysOrdered = Object.keys(chainData)
    let sourceKey: string | null = null
    for (const want of uniqueCandidates) {
      for (const key of keysOrdered) {
        if (!isNonEmptySeries(chainData[key])) {continue}
        if (normalizeEvmKey(key) === want) {
          sourceKey = key
          break
        }
      }
      if (sourceKey) {break}
    }
    if (!sourceKey) {continue}

    const wrappedRaw = getWrappedNativeTokenInfoForRoute(chainId).address
    const wrappedKey = normalizeEvmKey(wrappedRaw)
    const sourceNorm = normalizeEvmKey(sourceKey)

    if (wrappedKey === sourceNorm) {continue}

    const series = chainData[sourceKey]
    if (!isNonEmptySeries(series)) {continue}

    const cloned: unknown = JSON.parse(JSON.stringify(series))
    if (!Array.isArray(cloned)) {continue}
    chainData[wrappedKey] = cloned
    keysWritten++
    chainsUpdated++
  }

  return { chainsUpdated, keysWritten }
}
