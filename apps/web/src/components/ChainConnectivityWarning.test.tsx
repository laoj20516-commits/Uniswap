import { ChainConnectivityWarning } from 'components/ChainConnectivityWarning'
import { WebUniswapProvider } from 'components/Web3Provider/WebUniswapContext'
import { useEffect, type ReactNode } from 'react'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlagClient, FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import userEvent from '@testing-library/user-event'

const MONAD_DOWN_GATE = getFeatureFlagName(FeatureFlags.MonadDown, FeatureFlagClient.Web)

/** Sets swap input chain via real {@link useUniswapContext}.`onSwapChainsChanged` (no `jest.mock` of context). */
function SeedSwapInputChain({ chainId }: { chainId: UniverseChainId }): ReactNode {
  const { onSwapChainsChanged } = useUniswapContext()
  useEffect(() => {
    onSwapChainsChanged({ chainId })
  }, [chainId, onSwapChainsChanged])
  return null
}

function setPathname(path: string): void {
  window.history.pushState({}, '', path)
}

async function renderWarningTree(
  ui: ReactNode,
  options?: { statsigGateValues?: Record<string, boolean> },
): Promise<void> {
  await renderAndFlush(<WebUniswapProvider>{ui}</WebUniswapProvider>, {
    statsigGateValues: options?.statsigGateValues,
  })
}

describe('ChainConnectivityWarning', () => {
  // `setupTests.core.ts` sets REACT_APP_RPC_USE_BACKEND_PROXY='true' for all tests, which the
  // component treats as "local Anvil fork → suppress stale-block false positive". Clear it so the
  // warning-rendering cases exercise the real network-down path; the dedicated case below re-sets it.
  const envWritable = process.env as Record<string, string | undefined>
  let prevBackendProxy: string | undefined
  beforeEach(() => {
    prevBackendProxy = envWritable.REACT_APP_RPC_USE_BACKEND_PROXY
    delete envWritable.REACT_APP_RPC_USE_BACKEND_PROXY
    setPathname('/swap')
  })
  afterEach(() => {
    if (prevBackendProxy === undefined) {
      delete envWritable.REACT_APP_RPC_USE_BACKEND_PROXY
    } else {
      envWritable.REACT_APP_RPC_USE_BACKEND_PROXY = prevBackendProxy
    }
  })

  it('does not render on the landing page even when the block timestamp is stale', async () => {
    setPathname('/')
    await renderWarningTree(<ChainConnectivityWarning />)

    await waitFor(
      () => {
        expect(screen.queryByText(/Network warning/i)).toBeNull()
      },
      { timeout: 4000 },
    )
  })

  it('renders when chain block time is behind machine time on non-landing routes', async () => {
    await renderWarningTree(<ChainConnectivityWarning />)

    await waitFor(() => {
      expect(screen.getByText(/Network warning/i)).toBeVisible()
    })
    expect(screen.getByText(/Ethereum might be down/i)).toBeVisible()
  })

  it('does not render against the local backend RPC proxy (pinned Anvil fork) even when block time is stale', async () => {
    envWritable.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'
    await renderWarningTree(<ChainConnectivityWarning />)

    await waitFor(
      () => {
        expect(screen.queryByText(/Network warning/i)).toBeNull()
      },
      { timeout: 4000 },
    )
  })

  it('uses mainnet copy when swap input chain is Ethereum mainnet', async () => {
    await renderWarningTree(
      <>
        <SeedSwapInputChain chainId={UniverseChainId.Mainnet} />
        <ChainConnectivityWarning />
      </>,
    )

    await waitFor(() => {
      expect(screen.getByText(/Network warning/i)).toBeVisible()
    })
    expect(screen.getByText(/You may have lost your network connection/i)).toBeVisible()
  })

  it('hides after the close control is activated', async () => {
    const user = userEvent.setup()
    await renderWarningTree(<ChainConnectivityWarning />)

    await waitFor(() => {
      expect(screen.getByText(/Network warning/i)).toBeVisible()
    })

    // DOM: Flex row > TitleRow > TitleText > "Network warning"; CloseButton is sibling of TitleRow.
    const titleNode = screen.getByText(/Network warning/i)
    const flexRow = titleNode.parentElement?.parentElement?.parentElement
    expect(flexRow).toBeTruthy()

    const svgs = flexRow!.querySelectorAll('svg')
    expect(svgs.length).toBeGreaterThanOrEqual(2)
    const closeSvg = svgs[svgs.length - 1]
    await user.click(closeSvg)

    await waitFor(() => {
      expect(screen.queryByText(/Network warning/i)).toBeNull()
    })
  })

  it('renders for Monad when the monad_down gate is on, including on landing', async () => {
    setPathname('/')
    await renderWarningTree(
      <>
        <SeedSwapInputChain chainId={UniverseChainId.Monad} />
        <ChainConnectivityWarning />
      </>,
      { statsigGateValues: { [MONAD_DOWN_GATE]: true } },
    )

    await waitFor(() => {
      expect(screen.getByText(/Network warning/i)).toBeVisible()
    })
  })
})
