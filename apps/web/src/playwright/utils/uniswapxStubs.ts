import path from 'node:path'
import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { UnsignedV2DutchOrder, V2DutchOrderBuilder } from '@uniswap/uniswapx-sdk'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'

const cypressFixturesDir = path.resolve(__dirname, '../../../cypress/fixtures')

const PricingQuoteUSDC = path.join(cypressFixturesDir, 'uniswapx/pricingQuoteUSDC.json')
const PricingQuoteDAI = path.join(cypressFixturesDir, 'uniswapx/pricingQuoteDAI.json')

/** Fixture swapper baked into cypress/fixtures/uniswapx-v2/*.json (must be rewritten for Anvil wallet). */
const FIXTURE_SWAPPER = '0x24791Cac57BF48328D9FE103Ce402Cfe4c0D8b07'
/** Literal pattern — avoid `new RegExp(variable)` (eslint security/detect-non-literal-regexp). */
const FIXTURE_SWAPPER_RE = /0x24791Cac57BF48328D9FE103Ce402Cfe4c0D8b07/gi
/** Production cosigner embedded in V2 fixtures — rewrite for local RFQ cosign / Anvil fill. */
const FIXTURE_COSIGNER = '0x4449Cd34d1eb1FEDCF02A1Be3834FfDe8E6A6180'
const FIXTURE_COSIGNER_RE = /0x4449Cd34d1eb1FEDCF02A1Be3834FfDe8E6A6180/gi
/** Foundry default mnemonic account #9 — must match backend `DEFAULT_LOCAL_COSIGNER_PRIVATE_KEY`. */
export const LOCAL_UNISWAPX_COSIGNER_ADDRESS = '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720'
/** Historical fixture deadline (2024) — replace with wall-clock + buffer for production order validity. */
const FIXTURE_DEADLINE_RE = /\b1713903805\b/g
const UNISWAPX_E2E_DEADLINE_BUFFER_SECS = 30 * 60
/** Tracks latest rewritten UniswapX order id so status fixtures match production polls. */
let lastStubbedUniswapXOrderId = ''
let lastStubbedUniswapXSwapper = FIXTURE_SWAPPER
/**
 * Frozen at POST /order (or /rfq) so later quote refreshes cannot retarget status stubs away from
 * the signed pending order (`updateOrders` matches on `order.orderHash === pending.orderHash`).
 */
let lastSubmittedUniswapXOrderId = ''

/**
 * Local production closed loop: DUTCH_V2 quote → sign → RFQ cosign → Anvil reactor.execute.
 * Warm `playwright:e2e:stack` already enables `UNISWAPX_LOCAL_COSIGNER` + `UNISWAPX_LOCAL_FILL_*`.
 *
 * - Local (non-CI): **on by default** so `yarn playwright:test` does not skip live fill.
 * - CI: opt-in via `UNISWAPX_E2E_LIVE_FILL=1` (`yarn playwright:test:uniswapx-live-fill`).
 * - Explicit off: `UNISWAPX_E2E_LIVE_FILL=0` / `false`.
 */
export function isUniswapXLiveFillE2eEnabled(): boolean {
  const raw = process.env.UNISWAPX_E2E_LIVE_FILL?.trim().toLowerCase()
  if (raw === '0' || raw === 'false') {
    return false
  }
  if (raw === '1' || raw === 'true') {
    return true
  }
  return process.env.CI !== 'true'
}

function rewriteOrdersStatusFixture(
  fixtureJson: string,
  orderId: string,
  swapper: string,
): string {
  const parsed = JSON.parse(fixtureJson) as {
    orders?: Array<{ orderHash?: string; swapper?: string }>
  }
  for (const order of parsed.orders ?? []) {
    if (orderId) {
      order.orderHash = orderId
    }
    order.swapper = swapper
  }
  return JSON.stringify(parsed)
}

/** Prefer the poll's `orderHashes` / `swapper` so status stubs always match pending Redux orders. */
function resolveOrdersStatusRewrite(
  requestUrl: string,
  fallbackOrderId: string,
  fallbackSwapper: string,
): { orderId: string; swapper: string } {
  try {
    const url = new URL(requestUrl)
    const hashesParam =
      url.searchParams.get('orderHashes') ?? url.searchParams.get('orderIds') ?? ''
    const firstHash = hashesParam
      .split(',')
      .map((part) => part.trim())
      .find((part) => part.length > 0)
    const swapperParam = url.searchParams.get('swapper')?.trim()
    return {
      orderId: firstHash || fallbackOrderId,
      swapper: swapperParam || fallbackSwapper,
    }
  } catch {
    return { orderId: fallbackOrderId, swapper: fallbackSwapper }
  }
}

function statusOrderIdFallback(): string {
  return (
    lastSubmittedUniswapXOrderId ||
    lastStubbedUniswapXOrderId ||
    '0xa9dd6f05ad6d6c79bee654c31ede4d0d2392862711be0f3bc4a9124af24a6a19'
  )
}

/** Shared predicate so `page.unroute` can drop prior open-status handlers by identity. */
function matchGatewayOrdersUrl(url: URL | string): boolean {
  return isGatewayOrdersUrl(typeof url === 'string' ? url : url.toString())
}

type UniswapXQuoteFixture = {
  routing?: string
  requestId?: string
  permitData?: unknown
  quote?: {
    permitData?: unknown
    encodedOrder?: string
    requestId?: string
    orderId?: string
    orderHash?: string
    quoteId?: string
    orderInfo?: {
      chainId?: number
      swapper?: string
      deadline?: number
      cosigner?: string
      outputs?: Array<{ recipient?: string }>
      [key: string]: unknown
    }
    [key: string]: unknown
  }
  [key: string]: unknown
}

/**
 * Rebuild DUTCH_V2 `encodedOrder` + `permitData` after rewriting swapper/deadline/cosigner.
 * String-replace alone leaves the ABI-encoded order pointing at the fixture addresses, so
 * Trading API signature checks cannot close the loop.
 *
 * Nonce: keep the fixture/order nonce (fromOrder). Production assigns a fresh unordered
 * Permit2 nonce in `generateDutchV2Quote` / `generateNonceNumber` — live-fill must use that
 * path, not a Playwright-side random nonce.
 */
function rebuildDutchV2EncodedOrderAndPermit(
  quote: NonNullable<UniswapXQuoteFixture['quote']>,
  swapper: string,
  cosigner: string,
  deadline: number,
): void {
  const encodedOrder = typeof quote.encodedOrder === 'string' ? quote.encodedOrder : ''
  const chainId = Number(quote.orderInfo?.chainId ?? 1)
  if (!encodedOrder || encodedOrder.length < 10 || !Number.isFinite(chainId) || chainId <= 0) {
    return
  }
  try {
    const unsigned = UnsignedV2DutchOrder.parse(encodedOrder, chainId)
    const rebuilt = V2DutchOrderBuilder.fromOrder(unsigned)
      .deadline(deadline)
      .swapper(swapper)
      .cosigner(cosigner)
      .nonFeeRecipient(swapper)
      .buildPartial()
    quote.encodedOrder = rebuilt.serialize()
    const orderHash = rebuilt.hash()
    quote.orderHash = orderHash
    quote.orderId = orderHash
    // Preserve ethers BigNumber JSON shape (`{ type, hex }`) that production fixtures use.
    const permitData = JSON.parse(JSON.stringify(rebuilt.permitData())) as unknown
    quote.permitData = permitData
    quote.orderInfo = rebuilt.toJSON() as NonNullable<UniswapXQuoteFixture['quote']>['orderInfo']
  } catch {
    // Keep string-rewritten quote when SDK parse fails (non-V2 fixtures).
  }
}

/**
 * Same-origin gateway / Trading API quote paths.
 * Local E2E hits `/api/trading/v1/quote` (and legacy `/api/quote`).
 */
function isGatewayQuoteUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname
    return (
      pathname === '/api/quote' ||
      pathname === '/api/trading/v1/quote' ||
      pathname.endsWith('/v2/quote') ||
      pathname.endsWith('/v1/quote') ||
      pathname.endsWith('/quote')
    )
  } catch {
    return url.includes('/quote')
  }
}

function isGatewayRfqUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname
    return (
      pathname === '/api/rfq' ||
      pathname === '/api/trading/v1/rfq' ||
      pathname.endsWith('/v2/rfq') ||
      pathname.endsWith('/rfq')
    )
  } catch {
    return url.includes('/rfq')
  }
}

/** Production Trading API order submit: `POST /order` (OpenAPI). Legacy gateway used `/rfq`. */
function isGatewayOrderSubmitUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.replace(/\/$/, '')
    return (
      pathname === '/api/order' ||
      pathname === '/api/trading/v1/order' ||
      pathname.endsWith('/v2/order') ||
      pathname.endsWith('/v1/order') ||
      isGatewayRfqUrl(url)
    )
  } catch {
    return /\/order(?!s)/.test(url) || url.includes('/rfq')
  }
}

function isGatewayOrdersUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname
    return (
      pathname === '/api/orders' ||
      pathname === '/api/trading/v1/orders' ||
      pathname.endsWith('/v2/orders') ||
      pathname.endsWith('/orders')
    )
  } catch {
    return url.includes('/orders')
  }
}

/**
 * Align Cypress UniswapX fixtures with production Trading API `QuoteResponse`:
 * - backend lifts `quote.permitData` → top-level `permitData` (`getPermitDataFromQuote`)
 * - backend sets `quote.orderId` from `orderHash || quoteId` (web polls `orderHashes=`)
 * Without these, review Swap stays disabled / status polls use empty `orderHashes=`.
 */
function rewriteUniswapXQuoteForConnectedWallet(
  fixtureJson: string,
  swapper: string,
  options?: { localCosigner?: boolean },
): string {
  const deadline = Math.floor(Date.now() / 1000) + UNISWAPX_E2E_DEADLINE_BUFFER_SECS
  const parsed = JSON.parse(fixtureJson) as UniswapXQuoteFixture
  const useLocalCosigner = options?.localCosigner === true || isUniswapXLiveFillE2eEnabled()

  const nestedPermit = parsed.quote?.permitData
  if (parsed.permitData == null && nestedPermit != null) {
    parsed.permitData = nestedPermit
  }
  if (parsed.requestId == null && parsed.quote?.requestId != null) {
    parsed.requestId = parsed.quote.requestId
  }

  if (parsed.quote) {
    if (parsed.quote.orderId == null) {
      const fromHashOrQuote =
        (typeof parsed.quote.orderHash === 'string' && parsed.quote.orderHash) ||
        (typeof parsed.quote.quoteId === 'string' && parsed.quote.quoteId) ||
        undefined
      if (fromHashOrQuote) {
        parsed.quote.orderId = fromHashOrQuote
      }
    }

    if (parsed.quote.orderInfo) {
      parsed.quote.orderInfo.swapper = swapper
      parsed.quote.orderInfo.deadline = deadline
      // DUTCH_V2 fee fixtures may omit cosigner (copied from V1); UniswapXV2Trade requires the field.
      const orderInfo = parsed.quote.orderInfo
      const cosigner =
        useLocalCosigner || !orderInfo.cosigner
          ? useLocalCosigner
            ? LOCAL_UNISWAPX_COSIGNER_ADDRESS
            : FIXTURE_COSIGNER
          : orderInfo.cosigner
      orderInfo.cosigner = cosigner
      for (const output of orderInfo.outputs ?? []) {
        if (
          typeof output.recipient === 'string' &&
          output.recipient.toLowerCase() === FIXTURE_SWAPPER.toLowerCase()
        ) {
          output.recipient = swapper
        }
      }

      if (parsed.routing === 'DUTCH_V2' || typeof parsed.quote.encodedOrder === 'string') {
        rebuildDutchV2EncodedOrderAndPermit(parsed.quote, swapper, cosigner, deadline)
      }
    }
  }

  // Always prefer nested permit after rebuild. An early `parsed.permitData = nested`
  // alias is broken when rebuild assigns a new `quote.permitData` object — leaving a
  // stale top-level permit (old nonce/witness) that the client signs while encodedOrder
  // carries the rebuilt nonce (Permit2 verify fails).
  if (parsed.quote?.permitData != null) {
    parsed.permitData = parsed.quote.permitData
  }

  // Residual fixture strings (classic allQuotes, etc.) still embed historical swapper/deadline.
  let bodyText = JSON.stringify(parsed)
  bodyText = bodyText.replace(FIXTURE_SWAPPER_RE, swapper)
  bodyText = bodyText.replace(FIXTURE_DEADLINE_RE, String(deadline))
  if (useLocalCosigner) {
    bodyText = bodyText.replace(FIXTURE_COSIGNER_RE, LOCAL_UNISWAPX_COSIGNER_ADDRESS)
  }

  lastStubbedUniswapXSwapper = swapper
  lastStubbedUniswapXOrderId =
    parsed.quote?.orderId ??
    parsed.quote?.orderHash ??
    lastStubbedUniswapXOrderId

  return bodyText
}

/** Cypress `stubNonPriceQuoteWith` equivalent for Playwright (same-origin trading/gateway quote). */
export async function stubUniswapXQuoteWith(
  page: Page,
  fixtureName: string,
  options?: { localCosigner?: boolean },
): Promise<void> {
  const quoteFixturePath = path.join(cypressFixturesDir, fixtureName)
  const quoteFixtureRaw = await readFile(quoteFixturePath, 'utf8')
  await page.route(
    (url) => isGatewayQuoteUrl(url.toString()),
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      const body = route.request().postDataJSON() as {
        intent?: string
        tokenIn?: string
        swapper?: string
      }
      if (body.intent === 'pricing') {
        const pricingPath =
          body.tokenIn === USDC_MAINNET.address ? PricingQuoteUSDC : PricingQuoteDAI
        await route.fulfill({ path: pricingPath })
        return
      }
      const swapper = body.swapper ?? FIXTURE_SWAPPER
      const bodyText = rewriteUniswapXQuoteForConnectedWallet(quoteFixtureRaw, swapper, options)
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: bodyText,
      })
    },
  )
}

export async function stubUniswapXOrderEndpoints(page: Page, _swapperAddress: string): Promise<void> {
  lastSubmittedUniswapXOrderId = ''
  await page.route(
    (url) => isGatewayOrderSubmitUrl(url.toString()),
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      const pathname = (() => {
        try {
          return new URL(route.request().url()).pathname.replace(/\/$/, '')
        } catch {
          return route.request().url()
        }
      })()
      const orderId = statusOrderIdFallback()
      // Lock status rewrites to the submitted order — not a later pricing/quote refresh.
      lastSubmittedUniswapXOrderId = orderId

      // Official surfaces must not be conflated:
      // - Trading API POST /v1/order → 201 OrderResponse { requestId, orderId, orderStatus }
      // - Gateway POST /rfq → 201 { orderHash }
      // - Gateway POST /order|/limit-order → 201 { hash }
      const isRfq = pathname === '/api/rfq' || pathname.endsWith('/rfq')
      const isTradingApi =
        pathname === '/api/trading/v1/order' ||
        pathname.endsWith('/v1/order') ||
        pathname.endsWith('/v2/order')

      if (isRfq) {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ orderHash: orderId }),
        })
        return
      }
      if (isTradingApi) {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            requestId: 'playwright-uniswapx-order',
            orderId,
            orderStatus: 'open',
          }),
        })
        return
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ hash: orderId }),
      })
    },
  )

  await page.route(matchGatewayOrdersUrl, async (route) => {
    // Status polls use orderIds / orderHashes (and sometimes swapper). Fulfill any GET
    // against the UniswapX orders listing — continue only for unrelated methods.
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    const openRaw = await readFile(
      path.join(cypressFixturesDir, 'uniswapx-v2/openStatusResponse.json'),
      'utf8',
    )
    const { orderId, swapper } = resolveOrdersStatusRewrite(
      route.request().url(),
      statusOrderIdFallback(),
      lastStubbedUniswapXSwapper,
    )
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: rewriteOrdersStatusFixture(openRaw, orderId, swapper),
    })
  })
}

export async function stubUniswapXOrderFilled(page: Page, _swapperAddress: string): Promise<void> {
  // Drop prior open-status handlers (same predicate identity as registration).
  await page.unroute(matchGatewayOrdersUrl)
  await page.route(matchGatewayOrdersUrl, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    const filledRaw = await readFile(
      path.join(cypressFixturesDir, 'uniswapx-v2/filledStatusResponse.json'),
      'utf8',
    )
    const { orderId, swapper } = resolveOrdersStatusRewrite(
      route.request().url(),
      statusOrderIdFallback(),
      lastStubbedUniswapXSwapper,
    )
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: rewriteOrdersStatusFixture(filledRaw, orderId, swapper),
    })
  })
}

/** Stub `eth_getTransactionReceipt` for UniswapX fill hash (Cypress `stubSwapTxReceipt`). */
export async function stubUniswapXFillReceipt(page: Page): Promise<void> {
  const receiptPath = path.join(cypressFixturesDir, 'uniswapx/fillTransactionReceipt.json')
  const legacyReceipt = JSON.parse(await readFile(receiptPath, 'utf8')) as {
    transactionHash: string
    to?: string | null
    from?: string
    blockHash?: string
    blockNumber?: number
    transactionIndex?: number
    logsBloom?: string
    logs?: unknown[]
    type?: number
    cumulativeGasUsed?: { hex?: string } | string
    effectiveGasPrice?: { hex?: string } | string
    gasUsed?: { hex?: string } | string
  }
  const txHash = legacyReceipt.transactionHash
  const asHexQty = (value: { hex?: string } | string | number | undefined, fallback: string): string => {
    if (typeof value === 'string' && value.startsWith('0x')) {
      return value
    }
    if (typeof value === 'object' && value?.hex) {
      return value.hex
    }
    if (typeof value === 'number') {
      return `0x${value.toString(16)}`
    }
    return fallback
  }
  // viem expects EIP-1559-style receipt fields (hex quantities + status '0x1'), not ethers BigNumber.
  const viemReceipt = {
    transactionHash: txHash,
    transactionIndex: asHexQty(legacyReceipt.transactionIndex, '0x0'),
    blockHash: legacyReceipt.blockHash ?? '0x79cf0785f317f984eeaf737c592afff806cabf4fe0c46a84f62a4a0212cfab5c',
    blockNumber: asHexQty(legacyReceipt.blockNumber, '0x10a3c15'),
    from: legacyReceipt.from ?? '0xa17Fbb0b5a251A7ACA3BD7377e7eCC4F700A2C09',
    to: legacyReceipt.to ?? '0xbD7F9D0239f81C94b728d827a87b9864972661eC',
    cumulativeGasUsed: asHexQty(legacyReceipt.cumulativeGasUsed, '0x4065ac'),
    effectiveGasPrice: asHexQty(legacyReceipt.effectiveGasPrice, '0x4aa792df0'),
    gasUsed: asHexQty(legacyReceipt.gasUsed, '0x3e0c8'),
    contractAddress: null,
    logs: Array.isArray(legacyReceipt.logs) ? legacyReceipt.logs : [],
    logsBloom: legacyReceipt.logsBloom ?? `0x${'0'.repeat(512)}`,
    status: '0x1',
    type: asHexQty(legacyReceipt.type, '0x2'),
  }

  const fulfillReceipt = (id: number | string | undefined) => ({
    jsonrpc: '2.0' as const,
    id: id ?? 1,
    result: viemReceipt,
  })

  await page.route('**/api/rpc**', async (route) => {
    const postData = route.request().postData()
    if (!postData) {
      await route.continue()
      return
    }
    try {
      const body = JSON.parse(postData) as
        | { method?: string; params?: unknown[]; id?: number | string }
        | Array<{ method?: string; params?: unknown[]; id?: number | string }>

      const isFillReceipt = (item: { method?: string; params?: unknown[] }) =>
        item.method === 'eth_getTransactionReceipt' && item.params?.[0] === txHash

      if (Array.isArray(body)) {
        const fillIndexes = body
          .map((item, index) => (isFillReceipt(item) ? index : -1))
          .filter((index) => index >= 0)
        if (fillIndexes.length === 0) {
          await route.continue()
          return
        }
        if (fillIndexes.length === body.length) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(body.map((item) => fulfillReceipt(item.id))),
          })
          return
        }
        // Mixed batch: fetch Anvil response and overwrite fill receipt entries.
        const upstream = await route.fetch()
        const json = (await upstream.json()) as unknown
        if (Array.isArray(json)) {
          for (const index of fillIndexes) {
            json[index] = fulfillReceipt(body[index]?.id)
          }
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(json),
          })
          return
        }
      } else if (isFillReceipt(body)) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(fulfillReceipt(body.id)),
        })
        return
      }
    } catch {
      // continue
    }
    await route.continue()
  })
}
