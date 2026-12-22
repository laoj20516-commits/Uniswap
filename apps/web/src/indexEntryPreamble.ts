import { configureReanimatedLogger } from 'react-native-reanimated'
import {
  isLoopbackBrowserHostname,
  isLocalWebDevServerPage,
  isSecureBrowserPage,
} from 'utilities/src/environment/browserDom'
import { isDevEnv, isTestEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'
import { matchRecoverableWsInterruptionError } from 'graphql/data/isRecoverableWsInterruptionError'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/constants/interface'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { isWalletConnectLifecycleError } from 'utils/walletConnectLifecycleErrors'
import { isWalletConnectRelayWebSocketFailure } from 'utils/walletConnectRelayErrors'

declare global {
  interface Window {
    /**
     * Read by `client.overlay.runtimeErrors` in `craco.config.cjs`. webpack-dev-server's overlay
     * listener is registered before app code and ignores `event.preventDefault()`.
     */
    __UNISWAP_DEV_OVERLAY_RUNTIME_ERROR_FILTER__?: (error: Error) => boolean
  }
}

let graphqlWsRecoverableHandlersInstalled = false
const seenRecoverableInterruptionTags = new Set<string>()
const seenUnhandledRejectionFingerprints = new Set<string>()
const MAX_UNHANDLED_REJECTION_FINGERPRINTS = 200

/** Dev-only: stringify rejection reasons for console (avoids webpack overlay showing only `[object Object]`). */
export function serializeUnknownReasonForDev(reason: unknown): string {
  if (reason instanceof Error) {
    const stack = typeof reason.stack === 'string' ? reason.stack : ''
    return `${reason.name}: ${reason.message}${stack ? `\n${stack}` : ''}`
  }
  if (reason === null || reason === undefined) {
    return String(reason)
  }
  const primitive = typeof reason
  if (primitive === 'string' || primitive === 'number' || primitive === 'boolean' || primitive === 'bigint') {
    return String(reason)
  }
  if (typeof reason === 'object') {
    const r = reason as Record<string, unknown>
    if (typeof r.shortMessage === 'string' || typeof r.message === 'string') {
      const sm = typeof r.shortMessage === 'string' ? r.shortMessage : ''
      const m = typeof r.message === 'string' ? r.message : ''
      const joined = [sm, m].filter(Boolean).join(' | ')
      if (joined) {
        return joined
      }
    }
    try {
      return JSON.stringify(reason)
    } catch {
      return Object.prototype.toString.call(reason)
    }
  }
  return String(reason)
}

/**
 * CRA/webpack dev overlay displays non-{@link Error} rejection reasons as `[object Object]`.
 * When we must surface the rejection, wrap plain objects in an {@link Error} with a serialized message.
 */
function coercePlainUnhandledRejectionToError(reason: unknown): Error | null {
  if (reason === null || typeof reason !== 'object' || reason instanceof Error) {
    return null
  }
  return new Error(`Unhandled promise rejection: ${serializeUnknownReasonForDev(reason)}`)
}

type RejectionErrorLike = {
  code?: unknown
  message?: unknown
  shortMessage?: unknown
  details?: unknown
}

type RejectionErrorKind = 'external_wallet_noise' | 'application_fault_candidate'

type RejectionErrorSubkind =
  | 'coinbase_unauthorized_probe_4100'
  | 'wallet_user_rejected_4001'
  | 'walletconnect_proposal_expired'
  | 'wallet_provider_connection_closed'
  | 'wallet_preferred_account_types_probe'
  | 'appkit_api_fetch_failed'
  | 'injected_wallet_connect_failed'
  | 'generic_unhandled_rejection'

/**
 * Reown AppKit `ApiController` calls to api.web3modal.org (wallet list, images, analytics config).
 * Its Lit components call them from `firstUpdated` without a catch; QR pairing does not depend on them.
 */
const APPKIT_API_CONTROLLER_STACK_MARKERS = [
  'fetchWallets',
  'fetchWalletsByPage',
  'fetchFeaturedWallets',
  'fetchRecommendedWallets',
  'fetchAnalyticsConfig',
  'fetchWalletImage',
  'fetchNetworkImage',
  'fetchConnectorImage',
] as const

/** Chromium / Safari / Firefox wording for a `fetch()` that never got a response. */
const FETCH_NETWORK_FAILURE_PATTERN = /failed to fetch|load failed|networkerror when attempting to fetch/i

function isAppKitApiFetchFailure(reason: unknown): boolean {
  if (!(reason instanceof Error) || !FETCH_NETWORK_FAILURE_PATTERN.test(reason.message)) {
    return false
  }
  const stack = typeof reason.stack === 'string' ? reason.stack : ''
  return APPKIT_API_CONTROLLER_STACK_MARKERS.some((marker) => stack.includes(marker))
}

/**
 * Injected extension wallets (MetaMask, Coinbase, etc.) throw connect failures from their in-page
 * script (`chrome-extension://.../inpage.js`) when the user has not connected. The page did not
 * initiate the connection, so these are external wallet noise, not an app fault.
 */
const INJECTED_WALLET_CONNECT_FAILURE_PATTERN =
  /failed to connect to (metamask|coinbase|phantom|rabby|trust|okx|brave|bitget|rainbow)/i

function isInjectedWalletNoiseError(reason: unknown): boolean {
  if (!(reason instanceof Error)) {
    return false
  }
  if (INJECTED_WALLET_CONNECT_FAILURE_PATTERN.test(reason.message)) {
    return true
  }
  const stack = typeof reason.stack === 'string' ? reason.stack : ''
  return /(chrome-extension|moz-extension):\/\//i.test(stack) && /inpage\.js/i.test(stack)
}

export function extractUnhandledRejectionTelemetry(reason: unknown): {
  fingerprint: string
  summary: string
  code?: number
  errorName?: string
  errorKind: RejectionErrorKind
  errorSubkind: RejectionErrorSubkind
} {
  const errorLike = reason as RejectionErrorLike | undefined
  const errorName = reason instanceof Error ? reason.name : undefined
  const codeRaw = errorLike?.code
  const code = typeof codeRaw === 'number' ? codeRaw : Number(codeRaw)
  const safeCode = Number.isFinite(code) ? code : undefined
  const parts = [
    typeof errorLike?.message === 'string' ? errorLike.message : '',
    typeof errorLike?.shortMessage === 'string' ? errorLike.shortMessage : '',
    typeof errorLike?.details === 'string' ? errorLike.details : '',
    reason instanceof Error && typeof reason.stack === 'string' ? reason.stack.split('\n')[0] ?? '' : '',
    reason == null ? '' : String(reason),
  ].filter(Boolean)
  const summary = parts.join(' | ').slice(0, 512) || 'Unknown promise rejection'
  const lowerSummary = summary.toLowerCase()
  const isCoinbase4100 =
    safeCode === 4100 || lowerSummary.includes("must call 'eth_requestaccounts' before other methods")
  const isUserRejected = safeCode === 4001 || lowerSummary.includes('request rejected')
  const isPreferredAccountProbe = lowerSummary.includes('preferred account types')
  /** WalletConnect v2: pairing / session proposal TTL elapsed before user approves (SDK may reject outside wagmi onError). */
  const isWalletConnectProposalExpired = lowerSummary.includes('proposal expired')
  const isConnectionClosed = lowerSummary.includes('err_connection_closed') || lowerSummary.includes('network error')
  const mentionsWalletProvider =
    lowerSummary.includes('coinbase') ||
    lowerSummary.includes('wallet-sdk') ||
    lowerSummary.includes('walletconnect') ||
    lowerSummary.includes('ethereum provider')
  const isAppKitApiFetchFailed = isAppKitApiFetchFailure(reason)
  const isInjectedWalletNoise = isInjectedWalletNoiseError(reason)
  const errorKind: RejectionErrorKind =
    isCoinbase4100 ||
    isUserRejected ||
    isWalletConnectProposalExpired ||
    isPreferredAccountProbe ||
    isAppKitApiFetchFailed ||
    isInjectedWalletNoise ||
    (isConnectionClosed && mentionsWalletProvider)
      ? 'external_wallet_noise'
      : 'application_fault_candidate'
  const errorSubkind: RejectionErrorSubkind = isCoinbase4100
    ? 'coinbase_unauthorized_probe_4100'
    : isUserRejected
      ? 'wallet_user_rejected_4001'
      : isWalletConnectProposalExpired
        ? 'walletconnect_proposal_expired'
        : isPreferredAccountProbe
          ? 'wallet_preferred_account_types_probe'
          : isAppKitApiFetchFailed
            ? 'appkit_api_fetch_failed'
            : isInjectedWalletNoise
              ? 'injected_wallet_connect_failed'
              : isConnectionClosed && mentionsWalletProvider
                ? 'wallet_provider_connection_closed'
                : 'generic_unhandled_rejection'
  const fingerprint = [safeCode ?? 'na', errorName ?? 'na', summary].join('::')
  return { fingerprint, summary, code: safeCode, errorName, errorKind, errorSubkind }
}

function trackUnhandledRejectionTelemetry(reason: unknown): void {
  const { fingerprint, summary, code, errorName, errorKind, errorSubkind } = extractUnhandledRejectionTelemetry(reason)
  if (seenUnhandledRejectionFingerprints.has(fingerprint)) {
    return
  }
  if (seenUnhandledRejectionFingerprints.size >= MAX_UNHANDLED_REJECTION_FINGERPRINTS) {
    seenUnhandledRejectionFingerprints.clear()
  }
  seenUnhandledRejectionFingerprints.add(fingerprint)
  const payload = {
    tags: { file: 'indexEntryPreamble', function: 'trackUnhandledRejectionTelemetry' },
    extra: {
      surface: 'global_unhandledrejection',
      error_kind: errorKind,
      error_subkind: errorSubkind,
      code,
      errorName,
      fingerprint,
    },
  }

  // Wallet SDK probe noise is expected during disconnected states; keep signal in debug to avoid red-console churn.
  if (errorKind === 'external_wallet_noise') {
    getLogger().debug(
      'indexEntryPreamble',
      'trackUnhandledRejectionTelemetry',
      '[unhandledrejection] external wallet noise',
      {
        summary,
        ...payload.extra,
      },
    )
    return
  }

  getLogger().error(new Error(summary), payload)
}

/**
 * Dev overlay decision for a runtime error / unhandled rejection: `false` for recoverable transport
 * interruptions (graphql-ws, WalletConnect relay) and expected wallet SDK noise, which the global
 * guards already log and the SDKs retry.
 */
export function shouldShowDevOverlayRuntimeError(error: unknown): boolean {
  if (matchRecoverableWsInterruptionError(error).isRecoverable) {
    return false
  }
  if (isWalletConnectLifecycleError(error) || isWalletConnectRelayWebSocketFailure(error)) {
    return false
  }
  return extractUnhandledRejectionTelemetry(error).errorKind !== 'external_wallet_noise'
}

function installDevOverlayRuntimeErrorFilter(): void {
  if (typeof window === 'undefined' || !isDevEnv()) {
    return
  }
  window.__UNISWAP_DEV_OVERLAY_RUNTIME_ERROR_FILTER__ = shouldShowDevOverlayRuntimeError
}

function installRecoverableGraphqlSubscriptionGuards(): void {
  if (graphqlWsRecoverableHandlersInstalled || typeof window === 'undefined') {
    return
  }
  graphqlWsRecoverableHandlersInstalled = true

  window.addEventListener('error', (event: ErrorEvent) => {
    const recoverable = matchRecoverableWsInterruptionError(event.error ?? event.message)
    if (!recoverable.isRecoverable) {
      if (__DEV__ && !isTestEnv()) {
        const err = event.error
        if (err && typeof err === 'object' && !(err instanceof Error)) {
          // eslint-disable-next-line no-console
          console.warn('[dev] window "error" (non-Error payload)', serializeUnknownReasonForDev(err))
        }
      }
      return
    }
    if (!isTestEnv() && recoverable.telemetryTag) {
      const dedupeKey = `global_guard:${recoverable.telemetryTag}`
      if (!seenRecoverableInterruptionTags.has(dedupeKey)) {
        seenRecoverableInterruptionTags.add(dedupeKey)
        sendAnalyticsEvent(InterfaceEventNameLocal.RecoverableGraphqlWsInterruptionSuppressed, {
          telemetryTag: recoverable.telemetryTag,
          surface: 'global_guard',
        })
      }
    }
    // Prevent dev overlay/redscreen for transient graphql-ws transport interruptions.
    event.preventDefault()
  })

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const recoverable = matchRecoverableWsInterruptionError(event.reason)
    if (!recoverable.isRecoverable) {
      // Archive non-recoverable global promise rejections for telemetry triage.
      // Wallet SDK authorization probes are expected noise in disconnected state; suppress browser red overlay.
      if (!isTestEnv()) {
        trackUnhandledRejectionTelemetry(event.reason)
      }
      const { errorKind } = extractUnhandledRejectionTelemetry(event.reason)
      if (errorKind === 'application_fault_candidate') {
        if (__DEV__ && !isTestEnv()) {
          const coerced = coercePlainUnhandledRejectionToError(event.reason)
          if (coerced) {
            event.preventDefault()
            queueMicrotask(() => {
              throw coerced
            })
            return
          }
          // eslint-disable-next-line no-console
          console.warn('[dev] unhandledrejection', serializeUnknownReasonForDev(event.reason))
        }
      }
      if (errorKind === 'external_wallet_noise') {
        event.preventDefault()
      }
      return
    }
    if (!isTestEnv() && recoverable.telemetryTag) {
      const dedupeKey = `global_guard:${recoverable.telemetryTag}`
      if (!seenRecoverableInterruptionTags.has(dedupeKey)) {
        seenRecoverableInterruptionTags.add(dedupeKey)
        sendAnalyticsEvent(InterfaceEventNameLocal.RecoverableGraphqlWsInterruptionSuppressed, {
          telemetryTag: recoverable.telemetryTag,
          surface: 'global_guard',
        })
      }
    }
    // graphql-ws reconnect path can surface this as a rejected promise before retrying.
    event.preventDefault()
  })
}

/**
 * 在 `createRoot` 之前执行：禁用 `window.ethereum` 自动刷新、本地 CRA HTTPS 纠偏、Reanimated 日志。
 * 从 `index.tsx` 抽出以便单测；生产入口仍只调用一次。
 */
export function configureInterfaceEntryPreamble(): void {
  if (window.ethereum) {
    window.ethereum.autoRefreshOnNetworkChange = false
  }

  // Local CRA (`yarn web start`): canonicalize to http://localhost:3000 for WebAuthn rpId.
  // Env / loopback / default port all come from `utilities/src/environment` (same as the rest of web).
  if (isDevEnv() && isLocalWebDevServerPage()) {
    if (isSecureBrowserPage() && isLoopbackBrowserHostname(window.location.hostname)) {
      // WebAuthn accepts localhost as a secure context over HTTP. Local HTTPS is unsupported by
      // the official dev stack and can also leave the browser on an origin different from rpId.
      // Preserve the host on this hop; an IP-literal URL is normalized after the HTTP reload.
      const next = new URL(window.location.href)
      next.protocol = 'http:'
      window.location.replace(next.toString())
    } else if (window.location.protocol === 'http:' && window.location.hostname === '127.0.0.1') {
      // Chromium rejects IP-literal WebAuthn rpIds. The backend challenge and all official local
      // entry points use `localhost`, so canonicalize the browser origin before React mounts.
      const next = new URL(window.location.href)
      next.hostname = 'localhost'
      window.location.replace(next.toString())
    }
  }

  if (__DEV__ && !isTestEnv()) {
    configureReanimatedLogger({
      strict: false,
    })
  }

  installDevOverlayRuntimeErrorFilter()
  installRecoverableGraphqlSubscriptionGuards()
}
