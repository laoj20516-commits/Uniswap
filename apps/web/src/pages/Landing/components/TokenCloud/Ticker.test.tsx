import { screen } from '@testing-library/react'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { TokenStandard, type InteractiveToken } from 'pages/Landing/assets/approvedTokens'
import { Ticker } from 'pages/Landing/components/TokenCloud/Ticker'
import {
  createMockCollectionPromoQueryEmptyEdges,
  createMockCollectionPromoQueryNoData,
  createMockTokenPromoQueryNoData,
  createMockTokenPromoQueryWithoutMarket,
} from 'test-utils/landingGraphqlQueryTestDoubles'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { mocked } from 'test-utils/mocked'
import type { ItemPoint } from 'uniswap/src/components/IconCloud/IconCloud'
import {
  Chain,
  useCollectionPromoQuery,
  useTokenPromoQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

jest.mock('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks', () => ({
  ...jest.requireActual<
    typeof import('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks')
  >('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'),
  useTokenPromoQuery: jest.fn(),
  useCollectionPromoQuery: jest.fn(),
}))

function createItemPoint(overrides: Partial<InteractiveToken>): ItemPoint<InteractiveToken> {
  return {
    x: 0,
    y: 0,
    blur: 0,
    size: 64,
    color: '#000',
    opacity: 1,
    rotation: 0,
    delay: 0,
    floatDuration: 1,
    floatingElementPosition: 'right',
    itemData: {
      name: 'Mock NFT',
      symbol: 'MOCK',
      address: '0x0000000000000000000000000000000000000001',
      chain: Chain.Ethereum,
      standard: TokenStandard.ERC721,
      color: '#000',
      logoUrl: 'https://example.com/logo.png',
      ...overrides,
    },
  }
}

describe('Ticker', () => {
  beforeEach(() => {
    mocked(useTokenPromoQuery).mockReturnValue(createMockTokenPromoQueryNoData())
  })

  it('should render ERC721 ticker with zero change when CollectionPromo returns no edges', async () => {
    mocked(useCollectionPromoQuery).mockReturnValue(createMockCollectionPromoQueryEmptyEdges())

    await renderAndFlush(<Ticker itemPoint={createItemPoint({ symbol: 'BAYC' })} />)

    expect(screen.getByText('BAYC')).toBeInTheDocument()
    expect(screen.getByText('0.00%')).toBeInTheDocument()
  })

  it('should render ERC20 ticker with zero change when TokenPromo omits market data', async () => {
    mocked(useCollectionPromoQuery).mockReturnValue(createMockCollectionPromoQueryNoData())
    mocked(useTokenPromoQuery).mockReturnValue(createMockTokenPromoQueryWithoutMarket())

    await renderAndFlush(
      <Ticker
        itemPoint={createItemPoint({
          symbol: 'ETH',
          address: NATIVE_CHAIN_ID,
          standard: TokenStandard.ERC20,
        })}
      />,
    )

    expect(screen.getByText('ETH')).toBeInTheDocument()
    expect(screen.getByText('0.00%')).toBeInTheDocument()
  })
})
