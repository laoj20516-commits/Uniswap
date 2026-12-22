/**
 * DefaultTokenOptions + TokenIcon: real logo URLs from production {@link resolveCurrencyLogoFromInfo}
 * (not mocked). RN Jest uses web PlainImage; {@link TokenOptionItem} resolves to `.web` so TokenIcon mounts.
 *
 * Only non-logo hooks are stubbed so TokenIcon does not require full swap modal wiring.
 * Web PlainImage: `testID` on outer `View`; assert resolved URL on inner `<img src>`.
 */
import { describe, expect, it, jest } from '@jest/globals'
import { screen, within } from '@testing-library/react-native'
import type { Token as SdkToken } from '@uniswap/sdk-core'
import type { ComponentType } from 'react'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { DefaultTokenOptions } from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/DefaultTokenOptions'
import { TokenIcon } from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenIcon'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures/wallet/currencies'
import { render } from 'uniswap/src/test/test-utils'
import { CurrencyField } from 'uniswap/src/types/currency'
import { buildUniswapAssetsMasterLogoUrl } from 'uniswap/src/utils/buildPreferredTokenLogoSources'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { rawGithubHttpsToWebMirrorPath } from 'utilities/src/format/webMirrorPath'
import { PUBLIC_WEB_TOKEN_LOGO_DIR } from 'utilities/src/tokens/tokenLogoUrl'

jest.mock('utilities/src/platform', () => jest.requireActual('utilities/src/platform/index.web.ts'))

jest.mock('ui/src/components/UniversalImage/internal/PlainImage', () => {
  const mod = jest.requireActual(
    'ui/src/components/UniversalImage/internal/PlainImage.web',
  ) as typeof import('ui/src/components/UniversalImage/internal/PlainImage.web')
  return { ...mod }
})

jest.mock(
  'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/TokenOptionItem/TokenOptionItem',
  () => {
    const mod = jest.requireActual(
      'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/TokenOptionItem/TokenOptionItem.web',
    ) as typeof import('uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/TokenOptionItem/TokenOptionItem.web')
    return { TokenOptionItem: mod.TokenOptionItem }
  },
)

jest.mock('uniswap/src/features/transactions/swap/form/hooks/useOnSelectCurrency', () => ({
  useOnSelectCurrency: (): (() => void) => () => {},
}))

jest.mock(
  'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/useSendSelectCurrencyEvent',
  () => ({
    useSendSelectCurrencyEvent: (): (() => void) => () => {},
  }),
)

jest.mock(
  'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/useSwapOutputQuickSelectTokens',
  () => ({
    useSwapOutputQuickSelectTokens: jest.fn(),
  }),
)

jest.mock('uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo', () => ({
  useDerivedSwapInfo: jest.fn(),
}))

import { useDerivedSwapInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo'
import { useSwapOutputQuickSelectTokens } from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/useSwapOutputQuickSelectTokens'
import { createMockDerivedSwapInfo } from 'uniswap/src/test/fixtures/transactions/swap'

const GENERIC_TOKEN_LOGO_PLACEHOLDER = `${PUBLIC_WEB_TOKEN_LOGO_DIR}/logo.png` as const

function currencyInfoWithPlaceholderLogo(token: SdkToken): CurrencyInfo {
  return {
    currency: token,
    currencyId: currencyId(token),
    logoUrl: GENERIC_TOKEN_LOGO_PLACEHOLDER,
    safetyInfo: benignSafetyInfo,
  }
}

/** RNTL `UNSAFE_getByType` expects `ComponentType`, not a bare intrinsic string. */
const ImgHost = 'img' as unknown as ComponentType<{ src?: string }>

describe('DefaultTokenOptions & TokenIcon logos (integration)', () => {
  const usdc = USDC_MAINNET
  const githubHttps = buildUniswapAssetsMasterLogoUrl(usdc.chainId, usdc.address)
  if (!githubHttps) {
    throw new Error('expected USDC Uniswap assets URL')
  }
  const mirrorRel = rawGithubHttpsToWebMirrorPath(githubHttps)
  if (!mirrorRel) {
    throw new Error('expected USDC /web/raw.githubusercontent.com mirror path')
  }

  beforeEach(() => {
    jest.mocked(useDerivedSwapInfo).mockReturnValue(
      createMockDerivedSwapInfo(USDC_MAINNET, DAI, '1000000', '1000000000000000000', {
        chainId: UniverseChainId.Mainnet,
      }),
    )
    jest.mocked(useSwapOutputQuickSelectTokens).mockReturnValue({
      allCurrencyInfos: [currencyInfoWithPlaceholderLogo(usdc)],
      numberOfOptions: 1,
      isLoading: false,
      layoutVariant: 'desktop-header',
      maxTokens: 5,
    })
  })

  it('TokenIcon: placeholder logoUrl resolves to Uniswap assets HTTPS on img src', async () => {
    await render(
      <TokenIcon
        currencyField={CurrencyField.OUTPUT}
        currencyInfo={currencyInfoWithPlaceholderLogo(usdc)}
        index={0}
        numOptions={1}
      />,
    )

    const host = screen.getByTestId('img-token-image')
    const img = within(host).UNSAFE_getByType(ImgHost)
    expect(img.props.src).toBe(mirrorRel)
  })

  it('DefaultTokenOptions: common-token rail uses resolved primary URL (fixture list + real TokenOptions)', async () => {
    await render(<DefaultTokenOptions currencyField={CurrencyField.OUTPUT} />, {
      withSwapFormProvider: true,
    })

    const host = screen.getByTestId('img-token-image')
    const img = within(host).UNSAFE_getByType(ImgHost)
    expect(img.props.src).toBe(mirrorRel)
  })
})
