import type { Currency } from '@uniswap/sdk-core'
import { Ether, Token } from '@uniswap/sdk-core'
import { fireEvent, screen } from '@testing-library/react'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { getTokenDetailsURL } from 'graphql/data/util'
import { useCurrency } from 'hooks/Tokens'
import { WebappCard } from 'pages/Landing/components/cards/WebappCard'
import {
  Chain,
  useTokenPromoQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UNI, USDC_BASE } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'
import { useMedia } from 'ui/src/tamagui/useMedia'
import {
  createMockTokenPromoQueryNoData,
  createMockTokenPromoQueryWithMarket,
} from 'test-utils/landingGraphqlQueryTestDoubles'
import { createMockMediaState, mockMediaState } from 'test-utils/mockMediaSize'
import { mocked } from 'test-utils/mocked'
import { renderAndFlush } from 'test-utils/renderAndFlush'

const mockNavigate = jest.fn()

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  useNavigate: () => mockNavigate,
}))

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

jest.mock('hooks/Tokens', () => ({
  useCurrency: jest.fn(),
}))

jest.mock('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks', () => ({
  ...jest.requireActual<
    typeof import('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks')
  >('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'),
  useTokenPromoQuery: jest.fn(),
}))

jest.mock('components/AccountDrawer/MiniPortfolio/PortfolioLogo', () => ({
  PortfolioLogo: ({ size }: { size?: number }): JSX.Element => (
    <div data-testid="portfolio-logo" data-size={String(size ?? '')} />
  ),
}))

const ETH = Ether.onChain(UniverseChainId.Mainnet)
const USDC_BASE_TOKEN = new Token(
  UniverseChainId.Base,
  USDC_BASE.address,
  USDC_BASE.decimals,
  USDC_BASE.symbol,
  'USD Coin',
)
const UNI_MAINNET = UNI[UniverseChainId.Mainnet]
const SOL_NATIVE = {
  chainId: UniverseChainId.Solana,
  decimals: 9,
  symbol: 'SOL',
  name: 'Solana',
  isToken: false,
  isNative: true,
} as Currency

const DESKTOP_MEDIA = createMockMediaState()

type PromoQueryArgs = {
  variables?: { address?: string; chain?: Chain }
  skip?: boolean
}

function mockPromoQueryByChain(): void {
  mocked(useTokenPromoQuery).mockImplementation((args: PromoQueryArgs) => {
    if (args.skip) {
      return createMockTokenPromoQueryNoData()
    }
    const chain = args.variables?.chain
    const address = args.variables?.address
    if (chain === Chain.Ethereum && address === undefined) {
      return createMockTokenPromoQueryWithMarket({
        chain: Chain.Ethereum,
        price: 3200,
        pricePercentChange: 2.5,
      })
    }
    if (chain === Chain.Base && address === USDC_BASE.address) {
      return createMockTokenPromoQueryWithMarket({
        chain: Chain.Base,
        address: USDC_BASE.address,
        price: 1,
        pricePercentChange: -0.01,
      })
    }
    if (chain === Chain.Ethereum && address === UNI_MAINNET.address) {
      return createMockTokenPromoQueryWithMarket({
        chain: Chain.Ethereum,
        address: UNI_MAINNET.address,
        price: 12,
        pricePercentChange: 1.2,
      })
    }
    if (chain === Chain.Solana && address === undefined) {
      return createMockTokenPromoQueryWithMarket({
        chain: Chain.Solana,
        price: 150,
        pricePercentChange: -3.4,
      })
    }
    return createMockTokenPromoQueryWithMarket({
      chain: chain ?? Chain.Ethereum,
      address,
      price: 0,
      pricePercentChange: 0,
    })
  })
}

function mockCurrencies(): void {
  mocked(useCurrency).mockImplementation((address?: string, chainId?: UniverseChainId) => {
    if (chainId === UniverseChainId.Mainnet && address === NATIVE_CHAIN_ID) {
      return ETH
    }
    if (chainId === UniverseChainId.Base && address === USDC_BASE.address) {
      return USDC_BASE_TOKEN
    }
    if (chainId === UniverseChainId.Mainnet && address === UNI_MAINNET.address) {
      return UNI_MAINNET
    }
    if (chainId === UniverseChainId.Solana && address === NATIVE_CHAIN_ID) {
      return SOL_NATIVE
    }
    return undefined
  })
}

describe('WebappCard', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mocked(useMedia).mockReturnValue(DESKTOP_MEDIA)
    mockCurrencies()
    mockPromoQueryByChain()
  })

  it('should render the swap value prop title and web app pill label', async () => {
    await renderAndFlush(<WebappCard />)

    expect(
      screen.getByText('Swapping made simple. Access thousands of tokens on 12+ chains.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Web app')).toBeInTheDocument()
  })

  it('should navigate to the tokens explore page when the value prop card is pressed', async () => {
    await renderAndFlush(<WebappCard />)

    fireEvent.click(
      screen.getByText('Swapping made simple. Access thousands of tokens on 12+ chains.'),
    )

    expect(mockNavigate).toHaveBeenCalledWith('/tokens/ethereum')
  })

  it('should render four token rows with names, symbols, and fiat prices', async () => {
    await renderAndFlush(<WebappCard />)

    expect(screen.getByText('Ether')).toBeInTheDocument()
    expect(screen.getByText('ETH')).toBeInTheDocument()
    expect(screen.getByText('Solana')).toBeInTheDocument()
    expect(screen.getByText('SOL')).toBeInTheDocument()
    expect(screen.getByText('USD Coin')).toBeInTheDocument()
    expect(screen.getByText('USDC')).toBeInTheDocument()
    expect(screen.getByText('Uniswap')).toBeInTheDocument()
    expect(screen.getByText('UNI')).toBeInTheDocument()

    const logos = screen.getAllByTestId('portfolio-logo')
    expect(logos).toHaveLength(4)
    logos.forEach((logo) => {
      expect(logo).toHaveAttribute('data-size', '32')
    })
  })

  it('should use a smaller portfolio logo on medium breakpoints', async () => {
    mockMediaState({ md: true })

    await renderAndFlush(<WebappCard />)

    screen.getAllByTestId('portfolio-logo').forEach((logo) => {
      expect(logo).toHaveAttribute('data-size', '24')
    })
  })

  it('should query native token promos with undefined address and valid EVM or Solana addresses otherwise', async () => {
    await renderAndFlush(<WebappCard />)

    expect(useTokenPromoQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          address: undefined,
          chain: toGraphQLChain(UniverseChainId.Mainnet),
        },
        skip: false,
      }),
    )
    expect(useTokenPromoQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          address: USDC_BASE.address,
          chain: toGraphQLChain(UniverseChainId.Base),
        },
        skip: false,
      }),
    )
    expect(useTokenPromoQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          address: undefined,
          chain: toGraphQLChain(UniverseChainId.Solana),
        },
        skip: false,
      }),
    )
  })

  it('should navigate to token details when a token row is pressed', async () => {
    await renderAndFlush(<WebappCard />)

    fireEvent.click(screen.getByText('UNI'))

    expect(mockNavigate).toHaveBeenCalledWith(
      getTokenDetailsURL({
        address: UNI_MAINNET.address,
        chain: toGraphQLChain(UniverseChainId.Mainnet),
      }),
    )
  })

  it('should navigate to native token details using NATIVE in the URL', async () => {
    await renderAndFlush(<WebappCard />)

    fireEvent.click(screen.getByText('Ether'))

    expect(mockNavigate).toHaveBeenCalledWith(
      getTokenDetailsURL({
        address: NATIVE_CHAIN_ID,
        chain: toGraphQLChain(UniverseChainId.Mainnet),
      }),
    )
  })

  it('should navigate to Solana native token details when the SOL row is pressed', async () => {
    await renderAndFlush(<WebappCard />)

    fireEvent.click(screen.getByText('SOL'))

    expect(mockNavigate).toHaveBeenCalledWith(
      getTokenDetailsURL({
        address: NATIVE_CHAIN_ID,
        chain: toGraphQLChain(UniverseChainId.Solana),
      }),
    )
  })

  it('should render percent change labels from promo data on desktop breakpoints', async () => {
    await renderAndFlush(<WebappCard />)

    expect(screen.getByText('1.20%')).toBeInTheDocument()
    expect(screen.getByText('2.50%')).toBeInTheDocument()
    expect(screen.getByText('3.40%')).toBeInTheDocument()
  })

  it('should not throw when pointer leaves a token row after hover styles apply', async () => {
    await renderAndFlush(<WebappCard />)

    const ethLabel = screen.getByText('Ether')
    expect(() => {
      fireEvent.mouseEnter(ethLabel)
      fireEvent.mouseLeave(ethLabel)
    }).not.toThrow()
  })
})
