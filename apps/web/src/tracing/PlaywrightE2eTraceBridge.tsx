import {
  isE2eTraceCollectorEnabled,
  registerE2eTraceCollectorOnWindow,
} from 'tracing/e2eTraceCollector'
import { registerPlaywrightSearchHistoryDiagnosticOnWindow } from 'tracing/playwrightSearchHistoryDiagnostic'
import { registerPlaywrightUniversalSearchDiagnosticOnWindow } from 'tracing/playwrightUniversalSearchDiagnostic'
import { registerPlaywrightUniversalSearchE2eIssueOnWindow } from 'tracing/playwrightUniversalSearchE2eIssue'
import { clearSwapE2eDiagnostics } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import { clearLiquidityE2eDiagnostics } from 'uniswap/src/features/transactions/liquidity/liquidityE2eDiagnostics'
import { useEffect } from 'react'

/** Exposes trace/issue ring buffer on `window` for Playwright `page.evaluate`. */
export function PlaywrightE2eTraceBridge(): null {
  useEffect(() => {
    if (!isE2eTraceCollectorEnabled()) {
      return undefined
    }
    clearSwapE2eDiagnostics()
    clearLiquidityE2eDiagnostics()
    const unregisterTrace = registerE2eTraceCollectorOnWindow()
    const unregisterSearchHistory = registerPlaywrightSearchHistoryDiagnosticOnWindow()
    const unregisterUniversalSearch = registerPlaywrightUniversalSearchDiagnosticOnWindow()
    const unregisterUniversalSearchIssue = registerPlaywrightUniversalSearchE2eIssueOnWindow()
    return () => {
      unregisterTrace()
      unregisterSearchHistory()
      unregisterUniversalSearch()
      unregisterUniversalSearchIssue()
    }
  }, [])

  return null
}
