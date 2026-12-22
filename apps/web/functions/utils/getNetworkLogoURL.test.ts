import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import getNetworkLogoUrl from './getNetworkLogoURL'

/** 与本地 `yarn dev` / Cloudflare Pages 一致；无环境变量时默认 CRA 开发端口。 */
const WEB_ORIGIN = (process.env.CLOUD_TEST_WEB_ORIGIN ?? 'http://127.0.0.1:3000').replace(/\/$/, '')

describe('getNetworkLogoURL', () => {
  it('returns empty string for unknown network', () => {
    expect(getNetworkLogoUrl('ETHEREUM', WEB_ORIGIN)).toBe('')
    expect(getNetworkLogoUrl('', WEB_ORIGIN)).toBe('')
  })

  it.each([
    [Chain.Polygon, '/images/logos/Polygon_Logo.png'],
    [Chain.Arbitrum, '/images/logos/Arbitrum_Logo.png'],
    [Chain.Optimism, '/images/logos/Optimism_Logo.png'],
    [Chain.Celo, '/images/logos/Celo_Logo.png'],
    [Chain.Base, '/images/logos/Base_Logo.png'],
    [Chain.Bnb, '/images/logos/BNB_Logo.png'],
    [Chain.Avalanche, '/images/logos/Avax_Logo.png'],
    [Chain.Blast, '/images/logos/Blast_Logo.png'],
    [Chain.Zora, '/images/logos/Zora_Logo.png'],
    [Chain.Zksync, '/images/logos/zkSync_Logo.png'],
  ])('maps %s to static path under origin', (chain, pathSuffix) => {
    expect(getNetworkLogoUrl(chain, WEB_ORIGIN)).toBe(`${WEB_ORIGIN}${pathSuffix}`)
  })
})
