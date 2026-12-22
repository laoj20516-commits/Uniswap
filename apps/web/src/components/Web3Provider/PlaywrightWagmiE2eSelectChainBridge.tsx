import useSelectChain from 'hooks/useSelectChain'
import { useEffect } from 'react'
import { isPlaywrightWagmiE2eBridgeEnabled } from 'components/Web3Provider/playwrightWagmiE2eBridge'

/**
 * Exposes production {@link useSelectChain} for Playwright E2E (error callout + add-chain flow).
 */
export function PlaywrightWagmiE2eSelectChainBridge(): null {
  const selectChain = useSelectChain()

  useEffect(() => {
    if (!isPlaywrightWagmiE2eBridgeEnabled()) {
      return undefined
    }

    window.__playwrightSelectChain__ = selectChain

    return () => {
      delete window.__playwrightSelectChain__
    }
  }, [selectChain])

  return null
}
