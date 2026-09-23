import { getOgDisplayName } from './ogDisplayName'
import type { Data } from './cache'

describe('getOgDisplayName', () => {
  it('should prefer Data.name for OG rendering', () => {
    const data: Data = {
      title: 'WBTC/WETH on Uniswap',
      image: 'https://example.com/og.png',
      url: 'https://example.com/pool',
      name: 'WBTC/WETH',
    }
    expect(getOgDisplayName(data)).toBe('WBTC/WETH')
  })

  it('should fall back to title when name is absent', () => {
    const data: Data = {
      title: 'Legacy title only',
      image: 'https://example.com/og.png',
      url: 'https://example.com/pool',
    }
    expect(getOgDisplayName(data)).toBe('Legacy title only')
  })
})
