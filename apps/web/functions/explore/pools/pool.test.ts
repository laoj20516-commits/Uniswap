import { cloudTestWebOrigin } from '../../test-utils/cloudTestWebOrigin'

const origin = cloudTestWebOrigin()

const pools = [
  {
    address: '0xCBCdF9626bC03E24f779434178A73a0B4bad62eD',
    network: 'ethereum',
    name: 'WBTC/WETH',
    image: `${origin}/api/image/pools/ethereum/0xCBCdF9626bC03E24f779434178A73a0B4bad62eD`,
  },
  {
    address: '0xD1F1baD4c9E6c44DeC1e9bF3B94902205c5Cd6C3',
    network: 'optimism',
    name: 'USDC/WLD',
    image: `${origin}/api/image/pools/optimism/0xD1F1baD4c9E6c44DeC1e9bF3B94902205c5Cd6C3`,
  },
]

test.each(pools)('should inject metadata for valid pools', async (pool) => {
  const url = `${origin}/explore/pools/${pool.network}/${pool.address}`
  const body = await fetch(new Request(url)).then((res) => res.text())
  // Avoid brittle full-document snapshots; assert only meta contracts.
  expect(body).toContain(`<meta property="og:title" content="${pool.name} on Uniswap" data-rh="true">`)
  expect(body).toContain(`<meta property="og:description" content="${pool.name}" data-rh="true">`)
  expect(body).toContain(`<meta name="description" content="${pool.name}" data-rh="true">`)
  expect(body).toContain(`/api/image/pools/${pool.network}/${pool.address}`)
  expect(body).toContain(`<meta property="og:image:width" content="1200" data-rh="true">`)
  expect(body).toContain(`<meta property="og:image:height" content="630" data-rh="true">`)
  expect(body).toContain(`<meta property="og:type" content="website" data-rh="true">`)
  expect(body).toContain(`/explore/pools/${pool.network}/${pool.address}`)
  expect(body).toContain(`<meta property="og:image:alt" content="${pool.name} on Uniswap" data-rh="true">`)
  expect(body).toContain(`<meta property="twitter:card" content="summary_large_image" data-rh="true">`)
  expect(body).toContain(`<meta property="twitter:title" content="${pool.name} on Uniswap" data-rh="true">`)
  expect(body).toContain(`/api/image/pools/${pool.network}/${pool.address}`)
  expect(body).toContain(`<meta property="twitter:image:alt" content="${pool.name} on Uniswap" data-rh="true">`)
})

const invalidPools = [
  `${origin}/explore/pools/ethereum/0xa0b869`,
  `${origin}/explore/pools/invalidnetwork`,
  `${origin}/explore/pools/optimism/0x0`,
]

test.each(invalidPools)('should not inject metadata for invalid pools', async (url) => {
  const body = await fetch(new Request(url)).then((res) => res.text())
  expect(body).not.toContain('og:title')
  expect(body).not.toContain('og:image')
  expect(body).not.toContain('og:image:width')
  expect(body).not.toContain('og:image:height')
  expect(body).not.toContain('og:type')
  expect(body).not.toContain('og:url')
  expect(body).not.toContain('og:image:alt')
  expect(body).not.toContain('twitter:card')
  expect(body).not.toContain('twitter:title')
  expect(body).not.toContain('twitter:image')
  expect(body).not.toContain('twitter:image:alt')
})
