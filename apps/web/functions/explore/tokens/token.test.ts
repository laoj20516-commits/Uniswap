require('dotenv').config()
const domain = process.env.REACT_APP_DOMAIN || process.env.DOMAIN || 'http://127.0.0.1:3000'

import { NATIVE_CHAIN_ID } from '../../../src/constants/tokens'

const tokens = [
  {
    address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    network: 'ethereum',
    tokenData: { symbol: 'USDC' },
    image: `${domain}/api/image/tokens/ethereum/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`,
  },
  {
    address: NATIVE_CHAIN_ID,
    network: 'ethereum',
    tokenData: { symbol: 'ETH' },
    image: `${domain}/api/image/tokens/ethereum/NATIVE`,
  },
  {
    address: NATIVE_CHAIN_ID,
    network: 'polygon',
    tokenData: { symbol: 'POL' },
    image: `${domain}/api/image/tokens/polygon/NATIVE`,
  },
  {
    address: '0x6982508145454ce325ddbe47a25d4ec3d2311933',
    network: 'ethereum',
    tokenData: { symbol: 'PEPE' },
    image: `${domain}/api/image/tokens/ethereum/0x6982508145454ce325ddbe47a25d4ec3d2311933`,
  },
]

test.each(tokens)('should inject metadata for valid tokens', async (token) => {
  const url = `${domain}/explore/tokens/` + token.network + '/' + token.address
  const body = await fetch(new Request(url)).then((res) => res.text())
  expect(body).toMatchSnapshot()
  expect(body).toContain(
    `<meta property="og:title" content="Get ${token.tokenData.symbol} on Uniswap" data-rh="true">`,
  )
  expect(body).not.toContain(`<meta property="og:description"`)
  expect(body).not.toContain(`<meta name="description"`)
  expect(body).toContain(`<meta property="og:image" content="${token.image}" data-rh="true">`)
  expect(body).toContain(`<meta property="og:image:width" content="1200" data-rh="true">`)
  expect(body).toContain(`<meta property="og:image:height" content="630" data-rh="true">`)
  expect(body).toContain(`<meta property="og:type" content="website" data-rh="true">`)
  expect(body).toContain(`<meta property="og:url" content="${url}" data-rh="true">`)
  expect(body).toContain(
    `<meta property="og:image:alt" content="Get ${token.tokenData.symbol} on Uniswap" data-rh="true">`,
  )
  expect(body).toContain(
    `<meta property="twitter:card" content="summary_large_image" data-rh="true">`,
  )
  expect(body).toContain(
    `<meta property="twitter:title" content="Get ${token.tokenData.symbol} on Uniswap" data-rh="true">`,
  )
  expect(body).toContain(`<meta property="twitter:image" content="${token.image}" data-rh="true">`)
  expect(body).toContain(
    `<meta property="twitter:image:alt" content="Get ${token.tokenData.symbol} on Uniswap" data-rh="true">`,
  )
})

const invalidTokens = [
  `${domain}/explore/tokens/ethereum/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb49`,
  `${domain}/explore/tokens/ethereum`,
  `${domain}/explore/tokens/ethereun`,
  `${domain}/explore/tokens/ethereum/0x0`,
  `${domain}/explore/tokens/ethereum//`,
  `${domain}/explore/tokens/potato/?potato=1`,
]

test.each(invalidTokens)('should not inject metadata for invalid tokens', async (url) => {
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
