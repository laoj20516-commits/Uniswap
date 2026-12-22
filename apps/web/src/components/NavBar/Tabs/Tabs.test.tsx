/**
 * @jest-environment jsdom
 */
jest.mock('ui/src/components/icons/CloseIconWithHover', () => ({
  CloseIconWithHover: (): null => null,
}))

const mockBlurActiveElementBeforeOverlay = jest.fn()

jest.mock('ui/src/components/modal/blurActiveElementBeforeOverlay', () => {
  const actual = jest.requireActual<
    typeof import('ui/src/components/modal/blurActiveElementBeforeOverlay')
  >('ui/src/components/modal/blurActiveElementBeforeOverlay')
  return {
    ...actual,
    blurActiveElementBeforeOverlay: (
      ...args: Parameters<typeof actual.blurActiveElementBeforeOverlay>
    ) => {
      mockBlurActiveElementBeforeOverlay(...args)
      return actual.blurActiveElementBeforeOverlay(...args)
    },
  }
})

import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { Tabs } from 'components/NavBar/Tabs/Tabs'
import type { TabsSection } from 'components/NavBar/Tabs/TabsContent'
import { useTabsContent } from 'components/NavBar/Tabs/TabsContent'
import { useNavigate } from 'react-router-dom'
import { mocked } from 'test-utils/mocked'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { renderAndFlush } from 'test-utils/renderAndFlush'

jest.mock('components/NavBar/Tabs/TabsContent', () => ({
  useTabsContent: jest.fn(),
}))

const MOCK_TABS: TabsSection[] = [
  {
    title: 'Trade',
    href: '/swap',
    isActive: true,
    items: [
      { label: 'Swap', href: '/swap', internal: true },
      { label: 'Limit', href: '/limit', internal: true },
    ],
  },
  {
    title: 'Explore',
    href: '/explore',
    isActive: false,
  },
]

function TabsWithNavigateHarness() {
  const navigate = useNavigate()
  return (
    <>
      <Tabs />
      <button type="button" data-testid="navigate-explore" onClick={() => navigate('/explore')}>
        navigate explore
      </button>
    </>
  )
}

async function renderTabsAt(path: string) {
  return renderAndFlush(<TabsWithNavigateHarness />, {
    memoryRouterInitialEntries: [path],
  })
}

async function openTradeMenu(): Promise<void> {
  fireEvent.mouseEnter(screen.getByTestId('Trade-tab'))
  await act(async () => {
    await Promise.resolve()
  })
  await flushProviderAsyncState()
}

describe('Tabs', () => {
  jest.setTimeout(60_000)

  beforeEach(() => {
    mocked(useTabsContent).mockReturnValue(MOCK_TABS)
    mockBlurActiveElementBeforeOverlay.mockClear()
  })

  it('should render tab labels from useTabsContent', async () => {
    await renderTabsAt('/swap')

    expect(screen.getByText('Trade')).toBeInTheDocument()
    expect(screen.getByText('Explore')).toBeInTheDocument()
  })

  it('should render a hover menu trigger only for tabs with items', async () => {
    await renderTabsAt('/swap')

    expect(screen.getByTestId('Trade-tab')).toBeInTheDocument()
    expect(screen.queryByTestId('Explore-tab')).not.toBeInTheDocument()
  })

  it('should not show dropdown menu items before the trade tab is hovered', async () => {
    await renderTabsAt('/swap')

    expect(screen.queryByText('Swap')).not.toBeInTheDocument()
    expect(screen.queryByTestId('Trade-menu')).not.toBeInTheDocument()
  })

  it('should show dropdown menu items when the trade tab is hovered', async () => {
    await renderTabsAt('/swap')
    await openTradeMenu()

    expect(await screen.findByText('Swap')).toBeInTheDocument()
    expect(screen.getByText('Limit')).toBeInTheDocument()
    expect(screen.getAllByTestId('Trade-menu').length).toBeGreaterThanOrEqual(1)
  })

  it('should call blurActiveElementBeforeOverlay when NavDropdown opens via hover', async () => {
    await renderTabsAt('/swap')
    await openTradeMenu()

    expect(mockBlurActiveElementBeforeOverlay).toHaveBeenCalled()
  })

  it('should close the trade menu when the route changes', async () => {
    await renderTabsAt('/swap')
    await openTradeMenu()

    expect(await screen.findByText('Swap')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('navigate-explore'))
    await flushProviderAsyncState()

    await waitFor(() => {
      expect(screen.queryByText('Swap')).not.toBeInTheDocument()
    })
  })

  it('should close the trade menu when a menu item is clicked', async () => {
    await renderTabsAt('/swap')
    await openTradeMenu()

    const limitItem = await screen.findByText('Limit')
    fireEvent.click(limitItem)
    await flushProviderAsyncState()

    await waitFor(() => {
      expect(screen.queryByText('Swap')).not.toBeInTheDocument()
    })
  })

  it('should link menu items to their href paths', async () => {
    await renderTabsAt('/swap')
    await openTradeMenu()

    const swapLink = (await screen.findByText('Swap')).closest('a')
    const limitLink = screen.getByText('Limit').closest('a')

    expect(swapLink).toHaveAttribute('href', '/swap')
    expect(limitLink).toHaveAttribute('href', '/limit')
  })
})
