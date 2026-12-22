import {
  isPlaywrightWagmiDiagnosticsEnabled,
  registerPlaywrightWagmiDiagnosticsOnWindow,
} from 'components/Web3Provider/playwrightWagmiDiagnostics'
import {
  isPlaywrightWagmiE2eBridgeEnabled,
  registerPlaywrightWagmiE2eBridgeOnWindow,
} from 'components/Web3Provider/playwrightWagmiE2eBridge'
import { useEffect } from 'react'

/**
 * Exposes wagmi connect diagnostics on `window` for Playwright `page.evaluate`.
 * Browser evaluate cannot resolve webpack aliases (`components/...` dynamic import).
 */
export function PlaywrightWagmiDiagnosticsBridge(): null {
  useEffect(() => {
    if (!isPlaywrightWagmiDiagnosticsEnabled()) {
      return undefined
    }
    const cleanupDiagnostics = registerPlaywrightWagmiDiagnosticsOnWindow()
    const cleanupE2eBridge = isPlaywrightWagmiE2eBridgeEnabled()
      ? registerPlaywrightWagmiE2eBridgeOnWindow()
      : () => undefined
    return () => {
      cleanupE2eBridge()
      cleanupDiagnostics()
    }
  }, [])

  return null
}
