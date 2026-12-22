import { cloudTestWebOrigin } from '../../../test-utils/cloudTestWebOrigin'

const origin = cloudTestWebOrigin()

const tokenImageUrl = [
  `${origin}/api/image/tokens/ethereum/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`,
  `${origin}/api/image/tokens/ethereum/NATIVE`,
]

test.each(tokenImageUrl)('tokenImageUrl', async (url) => {
  const response = await fetch(new Request(url))
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toBe('image/png')
})

const invalidTokenImageUrl = [
  `${origin}/api/image/tokens/ethereum/0x123`,
  `${origin}/api/image/tokens/ethereum`,
  `${origin}/api/image/tokens/ethereun`,
  `${origin}/api/image/tokens/potato/?potato=1`,
]

test.each(invalidTokenImageUrl)('invalidAssetImageUrl', async (url) => {
  const response = await fetch(new Request(url))
  expect(response.status).toBe(404)
})
