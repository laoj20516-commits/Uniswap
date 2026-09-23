import type {
  E2eIssueRecord,
  E2eIssueSeverity,
  E2eTraceSnapshot,
  E2eTraceSpanRecord,
  E2eUserTimingMeasure,
} from 'tracing/e2eTraceCollector.types'
import type { TraceContext } from 'tracing/types'
import { buildE2eTraceIngestSummary } from 'utilities/src/e2e/buildSummary'
import {
  E2E_CORRELATION_ID_HEADER,
  E2E_REQUEST_ID_HEADER,
  enrichE2eIssueRecord,
  mergeE2eIssueCorrelationContext,
} from 'utilities/src/e2e/correlation'
import { decodeE2eJsonObjectFromPlaywright } from 'utilities/src/e2e/jsonObject'
import type { E2eJsonObject, PlaywrightE2eIssueWireInput } from 'utilities/src/e2e/types'
import { isDevEnv, isPlaywrightEnv, readReactAppEnvVar } from 'utilities/src/environment/env'
import { isNodeProductionEnv } from 'utilities/src/environment/nodeProcessEnv'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'

const DEFAULT_RING_LIMIT = 200

const spanRing: E2eTraceSpanRecord[] = []
const issueRing: E2eIssueRecord[] = []

/** Latest proxied backend response ids (fetch patch + setupProxy ring). */
let lastProxyCorrelation: {
  requestId?: string
  correlationId?: string
  proxyRoute?: string
  proxyStatusCode?: number
  recordedAt: number
} | null = null

function resolveRingLimit(): number {
  const raw = readReactAppEnvVar('REACT_APP_E2E_TRACE_RING_LIMIT')
  const parsed = raw ? Number.parseInt(raw, 10) : DEFAULT_RING_LIMIT
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RING_LIMIT
}

function pushRing<T>(ring: T[], item: T): void {
  const limit = resolveRingLimit()
  ring.push(item)
  while (ring.length > limit) {
    ring.shift()
  }
}

function readPageLocation(): { path: string; href: string } {
  if (typeof window === 'undefined') {
    return { path: '', href: '' }
  }
  return { path: window.location.pathname, href: window.location.href }
}

export function isE2eTraceCollectorEnabled(): boolean {
  if (isUnitTestRuntime()) {
    return false
  }
  // Production browser builds stay off unless Playwright E2E explicitly enabled the harness.
  if (isNodeProductionEnv() && !isPlaywrightEnv()) {
    return false
  }
  return isPlaywrightEnv()
}

function readUserTimingMeasures(): E2eUserTimingMeasure[] {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
    return []
  }
  return performance
    .getEntriesByType('measure')
    .map((entry) => ({
      name: entry.name,
      durationMs: entry.duration,
      startTimeMs: entry.startTime,
    }))
}

export function buildE2eTraceSnapshot(): E2eTraceSnapshot {
  const { path, href } = readPageLocation()
  const spans = [...spanRing]
  const issues = [...issueRing]
  const requestId =
    lastProxyCorrelation?.requestId ??
    (typeof issues[issues.length - 1]?.requestId === 'string' ? issues[issues.length - 1]?.requestId : undefined)
  return {
    timestamp: Date.now(),
    path,
    href,
    gitCommitHash: readReactAppEnvVar('REACT_APP_GIT_COMMIT_HASH') ?? null,
    source: 'frontend',
    ...(requestId ? { requestId } : {}),
    ...(lastProxyCorrelation?.correlationId ? { correlationId: lastProxyCorrelation.correlationId } : {}),
    spans,
    issues,
    measures: readUserTimingMeasures(),
    summary: buildE2eTraceIngestSummary(spans, issues),
  }
}

type E2eTraceDevIngestPayload =
  | { type: 'span'; span: E2eTraceSpanRecord }
  | { type: 'issue'; issue: E2eIssueRecord }

function postToDevIngest(body: E2eTraceDevIngestPayload): void {
  if (typeof window === 'undefined' || !isDevEnv()) {
    return
  }
  const payload = JSON.stringify(body)
  if (typeof navigator.sendBeacon === 'function') {
    navigator.sendBeacon('/__dev/e2e-traces', new Blob([payload], { type: 'application/json' }))
    return
  }
  void fetch('/__dev/e2e-traces', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => undefined)
}

function recordE2eProxyResponseCorrelation(input: {
  requestId?: string
  correlationId?: string
  proxyRoute?: string
  proxyStatusCode?: number
}): void {
  if (!input.requestId && !input.correlationId) {
    return
  }
  lastProxyCorrelation = {
    ...input,
    recordedAt: Date.now(),
  }
  if (typeof window !== 'undefined') {
    window.__playwrightE2eLastProxyCorrelation__ = lastProxyCorrelation
  }
}

export function recordE2eTraceSpan(context: TraceContext, durationMs: number): void {
  if (!isE2eTraceCollectorEnabled()) {
    return
  }
  const { path, href } = readPageLocation()
  const span: E2eTraceSpanRecord = {
    name: context.name,
    op: context.op,
    durationMs,
    recordedAt: Date.now(),
    path,
    href,
    ...(context.data ? { data: context.data } : {}),
  }
  pushRing(spanRing, span)
  postToDevIngest({ type: 'span', span })
}

function shouldTrackE2eProxyCorrelationForUrl(url: string): boolean {
  if (shouldInjectE2eCorrelationOnUrl(url)) {
    return true
  }
  try {
    const path =
      url.startsWith('http://') || url.startsWith('https://')
        ? new URL(url).pathname
        : (url.split('?')[0] ?? url)
    // Never stamp Amplitude / analytics onto the global last-proxy slot used by product issues.
    if (path.includes('/v1/amplitude-proxy') || path.includes('/amplitude')) {
      return false
    }
  } catch {
    return false
  }
  return false
}

/**
 * Only attach `lastProxyCorrelation` when it belongs to this issue (matching request id),
 * or when the issue has no request id of its own (orphan fetch forensics).
 */
function selectProxyCorrelationForIssue(context?: E2eJsonObject): typeof lastProxyCorrelation | undefined {
  if (!lastProxyCorrelation) {
    return undefined
  }
  const issueRequestId =
    typeof context?.requestId === 'string' && context.requestId.trim() !== ''
      ? context.requestId.trim()
      : undefined
  if (issueRequestId) {
    // GraphQL Apollo link uses `gql_*`; never attach unrelated fetch proxy metadata.
    if (issueRequestId.startsWith('gql_')) {
      return undefined
    }
    if (lastProxyCorrelation.requestId && lastProxyCorrelation.requestId !== issueRequestId) {
      return undefined
    }
  }
  const proxyRoute = lastProxyCorrelation.proxyRoute ?? ''
  if (proxyRoute.includes('amplitude')) {
    return undefined
  }
  return lastProxyCorrelation
}

export function recordE2eIssue(input: {
  severity: E2eIssueSeverity
  code: string
  message: string
  context?: E2eJsonObject
}): void {
  if (!isE2eTraceCollectorEnabled()) {
    return
  }
  const { path, href } = readPageLocation()
  const proxyCorrelation = selectProxyCorrelationForIssue(input.context) ?? undefined
  const mergedContext = mergeE2eIssueCorrelationContext(input.context, proxyCorrelation)
  const issue = enrichE2eIssueRecord(
    {
      severity: input.severity,
      code: input.code,
      message: input.message,
      recordedAt: Date.now(),
      path,
      href,
      source: 'frontend',
      ...(mergedContext ? { context: mergedContext } : {}),
    },
    proxyCorrelation
      ? { requestId: proxyCorrelation.requestId, correlationId: proxyCorrelation.correlationId }
      : undefined,
  )
  pushRing(issueRing, issue)
  postToDevIngest({ type: 'issue', issue })
}

/** App bundle decode path for Playwright `page.evaluate` wire payloads. */
function recordE2eIssueFromPlaywrightWire(wire: PlaywrightE2eIssueWireInput): void {
  recordE2eIssue({
    severity: wire.severity,
    code: wire.code,
    message: wire.message,
    ...(wire.contextJson ? { context: decodeE2eJsonObjectFromPlaywright(wire.contextJson) } : {}),
  })
}

export function clearE2eTraceCollector(): void {
  spanRing.length = 0
  issueRing.length = 0
  lastProxyCorrelation = null
  if (typeof window !== 'undefined') {
    delete window.__playwrightE2eLastProxyCorrelation__
  }
}

function shouldInjectE2eCorrelationOnUrl(url: string): boolean {
  try {
    const path = url.startsWith('http://') || url.startsWith('https://') ? new URL(url).pathname : url.split('?')[0] ?? url
    return (
      path.includes('/api/trading') ||
      path.includes('/api/rpc') ||
      path.includes('/api/quote') ||
      path.includes('/v1/graphql') ||
      path.includes('/v2/')
    )
  } catch {
    return false
  }
}

function injectE2eCorrelationRequestHeaders(
  init: RequestInit | undefined,
  url: string,
): RequestInit | undefined {
  if (!shouldInjectE2eCorrelationOnUrl(url)) {
    return init
  }
  const headers = new Headers(init?.headers)
  const existingRequestId = headers.get(E2E_REQUEST_ID_HEADER) ?? headers.get('x-request-id')
  const requestId =
    existingRequestId?.trim() ||
    `fe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
  if (!existingRequestId) {
    headers.set(E2E_REQUEST_ID_HEADER, requestId)
  }
  if (!headers.get(E2E_CORRELATION_ID_HEADER) && !headers.get('x-correlation-id')) {
    headers.set(E2E_CORRELATION_ID_HEADER, requestId)
  }
  return { ...(init ?? {}), headers }
}

/**
 * Fetch `RequestInit.duplex` (WHATWG / Chromium streaming request bodies).
 * Not present on all TypeScript DOM `RequestInit` versions yet.
 *
 * @see https://fetch.spec.whatwg.org/#requestinit
 */
type RequestInitWithDuplex = RequestInit & { duplex?: 'half' | 'full' }

/**
 * Chromium requires `duplex: 'half'` when RequestInit.body is a ReadableStream
 * (Fetch streaming requests). `Request.body` is always a stream view of the body —
 * never copy it into init; let `new Request(input, init)` preserve the original body.
 *
 * @see https://developer.chrome.com/docs/capabilities/web-apis/fetch-streaming-requests
 */
function withDuplexIfStreamingBody(init: RequestInit): RequestInitWithDuplex {
  const withDuplex = init as RequestInitWithDuplex
  if (
    typeof ReadableStream !== 'undefined' &&
    init.body instanceof ReadableStream &&
    withDuplex.duplex == null
  ) {
    return { ...init, duplex: 'half' }
  }
  return withDuplex
}

function buildRequestCloneInit(input: Request, init: RequestInit | undefined): RequestInitWithDuplex {
  const base: RequestInit = {
    method: input.method,
    headers: input.headers,
    mode: input.mode,
    credentials: input.credentials,
    cache: input.cache,
    redirect: input.redirect,
    referrer: input.referrer,
    integrity: input.integrity,
    keepalive: input.keepalive,
    signal: input.signal,
    // Omit body: input.body (ReadableStream) — see withDuplexIfStreamingBody.
    ...init,
  }
  const injected = injectE2eCorrelationRequestHeaders(base, input.url) ?? base
  return withDuplexIfStreamingBody(injected)
}

function installE2eFetchCorrelationPatch(): (() => void) | undefined {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return undefined
  }
  const originalFetch = window.fetch.bind(window)
  window.fetch = async (...args: Parameters<typeof fetch>): Promise<Response> => {
    const input = args[0]
    const init = args[1]
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input instanceof Request
            ? input.url
            : String(input)
    const nextInit =
      input instanceof Request
        ? buildRequestCloneInit(input, init)
        : init
          ? withDuplexIfStreamingBody(injectE2eCorrelationRequestHeaders(init, url) ?? init)
          : injectE2eCorrelationRequestHeaders(init, url)
    const response =
      input instanceof Request
        ? await originalFetch(new Request(input, nextInit))
        : await originalFetch(input as RequestInfo, nextInit)
    const requestId = response.headers.get('x-request-id') ?? undefined
    const correlationId = response.headers.get('x-correlation-id') ?? undefined
    const proxyRouteHeader = response.headers.get('x-e2e-proxy-route') ?? undefined
    const proxyDurationRaw = response.headers.get('x-e2e-proxy-duration-ms')
    const proxyDurationMs =
      proxyDurationRaw != null && proxyDurationRaw !== '' ? Number(proxyDurationRaw) : undefined
    // Only product proxies (trading / graphql / rpc / …) update last-proxy. Amplitude and other
    // analytics must not contaminate GraphQL/swap issue correlation (diary false proxyRoute).
    if ((requestId || correlationId) && (shouldTrackE2eProxyCorrelationForUrl(url) || proxyRouteHeader)) {
      let proxyRoute = proxyRouteHeader
      if (!proxyRoute && shouldTrackE2eProxyCorrelationForUrl(url)) {
        try {
          proxyRoute = new URL(url, typeof window !== 'undefined' ? window.location.origin : undefined).pathname
        } catch {
          proxyRoute = url
        }
      }
      recordE2eProxyResponseCorrelation({
        requestId,
        correlationId,
        proxyRoute,
        proxyStatusCode: response.status,
      })
    }
    if (proxyRouteHeader && proxyDurationMs !== undefined && Number.isFinite(proxyDurationMs)) {
      void import('uniswap/src/features/transactions/liquidity/liquidityE2eDiagnostics').then(
        ({ recordLiquidityE2eDiagnostic }) => {
          const ok = response.status < 500
          const phase = !ok ? 'failed' : proxyDurationMs >= 5_000 ? 'slow' : 'completed'
          recordLiquidityE2eDiagnostic(`pages.proxy.${phase}`, {
            surface: 'pages_proxy',
            pathname: proxyRouteHeader,
            statusCode: response.status,
            latencyMs: proxyDurationMs,
            ...(requestId ? { requestId } : {}),
          })
        },
      )
      recordE2eTraceSpan(
        {
          name: `Pages proxy ${proxyRouteHeader}`,
          op: 'pages.proxy',
          data: {
            pathname: proxyRouteHeader,
            statusCode: response.status,
            latencyMs: proxyDurationMs,
            ...(requestId ? { requestId } : {}),
          },
        },
        proxyDurationMs,
      )
    }
    return response
  }
  return () => {
    window.fetch = originalFetch
  }
}

export function registerE2eTraceCollectorOnWindow(): () => void {
  window.__playwrightReadE2eTraces__ = buildE2eTraceSnapshot
  window.__playwrightClearE2eTraces__ = clearE2eTraceCollector
  window.__playwrightRecordE2eIssue__ = recordE2eIssue
  window.__playwrightRecordE2eIssueFromWire__ = recordE2eIssueFromPlaywrightWire
  window.__playwrightRecordE2eSpan__ = (input) => {
    recordE2eTraceSpan(
      {
        name: input.name,
        op: input.op as TraceContext['op'],
        ...(input.data ? { data: input.data } : {}),
      },
      input.durationMs,
    )
  }
  const restoreFetch = installE2eFetchCorrelationPatch()
  return () => {
    delete window.__playwrightReadE2eTraces__
    delete window.__playwrightClearE2eTraces__
    delete window.__playwrightRecordE2eIssue__
    delete window.__playwrightRecordE2eIssueFromWire__
    delete window.__playwrightRecordE2eSpan__
    delete window.__playwrightE2eLastProxyCorrelation__
    restoreFetch?.()
  }
}
