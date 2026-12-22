import userEvent from '@testing-library/user-event'
import { WebUniswapProvider } from 'components/Web3Provider/WebUniswapContext'
import PoolFinder from 'pages/PoolFinder'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Integration tests for {@link PoolFinder}: `renderAndFlush` + full {@link AppTestProviders}
 * (real wagmi `Web3Provider`, Redux, Apollo `MockedProvider` defaults, `ConnectionProvider` / `useCsrfToken` flush).
 *
 * **`WebUniswapProvider`** wraps the page the same way as production `indexRoot.tsx`: `CurrencySearchModal`
 * mounts `TokenSelectorContent`, which **requires** `UniswapProvider` via `useUniswapContext`.
 *
 * No `jest.mock` of `hooks/useAccount`, `useV2Pair`, or UI barrels.
 * V2-unsupported chains are not exercised here: default Jest mismatch stub pins Ethereum mainnet, in `V2_ROUTER_ADDRESSES`.
 */
async function renderPoolFinder(): Promise<void> {
  await renderAndFlush(
    <WebUniswapProvider>
      <PoolFinder />
    </WebUniswapProvider>,
  )
}

describe('PoolFinder', () => {
  it('should render the V2 import flow on a V2-supported chain', async () => {
    await renderPoolFinder()

    expect(screen.getByText('Import V2 positions')).toBeInTheDocument()
    expect(screen.getByText('Select pair')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Some v2 positions aren’t displayed automatically. Select a token pair to import and view your positions.',
      ),
    ).toBeInTheDocument()
  })

  it('should expose a breadcrumb link back to positions', async () => {
    await renderPoolFinder()

    const back = screen.getByRole('link', { name: /your positions/i })
    expect(back).toHaveAttribute('href', '/positions')
  })

  it('should show Connect wallet when the wallet is disconnected', async () => {
    await renderPoolFinder()

    // Primary control is a Tamagui pressable; it may not surface `role="button"` when animated.
    expect(screen.getByText('Connect wallet')).toBeInTheDocument()
  })

  it('should render token selectors (native or Choose token) for both sides', async () => {
    await renderPoolFinder()

    const chooseLabels = screen.queryAllByText('Choose token', { exact: true })
    const ethLabels = screen.queryAllByText('ETH', { exact: true })
    expect(chooseLabels.length + ethLabels.length).toBeGreaterThanOrEqual(2)
  })

  function pressableHostFromLabel(el: HTMLElement): HTMLElement {
    let node: HTMLElement | null = el
    while (node && node !== document.body) {
      if (
        node.tagName === 'BUTTON' ||
        node.getAttribute('role') === 'button' ||
        node.getAttribute('tabindex') === '0'
      ) {
        return node
      }
      node = node.parentElement
    }
    return el
  }

  it('should open the currency search modal from the first selector without throwing', async () => {
    const user = userEvent.setup()
    await renderPoolFinder()

    const firstLabel =
      screen.queryAllByText('ETH', { exact: true })[0] ??
      screen.getAllByText('Choose token', { exact: true })[0]

    await user.click(pressableHostFromLabel(firstLabel))

    // Token selector search (stable test id + placeholder from i18n `tokens.selector.search.placeholder`).
    expect(await screen.findByTestId(TestID.ExploreSearchInput)).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Search tokens')).toBeInTheDocument()
  })

  it(
    'should dismiss the currency search modal via the header close control or dialog scrim (not Escape)',
    async () => {
      const user = userEvent.setup()
      await renderPoolFinder()

      const firstLabel =
        screen.queryAllByText('ETH', { exact: true })[0] ??
        screen.getAllByText('Choose token', { exact: true })[0]
      await user.click(pressableHostFromLabel(firstLabel))

      const searchInput = await screen.findByTestId(TestID.ExploreSearchInput)
      expect(searchInput).toBeInTheDocument()

      // Tamagui `Dialog` / sheet layouts may not expose `role="dialog"` to Testing Library; resolve dismiss like a user would.
      const selectTokenLabel = screen.queryByText('Select a token')
      const headerRow = selectTokenLabel?.parentElement ?? null
      const headerClose =
        (headerRow?.querySelector('[role="button"]') as HTMLElement | null) ??
        (headerRow?.lastElementChild instanceof HTMLElement ? (headerRow.lastElementChild as HTMLElement) : null)

      let scrim: HTMLElement | null = null
      if (!headerClose) {
        let node: HTMLElement | null = searchInput
        for (let i = 0; i < 60 && node; i++) {
          const parent: HTMLElement | null = node.parentElement
          if (!parent) {
            break
          }
          const prev: Element | null = parent.previousElementSibling
          if (prev instanceof HTMLElement) {
            scrim = prev
            break
          }
          node = parent
        }
      }

      const dismissTarget: HTMLElement | null = headerClose ?? scrim

      expect(dismissTarget).not.toBeNull()
      await user.click(dismissTarget as HTMLElement)

      await waitFor(
        () => {
          expect(screen.queryByTestId(TestID.ExploreSearchInput)).not.toBeInTheDocument()
        },
        { timeout: 10_000 },
      )
    },
    25_000,
  )
})
