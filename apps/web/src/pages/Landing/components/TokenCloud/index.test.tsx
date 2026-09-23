/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { getTokenDetailsURL } from 'graphql/data/util'
import {
  approvedERC20,
  approvedERC721,
  InteractiveToken,
  TokenStandard,
} from 'pages/Landing/assets/approvedTokens'
import { resolveLandingTokenLogoUrl } from 'pages/Landing/assets/resolveLandingTokenLogoUrl'
import type { ItemPoint } from 'uniswap/src/components/IconCloud/IconCloud'
import { TokenCloud } from 'pages/Landing/components/TokenCloud'
import { mixArrays } from 'uniswap/src/components/IconCloud/utils'
import { mocked } from 'test-utils/mocked'

const mockNavigate = jest.fn()

const expectedTokenList = [
  ...approvedERC20.slice(0, 3),
  ...approvedERC721.slice(0, 2),
].map((token) => ({
  ...token,
  logoUrl: resolveLandingTokenLogoUrl(token.logoUrl),
})) as InteractiveToken[]

jest.mock('uniswap/src/components/IconCloud/utils', () => {
  const { approvedERC20: erc20List, approvedERC721: erc721List } = jest.requireActual<
    typeof import('pages/Landing/assets/approvedTokens')
  >('pages/Landing/assets/approvedTokens')

  const tokenList = [...erc20List.slice(0, 3), ...erc721List.slice(0, 2)]

  return {
    ...jest.requireActual<typeof import('uniswap/src/components/IconCloud/utils')>(
      'uniswap/src/components/IconCloud/utils',
    ),
    mixArrays: jest.fn(() => tokenList),
  }
})

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  useNavigate: () => mockNavigate,
}))

jest.mock('pages/Landing/components/TokenCloud/Ticker', () => ({
  Ticker: ({ itemPoint }: { itemPoint: { itemData: { symbol: string } } }): JSX.Element => (
    <span data-testid="ticker">{itemPoint.itemData.symbol}</span>
  ),
}))

type IconCloudProps = {
  data: InteractiveToken[]
  onPress?: (item: ItemPoint<InteractiveToken>) => void
  renderOuterElement?: (item: ItemPoint<InteractiveToken>) => JSX.Element
  getElementRounded?: (item: ItemPoint<InteractiveToken>) => boolean
}

const iconCloudTestState: { props?: IconCloudProps } = {}

jest.mock('uniswap/src/components/IconCloud/IconCloud', () => {
  const {
    approvedERC20: erc20List,
    approvedERC721: erc721List,
    TokenStandard: Standard,
  } = jest.requireActual<typeof import('pages/Landing/assets/approvedTokens')>(
    'pages/Landing/assets/approvedTokens',
  )

  function createItemPoint(itemData: InteractiveToken): ItemPoint<InteractiveToken> {
    return {
      x: 0,
      y: 0,
      blur: 0,
      size: 64,
      color: itemData.color,
      opacity: 1,
      rotation: 0,
      delay: 0,
      floatDuration: 1,
      floatingElementPosition: 'right',
      itemData,
    }
  }

  return {
    IconCloud: (props: IconCloudProps): JSX.Element => {
      iconCloudTestState.props = props
      const data = props.data ?? []
      const erc20Item = createItemPoint(
        data.find((token) => token.standard === Standard.ERC20) ?? erc20List[0],
      )
      const erc721Item = createItemPoint(
        data.find((token) => token.standard === Standard.ERC721) ?? erc721List[0],
      )

      return (
        <div data-testid="icon-cloud">
          <div data-testid="outer-element">{props.renderOuterElement?.(erc20Item)}</div>
          <button
            type="button"
            data-testid="press-erc20"
            onClick={() => props.onPress?.(erc20Item)}
          >
            erc20
          </button>
          <button
            type="button"
            data-testid="press-erc721"
            onClick={() => props.onPress?.(erc721Item)}
          >
            erc721
          </button>
          <span data-testid="erc20-rounded">
            {String(props.getElementRounded?.(erc20Item) ?? false)}
          </span>
          <span data-testid="erc721-rounded">
            {String(props.getElementRounded?.(erc721Item) ?? false)}
          </span>
        </div>
      )
    },
  }
})

describe('TokenCloud', () => {
  beforeEach(() => {
    mockNavigate.mockClear()
    iconCloudTestState.props = undefined
    mocked(mixArrays).mockReturnValue(expectedTokenList)
  })

  it('should pass the mixed approved token list to IconCloud', () => {
    render(<TokenCloud />)

    expect(screen.getByTestId('icon-cloud')).toBeInTheDocument()
    expect(iconCloudTestState.props?.data).toEqual(expectedTokenList)
    expect(
      iconCloudTestState.props?.data.some((token) => token.standard === TokenStandard.ERC20),
    ).toBe(true)
    expect(
      iconCloudTestState.props?.data.some((token) => token.standard === TokenStandard.ERC721),
    ).toBe(true)
  })

  it('should render Ticker as the outer element for cloud items', () => {
    render(<TokenCloud />)

    expect(screen.getByTestId('outer-element')).toContainElement(screen.getByTestId('ticker'))
    expect(screen.getByTestId('ticker')).toHaveTextContent(
      expectedTokenList.find((token) => token.standard === TokenStandard.ERC20)!.symbol,
    )
  })

  it('should treat ERC20 items as rounded and ERC721 items as not rounded', () => {
    render(<TokenCloud />)

    expect(screen.getByTestId('erc20-rounded')).toHaveTextContent('true')
    expect(screen.getByTestId('erc721-rounded')).toHaveTextContent('false')
  })

  it('should navigate to token details when an ERC20 item is pressed', () => {
    render(<TokenCloud />)

    const erc20Token =
      iconCloudTestState.props?.data.find((token) => token.standard === TokenStandard.ERC20) ??
      approvedERC20[0]

    fireEvent.click(screen.getByTestId('press-erc20'))

    expect(mockNavigate).toHaveBeenCalledWith(
      getTokenDetailsURL({
        address: erc20Token.address,
        chain: erc20Token.chain,
      }),
    )
  })

  it('should navigate to the NFT collection page when an ERC721 item is pressed', () => {
    render(<TokenCloud />)

    const erc721Token =
      iconCloudTestState.props?.data.find((token) => token.standard === TokenStandard.ERC721) ??
      approvedERC721[0]

    fireEvent.click(screen.getByTestId('press-erc721'))

    expect(mockNavigate).toHaveBeenCalledWith(`/nfts/collection/${erc721Token.address}`)
  })
})
