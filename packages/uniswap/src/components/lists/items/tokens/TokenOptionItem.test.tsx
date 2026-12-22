/**
 * Integration-style tests: real {@link Token} from sdk fixtures, real `currencyId` / `logoUrl` strings
 * (Uniswap assets https + `/web/raw…` mirror paths), and real providers via default async
 * {@link render} from `uniswap/src/test/test-utils` (flush after mount).
 *
 * Jest runs the RN stack; align UniversalImage with the same {@link PlainImage.web} resolution as
 * {@link CurrencyLogo.test.tsx} (not a hand-written image stub).
 */
import { fireEvent } from '@testing-library/react-native'
import type { Token as SdkToken } from '@uniswap/sdk-core'
import {
  TokenContextMenuVariant,
  TokenOptionItem,
} from 'uniswap/src/components/lists/items/tokens/TokenOptionItem'
import {
  OnchainItemListOptionType,
  type TokenOption,
} from 'uniswap/src/components/lists/items/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { DAI, USDC, WBTC } from 'uniswap/src/test/fixtures/lib/sdk'
import { tokenOptionTestId } from 'uniswap/src/test/fixtures/testIDs'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures/wallet/currencies'
import { lowercaseEvmAddress } from 'uniswap/src/test/helpers/evmAddress'
import { render } from 'uniswap/src/test/test-utils'
import { getSymbolDisplayText } from 'uniswap/src/utils/currency'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { shortenAddress } from 'utilities/src/addresses'
import { WEB_RAW_GITHUB_MIRROR_PREFIX } from 'utilities/src/format/urls'

jest.mock('ui/src/components/UniversalImage/internal/PlainImage', () => ({
  ...jest.requireActual('ui/src/components/UniversalImage/internal/PlainImage.web'),
}))

const DAI_ASSETS_LOGO_HTTPS =
  'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x6b175474e89094c44da98b954eedeac495271d0f/logo.png'

const DAI_ASSETS_LOGO_MIRROR_WEB = `${WEB_RAW_GITHUB_MIRROR_PREFIX}Uniswap/assets/master/blockchains/ethereum/assets/0x6b175474e89094c44da98b954eedeac495271d0f/logo.png`

function currencyInfoFromToken(
  token: SdkToken,
  logoUrl: string | null,
  overrides?: Partial<CurrencyInfo>,
): CurrencyInfo {
  return {
    currency: token,
    currencyId: currencyId(token),
    safetyInfo: benignSafetyInfo,
    logoUrl,
    ...overrides,
  }
}

function tokenOptionFrom(
  token: SdkToken,
  logoUrl: string | null,
  quantity: number | null,
  balanceUSD: number | null,
  overrides?: Partial<CurrencyInfo>,
): TokenOption {
  return {
    type: OnchainItemListOptionType.Token,
    quantity,
    balanceUSD,
    currencyInfo: currencyInfoFromToken(token, logoUrl, overrides),
  }
}

describe('TokenOptionItem', () => {
  it('renders non-legacy row with real Uniswap assets https logoUrl, title, symbol, and token row testID', async () => {
    const option = tokenOptionFrom(DAI, DAI_ASSETS_LOGO_HTTPS, null, null)
    const onPress = jest.fn()

    const view = await render(
      <TokenOptionItem
        contextMenuVariant={TokenContextMenuVariant.TokenSelector}
        option={option}
        onPress={onPress}
      />,
    )

    expect(view.getByTestId(tokenOptionTestId(UniverseChainId.Mainnet, 'DAI'))).toBeTruthy()
    expect(view.getByText('Dai Stablecoin')).toBeTruthy()
    expect(view.getByText('DAI')).toBeTruthy()
    expect(view.getByTestId('token-logo')).toBeTruthy()
  })

  it('renders non-legacy DAI when logoUrl is /web/raw.githubusercontent.com Uniswap mirror (matches backend getLogoUrlForToken)', async () => {
    const option = tokenOptionFrom(DAI, DAI_ASSETS_LOGO_MIRROR_WEB, null, null)
    const view = await render(
      <TokenOptionItem
        contextMenuVariant={TokenContextMenuVariant.TokenSelector}
        option={option}
        onPress={jest.fn()}
      />,
    )
    expect(view.getByTestId(tokenOptionTestId(UniverseChainId.Mainnet, 'DAI'))).toBeTruthy()
    expect(view.getByText('Dai Stablecoin')).toBeTruthy()
    expect(view.getByTestId('token-logo')).toBeTruthy()
  })

  it('renders non-legacy row with real /web/raw.githubusercontent.com mirror logoUrl (backend-style path)', async () => {
    const mirrorForUsdc = `${WEB_RAW_GITHUB_MIRROR_PREFIX}Uniswap/assets/master/blockchains/ethereum/assets/${lowercaseEvmAddress(
      USDC.address,
    )}/logo.png`
    const optionUsdc = tokenOptionFrom(USDC, mirrorForUsdc, null, null)

    const view = await render(
      <TokenOptionItem
        contextMenuVariant={TokenContextMenuVariant.Search}
        option={optionUsdc}
        onPress={jest.fn()}
      />,
    )

    expect(
      view.getByTestId(tokenOptionTestId(UniverseChainId.Mainnet, USDC.symbol ?? '')),
    ).toBeTruthy()
    const usdcSubtitle = getSymbolDisplayText(USDC.symbol)
    expect(usdcSubtitle).toBeTruthy()
    expect(view.getByText(usdcSubtitle as string)).toBeTruthy()
    expect(view.getByTestId('token-logo')).toBeTruthy()
  })

  it('shows shortened address when showTokenAddress is true (ERC20)', async () => {
    const option = tokenOptionFrom(
      WBTC,
      DAI_ASSETS_LOGO_HTTPS.replace(
        lowercaseEvmAddress(DAI.address),
        lowercaseEvmAddress(WBTC.address),
      ),
      null,
      null,
    )
    const view = await render(
      <TokenOptionItem
        showTokenAddress
        contextMenuVariant={TokenContextMenuVariant.TokenSelector}
        option={option}
        onPress={jest.fn()}
      />,
    )

    expect(view.getByText(shortenAddress(String(WBTC.address)))).toBeTruthy()
  })

  it('legacy layout renders balance / quantity and uses CurrencyLogo', async () => {
    const option = tokenOptionFrom(DAI, DAI_ASSETS_LOGO_HTTPS, 12.5, 42)
    const onPress = jest.fn()

    const view = await render(
      <TokenOptionItem
        tokenWarningDismissed
        balance="$42.00"
        option={option}
        quantity={12.5}
        quantityFormatted="12.5 DAI"
        showWarnings={false}
        onPress={onPress}
      />,
    )

    expect(view.getByTestId(tokenOptionTestId(UniverseChainId.Mainnet, 'DAI'))).toBeTruthy()
    expect(view.getByText('12.5 DAI')).toBeTruthy()
    expect(view.getByText('$42.00')).toBeTruthy()
    expect(view.getByTestId('token-logo')).toBeTruthy()
  })

  it('invokes onPress when legacy row is pressed and warnings are not blocking', async () => {
    const option = tokenOptionFrom(DAI, DAI_ASSETS_LOGO_HTTPS, 1, 1)
    const onPress = jest.fn()

    const view = await render(
      <TokenOptionItem
        tokenWarningDismissed
        balance="$1"
        option={option}
        quantity={1}
        showWarnings={false}
        onPress={onPress}
      />,
    )

    fireEvent.press(view.getByTestId(tokenOptionTestId(UniverseChainId.Mainnet, 'DAI')))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('invokes onPress when non-legacy row is pressed', async () => {
    const option = tokenOptionFrom(
      USDC,
      DAI_ASSETS_LOGO_HTTPS.replace(
        lowercaseEvmAddress(DAI.address),
        lowercaseEvmAddress(USDC.address),
      ),
      null,
      null,
    )
    const onPress = jest.fn()

    const view = await render(
      <TokenOptionItem
        contextMenuVariant={TokenContextMenuVariant.TokenSelector}
        option={option}
        onPress={onPress}
      />,
    )

    fireEvent.press(view.getByTestId(tokenOptionTestId(UniverseChainId.Mainnet, USDC.symbol ?? '')))
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
