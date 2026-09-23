import { describe, expect, it } from '@jest/globals'
import {
  HTTPS_RAW_GITHUB_LOGO_IN_TEXT_RE,
  HTTPS_TOKEN_ICONS_S3_LOGO_IN_TEXT_RE,
  TOKEN_ICONS_S3_EVM_MIRROR_REL_RE,
  TOKEN_LOGOS_MIRROR_REL_RE,
  UNISWAP_ASSETS_ETHEREUM_LOGO_MIRROR_REL_RE,
  UNISWAP_ASSETS_LOGO_MIRROR_REL_RE,
  WEB_MIRROR_RAW_GITHUB_IN_TEXT_RE,
  WEB_MIRROR_TOKEN_ICONS_S3_IN_TEXT_RE,
  WEB_MIRROR_TOKEN_LOGOS_IN_TEXT_RE,
} from 'utilities/src/format/webMirrorLogPatterns'

const ETH_DAI =
  'raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x6B175474E89094C44Da98b954EedeAC495271d0F/logo.png'

describe('webMirrorLogPatterns', () => {
  it('captures /web/raw.githubusercontent.com paths from dev console lines', () => {
    const line =
      'GET http://localhost:3000/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x6B175474E89094C44Da98b954EedeAC495271d0F/logo.png 504'
    const m = [...line.matchAll(WEB_MIRROR_RAW_GITHUB_IN_TEXT_RE)]
    expect(m).toHaveLength(1)
    expect(m[0]?.[1]).toBe(ETH_DAI)
  })

  it('captures /web/token-icons.s3.amazonaws.com paths from dev console lines', () => {
    const line =
      'GET http://localhost:3000/web/token-icons.s3.amazonaws.com/0x98a878b1cd98131b271883b390f68d2c90674665.png 504'
    const m = [...line.matchAll(WEB_MIRROR_TOKEN_ICONS_S3_IN_TEXT_RE)]
    expect(m).toHaveLength(1)
    expect(m[0]?.[1]).toBe(
      'token-icons.s3.amazonaws.com/0x98a878b1cd98131b271883b390f68d2c90674665.png',
    )
  })

  it('matches https raw GitHub and S3 logo URLs in logs', () => {
    expect(
      HTTPS_RAW_GITHUB_LOGO_IN_TEXT_RE.test(
        'GET https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
      ),
    ).toBe(true)
    expect(
      HTTPS_TOKEN_ICONS_S3_LOGO_IN_TEXT_RE.test(
        'GET https://token-icons.s3.amazonaws.com/0x98a878b1cd98131b271883b390f68d2c90674665.png',
      ),
    ).toBe(true)
  })

  it('UNISWAP_ASSETS_LOGO_MIRROR_REL_RE extracts network and address', () => {
    const m = ETH_DAI.match(UNISWAP_ASSETS_LOGO_MIRROR_REL_RE)
    expect(m?.[1]).toBe('ethereum')
    expect(m?.[2]).toBe('0x6B175474E89094C44Da98b954EedeAC495271d0F')
  })

  it('UNISWAP_ASSETS_ETHEREUM_LOGO_MIRROR_REL_RE is mainnet-only', () => {
    expect(ETH_DAI.match(UNISWAP_ASSETS_ETHEREUM_LOGO_MIRROR_REL_RE)?.[1]).toBe(
      '0x6B175474E89094C44Da98b954EedeAC495271d0F',
    )
    expect(
      'raw.githubusercontent.com/Uniswap/assets/master/blockchains/arbitrum/assets/0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9/logo.png'.match(
        UNISWAP_ASSETS_ETHEREUM_LOGO_MIRROR_REL_RE,
      ),
    ).toBeNull()
  })

  it('captures /web/token-logos/{chainId}_{address}.png from dev console lines', () => {
    const line =
      'GET http://localhost:3000/web/token-logos/1_0x4c9edd5852cd905f086c759e8383e09bff1e68b3.png 404 (Not Found)'
    const m = [...line.matchAll(WEB_MIRROR_TOKEN_LOGOS_IN_TEXT_RE)]
    expect(m).toHaveLength(1)
    expect(m[0]?.[1]).toBe('token-logos/1_0x4c9edd5852cd905f086c759e8383e09bff1e68b3.png')
  })

  it('TOKEN_LOGOS_MIRROR_REL_RE extracts chainId and address', () => {
    const rel = 'token-logos/1_0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0.png'
    expect(rel.match(TOKEN_LOGOS_MIRROR_REL_RE)?.[1]).toBe('1')
    expect(rel.match(TOKEN_LOGOS_MIRROR_REL_RE)?.[2]).toBe(
      '0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0',
    )
  })

  it('TOKEN_ICONS_S3_EVM_MIRROR_REL_RE matches S3 mirror rel', () => {
    const rel = 'token-icons.s3.amazonaws.com/0xdac17f958d2ee523a2206206994597c13d831ec7.png'
    expect(rel.match(TOKEN_ICONS_S3_EVM_MIRROR_REL_RE)?.[1]).toBe(
      '0xdac17f958d2ee523a2206206994597c13d831ec7',
    )
    expect(
      'token-icons.s3.amazonaws.com/eth.png'.match(TOKEN_ICONS_S3_EVM_MIRROR_REL_RE),
    ).toBeNull()
  })
})
