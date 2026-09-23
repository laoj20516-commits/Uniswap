/**
 * Playwright E2E `window` hooks exposed by the app bundle for `page.evaluate`.
 * Types-only — keep in sync with:
 * - `components/Web3Provider/playwrightWagmiDiagnostics.ts`
 * - `tracing/e2eTraceCollector.ts`
 */
import type {
  PlaywrightMockConnectAttemptDiagnostics,
  PlaywrightWagmiConnectDiagnostics,
} from 'components/Web3Provider/playwrightWagmiDiagnostics.types'
import type { E2eTraceSnapshot } from 'tracing/e2eTraceCollector.types'
import type { SearchHistoryDiagnosticSnapshot } from 'tracing/playwrightSearchHistoryDiagnostic.types'
import type { UniversalSearchUiDiagnosticSnapshot } from 'tracing/playwrightUniversalSearchDiagnostic.types'
import type { SwapApprovalDiagnosticSnapshot } from 'uniswap/src/features/transactions/swap/services/swapApprovalDiagnostics'
import type { WalletCapabilitiesDiagnosticSnapshot } from 'state/walletCapabilities/lib/walletCapabilitiesDiagnostics'
import type {
  SwapE2eTraceIssueInput,
  SwapE2eTraceSpanInput,
} from 'uniswap/src/features/transactions/swap/services/swapE2eTrace'
import type { SwapE2eDiagnosticEvent } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import type { LiquidityE2eDiagnosticEvent } from 'uniswap/src/features/transactions/liquidity/liquidityE2eDiagnostics'
import type { PlaywrightE2eIssueWireInput } from 'utilities/src/e2e/types'

declare global {
  interface Window {
    /** Wagmi mock connect + DOM diagnostics (`PlaywrightWagmiDiagnosticsBridge`). */
    __playwrightReadWagmiConnectDiagnostics__?: () => PlaywrightWagmiConnectDiagnostics
    __playwrightAttemptMockConnect__?: () => Promise<
      Pick<PlaywrightMockConnectAttemptDiagnostics, 'ok' | 'error'>
    >

    /** In-app trace/issue ring buffer (`PlaywrightE2eTraceBridge`). */
    __playwrightReadE2eTraces__?: () => E2eTraceSnapshot
    __playwrightClearE2eTraces__?: () => void
    __playwrightRecordE2eIssue__?: (input: SwapE2eTraceIssueInput) => void
    /** Playwright test runner wire entry — decodes `contextJson` in app bundle. */
    __playwrightRecordE2eIssueFromWire__?: (input: PlaywrightE2eIssueWireInput) => void
    /** Universal Search: merges wire context with live search-history + stub diagnostics. */
    __playwrightRecordUniversalSearchE2eIssueFromWire__?: (input: PlaywrightE2eIssueWireInput) => void
    __playwrightRecordE2eSpan__?: (input: SwapE2eTraceSpanInput) => void
    __playwrightE2eLastProxyCorrelation__?: {
      requestId?: string
      correlationId?: string
      proxyRoute?: string
      proxyStatusCode?: number
      recordedAt: number
    }

    /** Redux searchHistory diagnostic (`PlaywrightE2eTraceBridge`). */
    __playwrightReadSearchHistoryDiagnostic__?: () => SearchHistoryDiagnosticSnapshot
    __playwrightReadSearchHistoryDiagnosticAsync__?: () => Promise<SearchHistoryDiagnosticSnapshot>

    /** Legacy navbar search UI + Apollo hook diagnostic (`SearchBar` / `PlaywrightE2eTraceBridge`). */
    __playwrightReadUniversalSearchDiagnostic__?: () => UniversalSearchUiDiagnosticSnapshot | null

    /** Set when Universal Search GraphQL route stubs fulfill in E2E. */
    __playwrightE2eUniversalSearchStubHits__?: {
      SearchTokensWeb?: boolean
      RecentlySearchedAssets?: boolean
    }

    /** Prevents duplicate Universal Search GraphQL routes; value is stub/live mode id. */
    __playwrightUniversalSearchGraphqlStub__?: boolean | 'full-stub' | 'live-search-tdp-isolation'

    /** Swap review approval / CTA diagnostic (`useTokenApprovalInfo` / `SubmitSwapButton`). */
    __playwrightReadSwapApprovalDiagnostic__?: () => SwapApprovalDiagnosticSnapshot | null

    /** wallet_getCapabilities settle diagnostic (`useWalletGetCapabilitiesMutation`). */
    __playwrightReadWalletCapabilitiesDiagnostic__?: () => WalletCapabilitiesDiagnosticSnapshot | null

    /** Swap pipeline event ring buffer (`swapE2eDiagnostics`). */
    __swapE2eDiagnostics?: SwapE2eDiagnosticEvent[]

    /** Liquidity saga event ring buffer (`liquidityE2eDiagnostics`). */
    __liquidityE2eDiagnostics?: LiquidityE2eDiagnosticEvent[]

    /** Playwright E2E: wagmi diagnostics / wallet bridge (`PlaywrightWagmiDiagnosticsBridge`). */
    __playwright__binding__?: unknown
    __playwrightSwitchEthereumChain__?: (chainIdHex: string) => Promise<void>
    __playwrightSelectChain__?: (targetChainId: number) => Promise<boolean>
    __playwrightPatchWalletRequestStub__?: (stubMode: {
      type: 'rejectSwitch' | 'addChainOn4902' | 'hangSwitch'
      code?: number
      message?: string
    }) => Promise<void>
    __playwrightGetWalletRequestCalls__?: () => Array<{
      method: string
      params?: unknown[]
      /** Present when the in-page EIP-1193 patch records `eth_sendTransaction` / sign results. */
      result?: string
    }>
    __playwrightEmitAccountsChanged__?: (address: string) => Promise<void>

    /**
     * In-page wallet RPC observations (`walletRpcMonitor` / mock connector).
     * `result` is the JSON-RPC return (tx hash for eth_send*) when the EIP-1193 patch records it.
     */
    __pwWalletRequestCalls?: Array<{ method: string; params?: unknown[]; result?: string }>
    __pwSwapWalletRpcPatched?: boolean
    __pwWalletSwitchEthereumChainCallCount?: number
    __pwWalletRequestStubMode?: {
      type: 'rejectSwitch' | 'addChainOn4902' | 'hangSwitch'
      code?: number
      message?: string
    }
    __pwWalletRequestStubState?: { chainAdded: boolean }

    /** Playwright mock wallet EIP-1193 account list (`playwrightMockConnector` / EIP-5792 shim). */
    __pwMockWalletAccounts?: readonly `0x${string}`[]
    __pwMockWalletChainIdHex?: string
  }
}

export {}
