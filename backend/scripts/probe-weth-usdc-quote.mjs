import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath, pathToFileURL } from 'node:url'

process.env.QUOTE_REQUEST_LOCAL_PERF_LOG = 'true'
process.env.VERBOSE_LOGS = 'true'

const root = path.dirname(fileURLToPath(import.meta.url))
const src = (...parts) => pathToFileURL(path.join(root, '..', 'src', ...parts)).href

const t0 = performance.now()
// Probe script: `src()` only joins fixed path segments in this file.
/* eslint-disable no-unsanitized/method */
const { generateUnifiedRoutingQuote } = await import(
  src('services', 'generateUnifiedRoutingQuote.ts')
)
const { getUnifiedRoutingQuoteProvider } = await import(
  src('services', 'unifiedRoutingQuoteMode.ts')
)
/* eslint-enable no-unsanitized/method */
console.log('provider', getUnifiedRoutingQuoteProvider())
const t1 = performance.now()
const res = await generateUnifiedRoutingQuote({
  tokenIn: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
  tokenInChainId: 1,
  tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  tokenOutChainId: 1,
  amount: '1000000000000000000',
  type: 'EXACT_INPUT',
  configs: [{ routingType: 'CLASSIC', protocols: ['V2', 'V3', 'V4'] }],
})
const t2 = performance.now()
const q = res.quote
console.log(
  JSON.stringify(
    {
      importMs: Math.round(t1 - t0),
      quoteMs: Math.round(t2 - t1),
      routing: res.routing,
      quote: q && typeof q === 'object' && 'quote' in q ? q.quote : undefined,
      routeLen: q && typeof q === 'object' && 'route' in q ? q.route?.length : undefined,
      hasMethodParameters: Boolean(q && typeof q === 'object' && q.methodParameters?.calldata),
      hasUniversalRouter: Boolean(q && typeof q === 'object' && q.universalRouter?.commands),
      quoteSource: q && typeof q === 'object' ? q.quoteSource : undefined,
    },
    null,
    2,
  ),
)
process.exit(0)
