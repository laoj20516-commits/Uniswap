import { NATIVE_CHAIN_ID } from '../../src/constants/tokens'
import { cloudTestWebOrigin } from '../test-utils/cloudTestWebOrigin'

const origin = cloudTestWebOrigin()

const legacyToken = {
  address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  network: 'ethereum',
  symbol: 'USDC',
}

test('legacy /tokens URL should inject the same token meta as /explore/tokens', async () => {
  const exploreUrl = `${origin}/explore/tokens/${legacyToken.network}/${legacyToken.address}`
  const legacyUrl = `${origin}/tokens/${legacyToken.network}/${legacyToken.address}`

  const [exploreBody, legacyBody] = await Promise.all([
    fetch(new Request(exploreUrl)).then((res) => res.text()),
    fetch(new Request(legacyUrl)).then((res) => res.text()),
  ])

  expect(exploreBody).toContain(`Get ${legacyToken.symbol} on Uniswap`)
  expect(legacyBody).toContain(`Get ${legacyToken.symbol} on Uniswap`)
  expect(legacyBody).toContain(`/api/image/tokens/${legacyToken.network}/${legacyToken.address}`)
  expect(legacyBody).toContain(`<meta property="twitter:card" content="summary_large_image" data-rh="true">`)
})

test('legacy /tokens native URL should inject native token meta', async () => {
  const url = `${origin}/tokens/ethereum/${NATIVE_CHAIN_ID}`
  const body = await fetch(new Request(url)).then((res) => res.text())
  expect(body).toContain('Get ETH on Uniswap')
  expect(body).toContain('/api/image/tokens/ethereum/NATIVE')
})
