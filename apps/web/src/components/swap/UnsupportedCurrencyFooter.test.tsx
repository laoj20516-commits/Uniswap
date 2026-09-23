import 'test-utils/tokens/mocks'

import userEvent from '@testing-library/user-event'
import { Token } from '@uniswap/sdk-core'
import UnsupportedCurrencyFooter from 'components/swap/UnsupportedCurrencyFooter'
import { useCurrencyInfo } from 'hooks/Tokens'
import { mocked } from 'test-utils/mocked'
import { screen, waitFor, within } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import {
  ProtectionResult,
  SafetyLevel,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { TokenList } from 'uniswap/src/features/dataApi/types'
import { getCurrencySafetyInfo } from 'uniswap/src/features/dataApi/utils'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { ExplorerDataType, getExplorerLink } from 'uniswap/src/utils/linking'
import { shortenAddress } from 'utilities/src/addresses'

const unsupportedTokenAddress = '0x4e83b6287588a96321B2661c5E041845fF7814af'
const unsupportedTokenSymbol = 'ALTDOM-MAR2021'
const unsupportedToken = new Token(1, unsupportedTokenAddress, 18, 'ALTDOM-MAR2021')
const unsupportedTokenExplorerLink = getExplorerLink(
  UniverseChainId.Mainnet,
  unsupportedTokenAddress,
  ExplorerDataType.ADDRESS,
)

jest.setTimeout(15_000)

describe('UnsupportedCurrencyFooter.tsx with unsupported tokens', () => {
  beforeEach(() => {
    mocked(useCurrencyInfo).mockReturnValue({
      currencyId: unsupportedTokenAddress,
      logoUrl: '',
      safetyInfo: getCurrencySafetyInfo(SafetyLevel.Blocked, undefined),
      currency: unsupportedToken,
    })
  })

  it('renders', async () => {
    const { asFragment } = await renderAndFlush(
      <UnsupportedCurrencyFooter show={true} currencies={[unsupportedToken]} />,
    )
    expect(asFragment()).toMatchSnapshot()
  })

  it('works as expected when one unsupported token exists', async () => {
    const rendered = await renderAndFlush(
      <UnsupportedCurrencyFooter show={true} currencies={[unsupportedToken]} />,
    )
    await userEvent.click(screen.getByTestId(TestID.ReadMoreButton))
    expect(await screen.findByText('Unsupported assets', { exact: true })).toBeInTheDocument()
    expect(
      screen.getByText((content) =>
        content.startsWith('Some assets are not available through this interface'),
      ),
    ).toBeInTheDocument()
    expect(screen.getAllByTestId(TestID.UnsupportedTokenCard).length).toBe(1)
    const unsupportedCard = screen.getByTestId(TestID.UnsupportedTokenCard)
    expect(within(unsupportedCard).getByText(unsupportedTokenSymbol)).toBeInTheDocument()
    expect(
      within(unsupportedCard).getByText(shortenAddress(unsupportedTokenAddress)).closest('a'),
    ).toHaveAttribute('href', unsupportedTokenExplorerLink)
    await userEvent.click(screen.getByTestId(TestID.UnsupportedCurrencyModalClose))
    await waitFor(() => expect(rendered.queryByTestId(TestID.UnsupportedTokenCard)).not.toBeInTheDocument())
    expect(rendered.queryByText('Unsupported assets', { exact: true })).toBeNull()
    expect(rendered.queryByTestId(TestID.UnsupportedTokenCard)).toBeNull()
    expect(
      rendered.queryByText((content) =>
        content.startsWith('Some assets are not available through this interface'),
      ),
    ).toBeNull()
  })
})

describe('UnsupportedCurrencyFooter.tsx with no unsupported tokens', () => {
  it('works as expected when no unsupported tokens exist', async () => {
    mocked(useCurrencyInfo).mockReturnValue({
      currencyId: unsupportedTokenAddress,
      logoUrl: '',
      currency: unsupportedToken,
      safetyInfo: {
        tokenList: TokenList.Default,
        protectionResult: ProtectionResult.Benign,
      },
    })
    const rendered = await renderAndFlush(
      <UnsupportedCurrencyFooter show={true} currencies={[unsupportedToken]} />,
    )
    await userEvent.click(screen.getByTestId(TestID.ReadMoreButton))
    expect(await screen.findByText('Unsupported assets', { exact: true })).toBeInTheDocument()
    expect(
      screen.getByText((content) =>
        content.startsWith('Some assets are not available through this interface'),
      ),
    ).toBeInTheDocument()
    expect(rendered.queryByTestId(TestID.UnsupportedTokenCard)).toBeNull()
    await userEvent.click(screen.getByTestId(TestID.UnsupportedCurrencyModalClose))
    await waitFor(() => expect(screen.queryByText('Unsupported assets', { exact: true })).not.toBeInTheDocument())
    expect(rendered.queryByText('Unsupported assets', { exact: true })).toBeNull()
    expect(
      rendered.queryByText((content) =>
        content.startsWith('Some assets are not available through this interface'),
      ),
    ).toBeNull()
  })
})
