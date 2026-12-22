import { describe, expect, it } from '@jest/globals'
import {
  normalizeRpcTokenInfo,
  tokenInfoRpcKey,
} from './tokenMetadataFromRpc.js'

describe('tokenMetadataFromRpc logos', () => {
  it('should preserve logoUrl in normalizeRpcTokenInfo', () => {
    const out = normalizeRpcTokenInfo({
      decimals: 18,
      symbol: 'UQC',
      name: 'Uquid Coin',
      logoUrl: 'https://coin-images.coingecko.com/coins/images/1341/large/uquid-coin.png?1696502403',
    })
    expect(out?.logoUrl).toBe(
      'https://coin-images.coingecko.com/coins/images/1341/large/uquid-coin.png?1696502403',
    )
  })

  it('should inherit logoUrl from fallback when raw omits it', () => {
    const out = normalizeRpcTokenInfo(
      { decimals: 18, symbol: 'UQC', name: 'Uquid Coin' },
      {
        decimals: 18,
        symbol: 'UQC',
        name: 'Uquid Coin',
        logoUrl: 'https://coin-images.coingecko.com/coins/images/1341/large/uquid-coin.png?1696502403',
      },
    )
    expect(out?.logoUrl).toBe(
      'https://coin-images.coingecko.com/coins/images/1341/large/uquid-coin.png?1696502403',
    )
  })

  it('should use tokenInfoRpcKey for chain+address lookups', () => {
    expect(tokenInfoRpcKey(1, '0xAbC')).toBe('1_0xabc')
  })
})
