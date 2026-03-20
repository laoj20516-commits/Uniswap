import { useAccount } from 'hooks/useAccount'
import { Provider } from 'jotai'
import MultipleRoutingOptions from 'pages/MigrateV2/Settings/MultipleRoutingOptions'
import { mocked } from 'test-utils/mocked'
import { act, fireEvent, render, screen, waitFor } from 'test-utils/render'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

jest.mock('hooks/useAccount')

/**
 * WithProviders → ConnectionProvider 子树里存在 useAsyncMemo；Promise resolve 后 setState 会经 Zone.js / 任务队列延后。
 * jest-fail-on-console 把 React「未包在 act 里」的警告当成 console.error。须在 `act` 内留出足够宏任务窗口（仅用 0/25ms 仍不稳定）。
 */
async function flushProviderAsyncState() {
  await act(async () => {
    await Promise.resolve()
    await new Promise<void>((r) => setTimeout(r, 0))
    if (typeof setImmediate === 'function') {
      await new Promise<void>((r) => setImmediate(r))
    }
    await new Promise<void>((r) => setTimeout(r, 200))
  })
}

describe('Multiple routing options', () => {
  beforeEach(() => {
    mocked(useAccount).mockReturnValue({
      chainId: UniverseChainId.Mainnet,
    } as unknown as ReturnType<typeof useAccount>)
  })

  it('optimal routing is enabled by default', async () => {
    render(
      <Provider>
        <MultipleRoutingOptions chainId={UniverseChainId.Mainnet} />
      </Provider>,
    )

    expect(screen.getByTestId('route-preference-toggle-Optimal')).toBeInTheDocument()
    expect(screen.queryByTestId('route-preference-toggle-v3')).toBeFalsy()
    expect(screen.queryByTestId('route-preference-toggle-v2')).toBeFalsy()
    expect(screen.queryByTestId('route-preference-toggle-UniswapX')).toBeFalsy()

    await flushProviderAsyncState()
  })

  it('when optimal routing is toggled other toggles are enabled', async () => {
    render(
      <Provider>
        <MultipleRoutingOptions chainId={UniverseChainId.Mainnet} />
      </Provider>,
    )

    const optimalToggle = screen.getByTestId('route-preference-toggle-Optimal')
    fireEvent.click(optimalToggle)

    await waitFor(() => {
      expect(screen.getByTestId('route-preference-toggle-v3')).toBeInTheDocument()
      expect(screen.getByTestId('route-preference-toggle-v2')).toBeInTheDocument()
      expect(screen.getByTestId('route-preference-toggle-UniswapX')).toBeInTheDocument()
    })

    expect(screen.getByTestId('route-preference-toggle-Optimal')).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId('route-preference-toggle-v3')).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId('route-preference-toggle-v2')).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId('route-preference-toggle-UniswapX')).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('can only deselect one pool at a time', async () => {
    render(
      <Provider>
        <MultipleRoutingOptions chainId={UniverseChainId.Mainnet} />
      </Provider>,
    )

    const optimalToggle = screen.getByTestId('route-preference-toggle-Optimal')
    fireEvent.click(optimalToggle)

    await waitFor(() => {
      expect(screen.getByTestId('route-preference-toggle-v3')).toBeInTheDocument()
      expect(screen.getByTestId('route-preference-toggle-v2')).toBeInTheDocument()
      expect(screen.getByTestId('route-preference-toggle-UniswapX')).toBeInTheDocument()
    })

    const v3Toggle = screen.getByTestId('route-preference-toggle-v3')
    fireEvent.click(v3Toggle)

    expect(screen.getByTestId('route-preference-toggle-Optimal')).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId('route-preference-toggle-v3')).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId('route-preference-toggle-v2')).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId('route-preference-toggle-UniswapX')).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId('route-preference-toggle-v2')).toHaveAttribute(
      'aria-disabled',
      'true',
    )

    const uniswapXToggle = screen.getByTestId('route-preference-toggle-UniswapX')
    fireEvent.click(uniswapXToggle)

    expect(screen.getByTestId('route-preference-toggle-Optimal')).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId('route-preference-toggle-v3')).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId('route-preference-toggle-v2')).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId('route-preference-toggle-UniswapX')).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId('route-preference-toggle-v2')).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('does not render uniswapx toggle when uniswapx is not enabled', async () => {
    render(
      <Provider>
        <MultipleRoutingOptions chainId={UniverseChainId.Optimism} />
      </Provider>,
    )

    expect(screen.queryByTestId('route-preference-toggle-UniswapX')).toBeFalsy()

    await flushProviderAsyncState()
  })
})
