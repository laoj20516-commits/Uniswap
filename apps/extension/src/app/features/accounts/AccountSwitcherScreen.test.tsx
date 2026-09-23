import { AccountSwitcherScreen } from 'src/app/features/accounts/AccountSwitcherScreen'
import { preloadedExtensionState } from 'src/test/fixtures/redux'
import { render, screen } from 'src/test/test-utils'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { ACCOUNT, ACCOUNT3 } from 'wallet/src/test/fixtures'

const preloadedState = preloadedExtensionState()

// `jest.mock` factories are hoisted above imports, so they may only read `mock`-prefixed bindings.
const mockDappUrl = 'http://example.com'
const mockConnectedAccounts = [ACCOUNT, ACCOUNT3]

jest.mock('src/app/features/dapp/DappContext', () => {
  const real = jest.requireActual(
    'src/app/features/dapp/DappContext',
  ) as typeof import('src/app/features/dapp/DappContext')
  return { ...real, useDappContext: jest.fn(() => ({ dappUrl: mockDappUrl })) }
})

jest.mock('src/app/features/dapp/hooks', () => ({
  useDappConnectedAccounts: jest.fn(() => mockConnectedAccounts),
}))

describe('AccountSwitcherScreen', () => {
  it('renders correctly', async () => {
    const view = render(<AccountSwitcherScreen />, { preloadedState })

    // Wait for Apollo + hooks to settle so snapshot and unmount run inside `act` without warnings.
    await screen.findAllByTestId(TestID.AccountCard)
    expect(view).toMatchSnapshot()
  })
})
