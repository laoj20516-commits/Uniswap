/**
 * Integration-style: real {@link resolveCurrencyLogoFromInfo} / {@link buildUniswapAssetsMasterLogoUrl}
 * (no mock of logo resolution). Uses jsdom so {@link PlainImage.web} `<img>` is available (see MOB-3485).
 *
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from '@jest/globals'
import { screen, within } from '@testing-library/react-native'
import type { Token as SdkToken } from '@uniswap/sdk-core'
import type { ComponentType } from 'react'
import { TokenLogo } from 'uniswap/src/components/CurrencyLogo/TokenLogo'
import { TokenPill } from 'uniswap/src/components/TokenSelector/items/tokens/SuggestedToken'
import { TokenCard } from 'uniswap/src/components/TokenSelector/items/tokens/TokenCard'
import {
  OnchainItemSectionName,
  type OnchainItemSection,
} from 'uniswap/src/components/lists/OnchainItemList/types'
import {
  OnchainItemListOptionType,
  type TokenOption,
} from 'uniswap/src/components/lists/items/types'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures/wallet/currencies'
import { render } from 'uniswap/src/test/test-utils'
import { buildUniswapAssetsMasterLogoUrl } from 'uniswap/src/utils/buildPreferredTokenLogoSources'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { resolveCurrencyLogoFromInfo } from 'uniswap/src/utils/resolveCurrencyLogoFromInfo'
import { rawGithubHttpsToWebMirrorPath } from 'utilities/src/format/webMirrorPath'
import { PUBLIC_WEB_TOKEN_LOGO_DIR } from 'utilities/src/tokens/tokenLogoUrl'

jest.mock('utilities/src/platform', () => jest.requireActual('utilities/src/platform/index.web.ts'))

jest.mock('ui/src/components/UniversalImage/internal/PlainImage', () => {
  const mod = jest.requireActual(
    'ui/src/components/UniversalImage/internal/PlainImage.web',
  ) as typeof import('ui/src/components/UniversalImage/internal/PlainImage.web')
  return { ...mod }
})

const GENERIC_TOKEN_LOGO_PLACEHOLDER = `${PUBLIC_WEB_TOKEN_LOGO_DIR}/logo.png` as const

function currencyInfoWithPlaceholderLogo(token: SdkToken): CurrencyInfo {
  return {
    currency: token,
    currencyId: currencyId(token),
    logoUrl: GENERIC_TOKEN_LOGO_PLACEHOLDER,
    safetyInfo: benignSafetyInfo,
  }
}

function tokenOptionFixture(token: SdkToken): TokenOption {
  return {
    type: OnchainItemListOptionType.Token,
    currencyInfo: currencyInfoWithPlaceholderLogo(token),
    quantity: null,
    balanceUSD: null,
  }
}

const suggestedSection: OnchainItemSection<TokenOption[]> = {
  sectionKey: OnchainItemSectionName.SuggestedTokens,
  data: [],
}

/** RNTL `UNSAFE_getByType` expects `ComponentType`, not a bare intrinsic string. */
const ImgHost = 'img' as unknown as ComponentType<{ src?: string }>

describe('TokenSelector item logos (integration, real resolve)', () => {
  const usdc = USDC_MAINNET
  const githubHttps = buildUniswapAssetsMasterLogoUrl(usdc.chainId, usdc.address)
  if (!githubHttps) {
    throw new Error('expected USDC Uniswap assets URL')
  }
  const mirrorRel = rawGithubHttpsToWebMirrorPath(githubHttps)
  if (!mirrorRel) {
    throw new Error('expected USDC /web/raw.githubusercontent.com mirror path')
  }

  it('resolveCurrencyLogoFromInfo maps placeholder logoUrl to web mirror primary uri', () => {
    const resolved = resolveCurrencyLogoFromInfo(currencyInfoWithPlaceholderLogo(usdc))
    expect(resolved.uri).toBe(mirrorRel)
  })

  it('TokenLogo renders img with mirror src when url is set explicitly', async () => {
    await render(
      <TokenLogo chainId={usdc.chainId} size={24} symbol={usdc.symbol} url={mirrorRel} />,
    )
    const host = screen.getByTestId('img-token-image')
    const img = within(host).UNSAFE_getByType(ImgHost)
    expect(img.props.src).toBe(mirrorRel)
  })
  it('TokenCard: placeholder backend logoUrl resolves to Uniswap assets HTTPS on img src', async () => {
    await render(
      <TokenCard
        index={0}
        section={suggestedSection}
        showChainLabel={false}
        token={tokenOptionFixture(usdc)}
        onSelectCurrency={jest.fn()}
      />,
    )

    const host = screen.getByTestId('img-token-image')
    const img = within(host).UNSAFE_getByType(ImgHost)
    expect(img.props.src).toBe(mirrorRel)
  })

  it('TokenPill (SuggestedToken): same placeholder → same primary img src', async () => {
    await render(
      <TokenPill
        index={0}
        section={suggestedSection}
        showChainLabel={false}
        token={tokenOptionFixture(usdc)}
        onSelectCurrency={jest.fn()}
      />,
    )

    const host = screen.getByTestId('img-token-image')
    const img = within(host).UNSAFE_getByType(ImgHost)
    expect(img.props.src).toBe(mirrorRel)
  })
})
