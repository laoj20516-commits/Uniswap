/* eslint-disable @typescript-eslint/no-var-requires */
import { AccountSwitcherScreen } from 'src/app/features/accounts/AccountSwitcherScreen'
import { preloadedExtensionState } from 'src/test/fixtures/redux'
import { render, screen } from 'src/test/test-utils'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const preloadedState = preloadedExtensionState()

const SAMPLE_DAPP = 'http://example.com'

jest.mock('src/app/features/dapp/DappContext', () => {
  const real = jest.requireActual('src/app/features/dapp/DappContext')
  return { ...real, useDappContext: jest.fn(() => ({ dappUrl: SAMPLE_DAPP })) }
})

jest.mock('src/app/features/dapp/hooks', () => {
  const { ACCOUNT, ACCOUNT3 } = require('wallet/src/test/fixtures')
  return { useDappConnectedAccounts: jest.fn(() => [ACCOUNT, ACCOUNT3]) }
})

describe('AccountSwitcherScreen', () => {
  it('renders correctly', async () => {
    const view = render(<AccountSwitcherScreen />, { preloadedState })

    // Wait for Apollo + hooks to settle so snapshot and unmount run inside `act` without warnings.
    await screen.findAllByTestId(TestID.AccountCard)
    expect(view).toMatchSnapshot()
  })
})
