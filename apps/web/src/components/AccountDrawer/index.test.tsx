import AccountDrawer from 'components/AccountDrawer'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { useAccount } from 'hooks/useAccount'
import { useIsUniExtensionConnected } from 'hooks/useIsUniExtensionConnected'
import userEvent from '@testing-library/user-event'
import { createMockAppAccountConnected } from 'test-utils/appAccountTestDoubles'
import { createMockMediaAtBreakpoint, createMockMediaState } from 'test-utils/mockMediaSize'
import { mocked } from 'test-utils/mocked'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { useMedia } from 'ui/src/tamagui/useMedia'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

jest.mock('components/AccountDrawer/MiniPortfolio/hooks', () => ({
  ...jest.requireActual('components/AccountDrawer/MiniPortfolio/hooks'),
  useAccountDrawer: jest.fn(),
}))

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('hooks/useIsUniExtensionConnected', () => ({
  useIsUniExtensionConnected: jest.fn(),
}))

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

describe('AccountDrawer tests', () => {
  const close = jest.fn()
  const open = jest.fn()
  const toggle = jest.fn()

  beforeEach(() => {
    close.mockReset()
    open.mockReset()
    toggle.mockReset()
    mocked(useAccountDrawer).mockReturnValue({ isOpen: true, close, open, toggle })
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: '0x0000000000000000000000000000000000000001',
        chainId: UniverseChainId.Mainnet,
      }),
    )
    mocked(useIsUniExtensionConnected).mockReturnValue(true)
    mocked(useMedia).mockReturnValue(createMockMediaAtBreakpoint('md'))
  })

  it('renders account drawer container', async () => {
    await renderAndFlush(<AccountDrawer />)

    expect(screen.getAllByTestId('account-drawer').length).toBeGreaterThan(0)
  })

  it('closes side drawer when pressing close button', async () => {
    const user = userEvent.setup()
    mocked(useIsUniExtensionConnected).mockReturnValue(false)
    mocked(useMedia).mockReturnValue(createMockMediaState({ xs: true, sm: true }))

    await renderAndFlush(<AccountDrawer />)

    await user.click(screen.getByTestId('close-account-drawer'))
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('closes drawer on Escape when open', async () => {
    await renderAndFlush(<AccountDrawer />)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('does not close on Escape when drawer is closed', async () => {
    mocked(useAccountDrawer).mockReturnValue({ isOpen: false, close, open, toggle })
    await renderAndFlush(<AccountDrawer />)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(close).not.toHaveBeenCalled()
  })
})
