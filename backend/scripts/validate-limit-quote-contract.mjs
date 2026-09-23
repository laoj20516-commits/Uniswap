/**
 * POST /api/quote with limit_market_price — mirrors apps/web Limit `useMarketPriceAndFee`.
 * Scenarios:
 *   1) Native ETH → USDC EXACT_INPUT (1 ETH reference)
 *   2) USDC → Native ETH EXACT_OUTPUT (1 ETH out) — previously division-by-zero when integer limitPrice truncated to 0
 *
 * Usage: node backend/scripts/validate-limit-quote-contract.mjs
 * Env: QUOTE_URL=http://127.0.0.1:4000/api/quote
 */
const GATEWAY = process.env.QUOTE_URL ?? 'http://127.0.0.1:4000/api/quote'
const NATIVE = '0x0000000000000000000000000000000000000000'
const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const WBTC = '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'

const SCENARIOS = [
  {
    name: 'ETH→USDC EXACT_INPUT (native sell reference)',
    body: {
      tokenInChainId: 1,
      tokenIn: NATIVE,
      tokenOutChainId: 1,
      tokenOut: USDC,
      amount: '1000000000000000000',
      type: 'EXACT_INPUT',
      intent: 'limit_market_price',
      sendPortionEnabled: false,
      configs: [{ routingType: 'LIMIT_ORDER' }],
    },
    expectPositiveLimitPrice: true,
  },
  {
    name: 'USDC→ETH EXACT_OUTPUT (native buy reference — integer limitPrice may be 0)',
    body: {
      tokenInChainId: 1,
      tokenIn: USDC,
      tokenOutChainId: 1,
      tokenOut: NATIVE,
      amount: '1000000000000000000',
      type: 'EXACT_OUTPUT',
      intent: 'limit_market_price',
      sendPortionEnabled: false,
      configs: [{ routingType: 'LIMIT_ORDER' }],
    },
    expectPositiveLimitPrice: false,
  },
  {
    name: 'WBTC→ETH EXACT_OUTPUT (native buy reference — 8-decimal tokenIn)',
    body: {
      tokenInChainId: 1,
      tokenIn: WBTC,
      tokenOutChainId: 1,
      tokenOut: NATIVE,
      amount: '1000000000000000000',
      type: 'EXACT_OUTPUT',
      intent: 'limit_market_price',
      sendPortionEnabled: false,
      configs: [{ routingType: 'LIMIT_ORDER' }],
    },
    expectPositiveLimitPrice: true,
    expectMidStraightMin: 1,
    expectNestedQuoteDecimals: '8',
  },
]

function fail(msg) {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

function ok(msg) {
  console.log(`OK: ${msg}`)
}

function getNestedClassic(data) {
  const entries = data.allQuotes
  if (!Array.isArray(entries)) return undefined
  for (const entry of entries) {
    if (entry?.routing === 'CLASSIC' && entry?.quote) {
      const nested = entry.quote
      if (nested.amount && nested.quote) return nested
    }
  }
  return undefined
}

function pickLimitOrderMarketPriceFields(data) {
  if (data?.routing !== 'LIMIT_ORDER') {
    return { error: 'routing !== LIMIT_ORDER' }
  }
  const q = data.quote
  const lp = typeof q?.limitPrice === 'string' ? q.limitPrice.trim() : ''
  const dIn = q?.input?.decimals
  const dOut = q?.output?.decimals
  if (dIn == null || dOut == null) {
    return { error: 'missing input/output.decimals' }
  }
  const inputDecimals = typeof dIn === 'number' ? dIn : parseInt(String(dIn), 10)
  const outputDecimals = typeof dOut === 'number' ? dOut : parseInt(String(dOut), 10)
  if (!Number.isFinite(inputDecimals) || !Number.isFinite(outputDecimals)) {
    return { error: 'invalid decimals' }
  }
  const cra = q?.classicReferenceAmounts
  let inputRaw = cra?.inputRaw
  let outputRaw = cra?.outputRaw
  if (!inputRaw || !outputRaw) {
    const nested = getNestedClassic(data)
    if (nested) {
      const tt = q?.tradeType
      if (tt === 'EXACT_OUTPUT') {
        inputRaw = nested.quote
        outputRaw = nested.amount
      } else {
        inputRaw = nested.amount
        outputRaw = nested.quote
      }
    }
  }
  const hasClassicReference =
    typeof inputRaw === 'string' &&
    inputRaw !== '' &&
    typeof outputRaw === 'string' &&
    outputRaw !== '' &&
    BigInt(inputRaw) > 0n &&
    BigInt(outputRaw) > 0n

  const hasMid =
    (typeof q?.midPriceFormatted === 'string' && q.midPriceFormatted.trim() !== '') ||
    (typeof getNestedClassic(data)?.midPriceFormatted === 'string' &&
      getNestedClassic(data).midPriceFormatted.trim() !== '')

  const limitPriceForFields =
    lp !== '' && lp !== '0' ? lp : hasClassicReference || hasMid ? '1' : '0'

  if (limitPriceForFields === '0') {
    return { error: 'missing usable limitPrice, classicReferenceAmounts, and midPriceFormatted' }
  }

  return {
    fields: {
      limitPrice: limitPriceForFields,
      inputDecimals,
      outputDecimals,
      ...(hasClassicReference ? { classicReferenceAmounts: { inputRaw, outputRaw } } : {}),
      ...(q?.midPriceFormatted ? { midPriceFormatted: q.midPriceFormatted } : {}),
      ...(q?.midPriceFormattedInverted
        ? { midPriceFormattedInverted: q.midPriceFormattedInverted }
        : {}),
    },
    topLimitPrice: lp,
    tradeType: q?.tradeType,
  }
}

async function validateScenario(scenario) {
  console.log(`\n========== ${scenario.name} ==========`)
  console.log(`POST ${GATEWAY}`)
  console.log(JSON.stringify(scenario.body, null, 2))

  const res = await fetch(GATEWAY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-request-source': 'contract-check' },
    body: JSON.stringify(scenario.body),
  })

  const text = await res.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    fail(`non-JSON response (${res.status}): ${text.slice(0, 500)}`)
  }

  console.log(`HTTP ${res.status}`)
  if (!res.ok) {
    console.log(JSON.stringify(data, null, 2).slice(0, 2000))
    fail(`quote request failed with ${res.status}`)
  }

  if (data.routing !== 'LIMIT_ORDER') {
    fail(`expected LIMIT_ORDER, got ${data.routing}`)
  }
  ok('routing === LIMIT_ORDER')

  const q = data.quote
  if (!q?.limitPrice || !q?.input || !q?.output) {
    fail('quote missing limitPrice, input, or output')
  }

  const topLp = String(q.limitPrice)
  if (scenario.expectPositiveLimitPrice) {
    if (topLp === '' || topLp === '0') {
      fail(`expected positive top-level limitPrice, got ${topLp}`)
    }
    ok(`top-level limitPrice = ${topLp}`)
  } else if (topLp !== '0' && topLp !== '') {
    ok(`top-level limitPrice = ${topLp} (non-zero also fine)`)
  } else {
    ok('top-level limitPrice is 0 (expected for USDC→ETH EXACT_OUTPUT integer truncation)')
  }

  const nested = getNestedClassic(data)
  if (!nested?.route?.length) {
    fail('nested CLASSIC route required')
  }
  ok(`nested CLASSIC.route hops: ${nested.route.length}`)

  const picked = pickLimitOrderMarketPriceFields(data)
  if (picked.error) {
    fail(`pickLimitOrderMarketPriceFields: ${picked.error}`)
  }
  ok('pickLimitOrderMarketPriceFields succeeds')

  console.log('\n--- LimitOrderMarketPriceFields ---')
  console.log(JSON.stringify(picked.fields, null, 2))

  if (!picked.fields.classicReferenceAmounts) {
    fail('classicReferenceAmounts required for limit_market_price UI (avoids limitPrice=0 path)')
  }
  ok('classicReferenceAmounts present')

  if (scenario.body.type === 'EXACT_OUTPUT') {
    const { inputRaw, outputRaw } = picked.fields.classicReferenceAmounts
    if (inputRaw !== nested.quote || outputRaw !== nested.amount) {
      fail(
        `EXACT_OUTPUT classicReferenceAmounts mismatch: got in=${inputRaw} out=${outputRaw}, expected in=${nested.quote} out=${nested.amount}`,
      )
    }
    ok(
      'EXACT_OUTPUT classicReferenceAmounts aligned with nested CLASSIC (inputRaw=quote, outputRaw=amount)',
    )
  }

  if (!picked.fields.midPriceFormatted) {
    fail('midPriceFormatted required (official limit page uses SwapTradeAmount straight axis)')
  }
  ok(`midPriceFormatted = ${picked.fields.midPriceFormatted}`)
  if (scenario.body.type === 'EXACT_OUTPUT' && !picked.fields.midPriceFormattedInverted) {
    fail('EXACT_OUTPUT limit_market_price requires midPriceFormattedInverted (USDC/ETH style)')
  }
  if (picked.fields.midPriceFormattedInverted) {
    ok(`midPriceFormattedInverted = ${picked.fields.midPriceFormattedInverted}`)
  }

  if (scenario.expectMidStraightMin != null) {
    const midNum = Number.parseFloat(picked.fields.midPriceFormatted)
    if (!Number.isFinite(midNum) || midNum < scenario.expectMidStraightMin) {
      fail(
        `midPriceFormatted too small (${picked.fields.midPriceFormatted}); WBTC/ETH should be >> 1 ETH per WBTC`,
      )
    }
    ok(`midPriceFormatted magnitude OK (${picked.fields.midPriceFormatted})`)
  }

  if (scenario.expectNestedQuoteDecimals != null) {
    const qd = nested.quoteDecimals != null ? String(nested.quoteDecimals) : ''
    if (qd !== scenario.expectNestedQuoteDecimals) {
      fail(`nested CLASSIC quoteDecimals expected ${scenario.expectNestedQuoteDecimals}, got ${qd}`)
    }
    ok(`nested CLASSIC quoteDecimals = ${qd}`)
  }

  ok(`scenario passed: ${scenario.name}`)
}

async function main() {
  for (const scenario of SCENARIOS) {
    await validateScenario(scenario)
  }
  console.log('\nPASS: all limit_market_price scenarios match frontend contract')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
