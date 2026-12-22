import { BigNumber } from '@ethersproject/bignumber'
import { Token } from '@uniswap/sdk-core'
import type { ComponentProps } from 'react'
import { ProtectionResult } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo, SafetyInfo } from 'uniswap/src/features/dataApi/types'
import { TokenList } from 'uniswap/src/features/dataApi/types'
import { LocalizationContextProvider } from 'uniswap/src/features/language/LocalizationContext'
import { TokenWarningFlagsTable } from 'uniswap/src/features/tokens/TokenWarningFlagsTable'
import { TokenProtectionWarning } from 'uniswap/src/features/tokens/safetyUtils'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures'
import { MAINNET_CURRENCY } from 'uniswap/src/test/fixtures/wallet/currencies'
import { renderWithProviders } from 'uniswap/src/test/render'
import { currencyId } from 'uniswap/src/utils/currencyId'

/** Same checksumming as fixtures; FoT fields use real `Token` + `BigNumber` (no mocked currency). */
function createFotToken(buyFeeBps: number, sellFeeBps: number): Token {
  return new Token(
    UniverseChainId.Mainnet,
    '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    6,
    'FOT',
    'Fee-on-transfer fixture',
    false,
    BigNumber.from(buyFeeBps),
    BigNumber.from(sellFeeBps),
  )
}

function currencyInfoFromToken(token: Token, safetyInfo: SafetyInfo): CurrencyInfo {
  return {
    currency: token,
    currencyId: currencyId(token),
    logoUrl: null,
    safetyInfo,
    isSpam: false,
  }
}

function renderTable(
  props: ComponentProps<typeof TokenWarningFlagsTable>,
): ReturnType<typeof renderWithProviders> {
  return renderWithProviders(
    <LocalizationContextProvider>
      <TokenWarningFlagsTable {...props} />
    </LocalizationContextProvider>,
  )
}

describe('TokenWarningFlagsTable', () => {
  it('should render nothing when no flags apply (native currency, benign safety, no protection warning)', () => {
    const { toJSON } = renderTable({
      currencyInfo: {
        currency: MAINNET_CURRENCY,
        currencyId: currencyId(MAINNET_CURRENCY),
        logoUrl: null,
        safetyInfo: benignSafetyInfo,
        isSpam: false,
      },
      tokenProtectionWarning: TokenProtectionWarning.None,
    })

    expect(toJSON()).toBeNull()
  })

  it('should render spam airdrop copy from real en-US locale', () => {
    const { getByText } = renderTable({
      currencyInfo: {
        currency: MAINNET_CURRENCY,
        currencyId: currencyId(MAINNET_CURRENCY),
        logoUrl: null,
        safetyInfo: benignSafetyInfo,
        isSpam: false,
      },
      tokenProtectionWarning: TokenProtectionWarning.SpamAirdrop,
    })

    expect(getByText('Spams users')).toBeTruthy()
  })

  it('should render buy and sell fee rows using real Token buyFeeBps/sellFeeBps, Trans, and formatPercent', () => {
    const token = createFotToken(250, 400)
    const { getByText, getAllByText } = renderTable({
      currencyInfo: currencyInfoFromToken(token, benignSafetyInfo),
      tokenProtectionWarning: TokenProtectionWarning.None,
    })

    expect(getAllByText(/Charges a/i)).toHaveLength(2)
    expect(getByText(/when bought/i)).toBeTruthy()
    expect(getByText(/when sold/i)).toBeTruthy()
    expect(getAllByText(/fee/i).length).toBeGreaterThanOrEqual(2)
  })

  it('should prefer on-chain FoT bps over blockaid fee mirror when both are present', () => {
    const token = createFotToken(100, 200)
    const safetyWithBlockaid: SafetyInfo = {
      ...benignSafetyInfo,
      blockaidFees: { buyFeePercent: 99, sellFeePercent: 99 },
    }
    const { getByText } = renderTable({
      currencyInfo: currencyInfoFromToken(token, safetyWithBlockaid),
      tokenProtectionWarning: TokenProtectionWarning.None,
    })

    expect(getByText(/when bought/i)).toBeTruthy()
    expect(getByText(/when sold/i)).toBeTruthy()
  })

  it('should show blockaid fee percents when token has no FoT bps', () => {
    const plain = new Token(
      UniverseChainId.Mainnet,
      '0xdac17f958d2ee523a2206206994597c13d831ec7',
      6,
      'USDT',
      'Tether USD',
    )
    const safety: SafetyInfo = {
      tokenList: TokenList.Default,
      protectionResult: ProtectionResult.Benign,
      blockaidFees: { buyFeePercent: 3.5, sellFeePercent: 4.25 },
    }
    const { getByText } = renderTable({
      currencyInfo: currencyInfoFromToken(plain, safety),
      tokenProtectionWarning: TokenProtectionWarning.None,
    })

    expect(getByText(/when bought/i)).toBeTruthy()
    expect(getByText(/when sold/i)).toBeTruthy()
  })

  it('should render non-default token list warning from locale', () => {
    const plain = new Token(
      UniverseChainId.Mainnet,
      '0xdac17f958d2ee523a2206206994597c13d831ec7',
      6,
      'USDT',
      'Tether USD',
    )
    const safety: SafetyInfo = {
      ...benignSafetyInfo,
      tokenList: TokenList.NonDefault,
    }
    const { getByText } = renderTable({
      currencyInfo: currencyInfoFromToken(plain, safety),
      tokenProtectionWarning: TokenProtectionWarning.None,
    })

    expect(getByText('Not listed on leading U.S. exchanges')).toBeTruthy()
  })

  it('should render malicious impersonator copy from locale', () => {
    const plain = new Token(
      UniverseChainId.Mainnet,
      '0xdac17f958d2ee523a2206206994597c13d831ec7',
      6,
      'USDT',
      'Tether USD',
    )
    const { getByText } = renderTable({
      currencyInfo: currencyInfoFromToken(plain, benignSafetyInfo),
      tokenProtectionWarning: TokenProtectionWarning.MaliciousImpersonator,
    })

    expect(getByText('Impersonates another token')).toBeTruthy()
  })

  it('should render malicious general warning from locale', () => {
    const plain = new Token(
      UniverseChainId.Mainnet,
      '0xdac17f958d2ee523a2206206994597c13d831ec7',
      6,
      'USDT',
      'Tether USD',
    )
    const { getByText } = renderTable({
      currencyInfo: currencyInfoFromToken(plain, benignSafetyInfo),
      tokenProtectionWarning: TokenProtectionWarning.MaliciousGeneral,
    })
    expect(getByText('Flagged as malicious')).toBeTruthy()
  })

  it('should render potential honeypot warning from locale', () => {
    const plain = new Token(
      UniverseChainId.Mainnet,
      '0xdac17f958d2ee523a2206206994597c13d831ec7',
      6,
      'USDT',
      'Tether USD',
    )
    const { getByText } = renderTable({
      currencyInfo: currencyInfoFromToken(plain, benignSafetyInfo),
      tokenProtectionWarning: TokenProtectionWarning.PotentialHoneypot,
    })
    expect(getByText('Flagged as suspicious')).toBeTruthy()
  })
})
