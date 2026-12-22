async function probe(name, body) {
  const t0 = Date.now()
  try {
    const r = await fetch('http://127.0.0.1:4000/api/trading/v1/quote', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const j = await r.json()
    const q = j.quote
    const quoteVal = typeof q === 'string' ? q : q?.quote
    const route = q?.route ?? j.route ?? []
    const routeLen = Array.isArray(route) ? route.length : 0
    const hops = []
    for (const path of route) {
      if (!Array.isArray(path)) continue
      for (const hop of path) {
        hops.push(`${hop.type || hop.protocol || '?'} fee=${hop.fee ?? ''}`)
      }
    }
    console.log(`\n=== ${name} ===`)
    console.log(
      `ms=${Date.now() - t0} status=${r.status} routing=${
        j.routing
      } quote=${quoteVal} routeLen=${routeLen}`,
    )
    if (hops.length) console.log('hops:', hops.join(' | '))
    console.log(quoteVal && quoteVal !== '0' ? 'RESULT=OK' : 'RESULT=EMPTY')
  } catch (e) {
    console.log(`\n=== ${name} ===`)
    console.log(`RESULT=FAIL ms=${Date.now() - t0}: ${e.message}`)
  }
}

const classic = {
  routingType: 'CLASSIC',
  protocols: ['V2', 'V3', 'V4', 'MIXED'],
  enableUniversalRouter: true,
  recipient: '0x0000000000000000000000000000000000000001',
  slippageTolerance: 0.5,
  deadline: 600,
}

await probe('USDC->apxUSD 100 USDC', {
  tokenIn: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  tokenInChainId: 1,
  tokenOut: '0x98a878b1cd98131b271883b390f68d2c90674665',
  tokenOutChainId: 1,
  amount: '100000000',
  type: 'EXACT_INPUT',
  configs: [classic],
})

await probe('ETH->apxUSD 1 ETH', {
  tokenIn: 'ETH',
  tokenInChainId: 1,
  tokenOut: '0x98a878b1cd98131b271883b390f68d2c90674665',
  tokenOutChainId: 1,
  amount: '1000000000000000000',
  type: 'EXACT_INPUT',
  configs: [classic],
})

await probe('apxUSD->ETH 100 apxUSD', {
  tokenIn: '0x98a878b1cd98131b271883b390f68d2c90674665',
  tokenInChainId: 1,
  tokenOut: 'ETH',
  tokenOutChainId: 1,
  amount: '100000000000000000000',
  type: 'EXACT_INPUT',
  configs: [classic],
})
