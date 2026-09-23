import { CurrencyAmount, Price } from '@uniswap/sdk-core'
import { BaseQuoteFiatAmount } from 'pages/Pool/Positions/create/BaseQuoteFiatAmount'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { directNonEmptyTextNodes } from 'test-utils/directNonEmptyTextNodes'
import { DAI, USDC, WETH } from 'uniswap/src/test/fixtures'
import { useUSDCValue } from 'uniswap/src/features/transactions/hooks/useUSDCPrice'

jest.mock('uniswap/src/features/transactions/hooks/useUSDCPrice', () => ({
  ...jest.requireActual<typeof import('uniswap/src/features/transactions/hooks/useUSDCPrice')>(
    'uniswap/src/features/transactions/hooks/useUSDCPrice',
  ),
  useUSDCValue: jest.fn(() => null),
}))

const useUSDCValueMock = jest.mocked(useUSDCValue)

describe('BaseQuoteFiatAmount', () => {
  beforeEach(() => {
    useUSDCValueMock.mockReturnValue(null)
  })

  it('should not place raw text nodes under Tamagui Flex when nested in a Flex parent', async () => {
    const price = new Price(WETH, DAI, '1', '2000')
    const { container } = await renderAndFlush(
      <div data-testid="host">
        <div data-testid="flex-host" style={{ display: 'flex' }}>
          <BaseQuoteFiatAmount price={price} base={price.baseCurrency} quote={price.quoteCurrency} />
        </div>
      </div>,
    )

    expect(screen.getByText(/DAI\s*=\s*1\s*WETH/i)).toBeInTheDocument()
    const flexHost = container.querySelector('[data-testid="flex-host"]')
    expect(flexHost).not.toBeNull()
    expect(directNonEmptyTextNodes(flexHost as HTMLElement)).toHaveLength(0)
  })

  it('should not render fiat parentheses when USD value is unavailable', async () => {
    const price = new Price(WETH, DAI, '1', '2000')
    useUSDCValueMock.mockReturnValue(null)

    await renderAndFlush(
      <BaseQuoteFiatAmount price={price} base={price.baseCurrency} quote={price.quoteCurrency} />,
    )

    expect(screen.getByText(/DAI\s*=\s*1\s*WETH/i)).toBeInTheDocument()
    expect(screen.queryByText('(')).not.toBeInTheDocument()
    expect(screen.queryByText('(-)')).not.toBeInTheDocument()
  })

  it('should not render fiat parentheses while USD quote is loading', async () => {
    const price = new Price(WETH, DAI, '1', '2000')
    useUSDCValueMock.mockReturnValue(null)

    await renderAndFlush(
      <BaseQuoteFiatAmount price={price} base={price.baseCurrency} quote={price.quoteCurrency} />,
    )

    expect(screen.getByText(/DAI\s*=\s*1\s*WETH/i)).toBeInTheDocument()
    expect(screen.queryByText('(')).not.toBeInTheDocument()
  })

  it('should render fiat parentheses when USD value is available', async () => {
    const price = new Price(WETH, DAI, '1', '2000')
    const usdValue = CurrencyAmount.fromRawAmount(USDC, '3500000000')
    useUSDCValueMock.mockReturnValue(usdValue)

    await renderAndFlush(
      <BaseQuoteFiatAmount price={price} base={price.baseCurrency} quote={price.quoteCurrency} />,
    )

    expect(screen.getByText(/DAI\s*=\s*1\s*WETH/i)).toBeInTheDocument()
    expect(screen.getByText(/\(/)).toBeInTheDocument()
    expect(screen.queryByText('(-)')).not.toBeInTheDocument()
  })
})
