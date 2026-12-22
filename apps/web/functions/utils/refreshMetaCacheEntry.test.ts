import { DEFAULT_NATIVE_PLACEHOLDER_ADDRESS, NATIVE_CHAIN_ID } from 'constants/tokens'
import type { Data } from './cache'
import { refreshTokenMetaCacheEntry } from './refreshMetaCacheEntry'

describe('refreshTokenMetaCacheEntry', () => {
  it('should refresh page url and canonical OG image on cache hit', () => {
    const cached: Data = {
      title: 'Get ETH on Uniswap',
      name: 'Ether',
      image: 'http://old.example/api/image/tokens/ethereum/stale',
      url: 'http://old.example/tokens/ethereum/stale',
    }
    const refreshed = refreshTokenMetaCacheEntry(
      cached,
      'http://localhost:3000',
      'ethereum',
      DEFAULT_NATIVE_PLACEHOLDER_ADDRESS,
      'http://localhost:3000/explore/tokens/ethereum/NATIVE',
    )
    expect(refreshed.url).toBe('http://localhost:3000/explore/tokens/ethereum/NATIVE')
    expect(refreshed.image).toBe(`http://localhost:3000/api/image/tokens/ethereum/${NATIVE_CHAIN_ID}`)
  })
})
